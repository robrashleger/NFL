#!/usr/bin/env python3
"""Save copies of the ESPN JSON the site's pages load, under data/espn/.

The pages always try ESPN live first (espn-fetch.js) and only read these files
when ESPN fails. Each file is named after its endpoint and parameters, and wraps
the ESPN payload:

    {"fetched_at": "<UTC ISO time>", "source": "<ESPN URL>", "data": {...}}

fetched_at is the time this copy's content last changed, so a file is only
rewritten (and committed) when ESPN's data actually changed.

Usage: python scripts/fetch_espn_backup.py [--out data/espn] [--full]
  --full  also refresh slow-changing files (player stats, team schedules,
          closing odds) even if they were checked recently.
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

SITE = "https://site.api.espn.com/apis/site/v2/sports/football/nfl"
SCOREBOARD = SITE + "/scoreboard"
STANDINGS = "https://site.api.espn.com/apis/v2/sports/football/nfl/standings?level=2"
LEADERS = "https://site.api.espn.com/apis/site/v3/sports/football/nfl/leaders"
BYATHLETE = "https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/statistics/byathlete"
CORE_ODDS = "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/{id}/competitions/{id}/odds"
TEAM_IDS = list(range(1, 31)) + [33, 34]
H2H_SEASONS_BACK = 3  # matchup.js loads season .. season-3 schedules

# players.html: category, sort, and whether the "qualified" filter is offered.
PLAYER_SOURCES = [
    ("offense:passing", "passing.passingYards:desc", True),
    ("offense:rushing", "rushing.rushingYards:desc", True),
    ("offense:receiving", "receiving.receivingYards:desc", True),
    ("defense:defensive", "defensive.totalTackles:desc", False),
    ("defense:defensiveInterceptions", "defensiveInterceptions.interceptions:desc", False),
    ("specialTeams:kicking", "kicking.fieldGoalsMade:desc", True),
    ("specialTeams:punting", "punting.punts:desc", True),
    ("specialTeams:returning", "returning.kickReturnYards:desc", True),
]

SLOW_EVERY = timedelta(minutes=50)       # player stats
HISTORY_EVERY = timedelta(hours=6)       # current-season schedules and closing odds
KEEP_DATE_FILES_DAYS = 8
KEEP_SUMMARY_DAYS = 21

UA = {"User-Agent": "Mozilla/5.0 (compatible; PFU-backup/1.0)", "Accept": "application/json"}


def now_utc():
    return datetime.now(timezone.utc)


def iso(dt):
    return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_iso(s):
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except Exception:
        return None


def eastern_date(dt):
    return dt.astimezone(ZoneInfo("America/New_York")).strftime("%Y%m%d")


# ---------- file naming: must match backupPath() in espn-fetch.js ----------

def backup_name(url):
    u = urllib.parse.urlsplit(url)
    q = urllib.parse.parse_qs(u.query)
    one = lambda k: q.get(k, [""])[0]
    host, path = u.hostname, u.path
    if host == "site.api.espn.com" and path == "/apis/site/v2/sports/football/nfl/scoreboard":
        if not q:
            return "scoreboard.json"
        if "dates" in q:
            return "scoreboard-dates-%s.json" % one("dates")
        if "seasontype" in q and "week" in q:
            return "scoreboard-seasontype-%s-week-%s.json" % (one("seasontype"), one("week"))
    if host == "site.api.espn.com" and path == "/apis/v2/sports/football/nfl/standings":
        return "standings.json"
    if host == "site.api.espn.com" and path == "/apis/site/v3/sports/football/nfl/leaders":
        return "leaders.json"
    if host == "site.api.espn.com" and path == "/apis/site/v2/sports/football/nfl/summary":
        return "summary-%s.json" % one("event")
    if host == "site.api.espn.com" and path.startswith("/apis/site/v2/sports/football/nfl/teams/") and path.endswith("/schedule"):
        tid = path.split("/")[-2]
        return "team-%s-schedule-%s.json" % (tid, one("season"))
    if host == "sports.core.api.espn.com" and path.endswith("/odds"):
        return "core-odds-%s.json" % path.split("/")[-2]
    if host == "site.web.api.espn.com" and path == "/apis/common/v3/sports/football/nfl/statistics/byathlete":
        cat = one("category").replace(":", "-")
        return "byathlete-%s-q%s-p%s.json" % (cat, "1" if one("isqualified") == "true" else "0", one("page") or "1")
    raise ValueError("no backup name for " + url)


def byathlete_url(category, sort, qualified, page):
    # Same parameter order as buildUrl() in player-stats.js.
    params = [("region", "us"), ("lang", "en"), ("contentorigin", "espn"),
              ("isqualified", "true" if qualified else "false"), ("page", str(page)),
              ("limit", "1000"), ("category", category), ("sort", sort)]
    return BYATHLETE + "?" + urllib.parse.urlencode(params, quote_via=urllib.parse.quote)


# ---------- IO ----------

# Fields ESPN changes constantly that no page displays. A change limited to
# these does not rewrite (or commit) the saved copy.
VOLATILE_KEYS = {"tickets"}


def comparable(value, key=None):
    if isinstance(value, dict):
        return {k: comparable(v, k) for k, v in value.items() if k not in VOLATILE_KEYS and not (key == "news" and k == "articles")}
    if isinstance(value, list):
        return [comparable(v, key) for v in value]
    return value


class Store:
    def __init__(self, out):
        self.out = out
        os.makedirs(out, exist_ok=True)
        self.written = 0
        self.unchanged = 0
        self.failed = []
        self.requests = 0
        self.state_path = os.path.join(out, "_state.json")
        try:
            with open(self.state_path) as f:
                self.state = json.load(f)
        except Exception:
            self.state = {}

    def path(self, url):
        return os.path.join(self.out, backup_name(url))

    def read(self, url):
        try:
            with open(self.path(url)) as f:
                return json.load(f)
        except Exception:
            return None

    def fetch(self, url, tries=3):
        last = None
        for i in range(tries):
            self.requests += 1
            try:
                req = urllib.request.Request(url, headers=UA)
                with urllib.request.urlopen(req, timeout=25) as res:
                    if res.status != 200:
                        raise RuntimeError("HTTP %s" % res.status)
                    return json.loads(res.read().decode("utf-8"))
            except urllib.error.HTTPError as e:
                last = e
                if e.code == 404:
                    break
            except Exception as e:
                last = e
            time.sleep(1.5 * (i + 1))
        raise RuntimeError("%s: %s" % (url, last))

    def save(self, url, data):
        p = self.path(url)
        old = None
        try:
            with open(p) as f:
                old = json.load(f)
        except Exception:
            pass
        if old is not None and comparable(old.get("data")) == comparable(data) and old.get("source") == url:
            self.unchanged += 1
            return False
        tmp = p + ".tmp"
        with open(tmp, "w") as f:
            json.dump({"fetched_at": iso(now_utc()), "source": url, "data": data}, f, separators=(",", ":"), ensure_ascii=False)
            f.write("\n")
        os.replace(tmp, p)
        self.written += 1
        return True

    def grab(self, url):
        """Fetch and save one URL. Returns the payload (fresh or previously saved)."""
        try:
            data = self.fetch(url)
        except Exception as e:
            self.failed.append(str(e))
            old = self.read(url)
            return old.get("data") if old else None
        self.save(url, data)
        return data

    def due(self, key, every, full):
        if full:
            return True
        t = parse_iso(self.state.get(key))
        if t is None:
            # _state.json is not committed, so a fresh checkout has no record.
            # The workflow passes --full on hourly runs and manual full runs.
            return False
        return now_utc() - t >= every

    def mark(self, key):
        self.state[key] = iso(now_utc())


def events_of(data):
    return [e for e in (data or {}).get("events") or [] if isinstance(e, dict) and e.get("id")]


def state_of(e):
    st = e.get("status") or {}
    if not (st.get("type")):
        st = ((e.get("competitions") or [{}])[0].get("status")) or st
    return (st.get("type") or {}).get("state")


def previous_week_target(season_type, week):
    if week > 1:
        return season_type, week - 1
    if season_type == 2:
        return 1, 4
    if season_type == 3:
        return 2, 18
    return None


def later_weeks(season_type, week):
    last = 18 if season_type == 2 else 5 if season_type == 3 else week
    out = [(season_type, w) for w in range(week + 1, min(week + 3, last) + 1)]
    if season_type == 2:
        out += [(3, 1), (3, 2)]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/espn")
    ap.add_argument("--full", action="store_true")
    args = ap.parse_args()
    st = Store(args.out)
    now = now_utc()

    # --- scoreboards ---
    base = st.grab(SCOREBOARD)
    dates = []
    for d in range(0, 4):
        stamp = eastern_date(now - timedelta(days=d))
        if stamp not in dates:
            dates.append(stamp)
    dated = [st.grab(SCOREBOARD + "?dates=" + s) for s in dates]

    week_payloads = {}
    if base:
        season_type = int((base.get("season") or {}).get("type") or 0)
        week = int((base.get("week") or {}).get("number") or 0)
        season_year = int((base.get("season") or {}).get("year") or now.year)
        targets = []
        prev = previous_week_target(season_type, week)
        if prev:
            targets.append(prev)
        targets.append((season_type, week))
        targets += later_weeks(season_type, week)
        for s, w in dict.fromkeys(targets):
            if s and w:
                week_payloads[(s, w)] = st.grab(SCOREBOARD + "?seasontype=%d&week=%d" % (s, w))
    else:
        season_year = now.year
        prev = None

    # --- standings and leaders (index.html) ---
    st.grab(STANDINGS)
    st.grab(LEADERS)

    # --- game summaries (boxscore.html, matchup.html) ---
    wanted = {}
    for e in events_of(base):
        wanted[str(e["id"])] = e
    for p in dated:
        for e in events_of(p):
            wanted[str(e["id"])] = e
    for (s, w), p in week_payloads.items():
        # Previous week and current week in full (scores.html and betting links),
        # later weeks only for games that are already live or final.
        for e in events_of(p):
            # Previous, current and later weeks in full, so box score and matchup
            # links from scores.html and the betting lines have a saved copy.
            wanted[str(e["id"])] = e
    summary_ids = set()
    for gid in sorted(wanted):
        url = SITE + "/summary?event=" + gid
        summary_ids.add(gid)
        st.grab(url)

    # --- player stats (players.html), slow ---
    missing_players = not os.path.exists(os.path.join(args.out, backup_name(byathlete_url(*PLAYER_SOURCES[0][:2], False, 1))))
    if missing_players or st.due("players", SLOW_EVERY, args.full):
        ok = True
        for cat, sort, has_q in PLAYER_SOURCES:
            for qualified in ([False, True] if has_q else [False]):
                page = 1
                while True:
                    url = byathlete_url(cat, sort, qualified, page)
                    data = st.grab(url)
                    if data is None:
                        ok = False
                        break
                    pages = int(((data.get("pagination") or {}).get("pages")) or 1)
                    if page >= pages or page >= 5:
                        break
                    page += 1
        if ok:
            st.mark("players")

    # --- matchup history: team schedules and closing odds ---
    missing_history = not os.path.exists(os.path.join(args.out, "team-1-schedule-%d.json" % season_year))
    if missing_history or st.due("history", HISTORY_EVERY, args.full):
        ok = True
        schedules = {}
        for tid in TEAM_IDS:
            for season in range(season_year, season_year - H2H_SEASONS_BACK - 1, -1):
                url = SITE + "/teams/%d/schedule?season=%d" % (tid, season)
                if season < season_year and st.read(url) is not None:
                    schedules[(tid, season)] = st.read(url).get("data")
                    continue
                data = st.grab(url)
                if data is None:
                    ok = False
                schedules[(tid, season)] = data
        odds_ids = set()
        for (tid, season), data in schedules.items():
            for e in events_of(data):
                comp = (e.get("competitions") or [{}])[0]
                t = ((comp.get("status") or {}).get("type")) or {}
                stype = (e.get("seasonType") or {}).get("type")
                if stype == 1:
                    continue
                if not (t.get("completed") or t.get("state") == "post"):
                    continue
                gid = str(e["id"])
                url = CORE_ODDS.format(id=gid)
                if season < season_year and os.path.exists(st.path(url)):
                    continue
                odds_ids.add(gid)
        for gid in sorted(odds_ids):
            if st.grab(CORE_ODDS.format(id=gid)) is None:
                ok = False
        if ok:
            st.mark("history")

    # --- prune old dated scoreboards and old summaries ---
    cutoff_dates = {(now - timedelta(days=d)).astimezone(ZoneInfo("America/New_York")).strftime("%Y%m%d") for d in range(KEEP_DATE_FILES_DAYS)}
    removed = 0
    for name in os.listdir(args.out):
        p = os.path.join(args.out, name)
        if name.startswith("scoreboard-dates-") and name.endswith(".json"):
            if name[len("scoreboard-dates-"):-5] not in cutoff_dates:
                os.remove(p)
                removed += 1
        elif name.startswith("summary-") and name.endswith(".json"):
            gid = name[len("summary-"):-5]
            if gid in summary_ids:
                continue
            try:
                with open(p) as f:
                    fetched = parse_iso(json.load(f).get("fetched_at"))
            except Exception:
                fetched = None
            if fetched is None or now - fetched > timedelta(days=KEEP_SUMMARY_DAYS):
                os.remove(p)
                removed += 1

    with open(st.state_path, "w") as f:
        json.dump(st.state, f, indent=1, sort_keys=True)
        f.write("\n")

    print("requests=%d written=%d unchanged=%d removed=%d failed=%d" % (st.requests, st.written, st.unchanged, removed, len(st.failed)))
    for f in st.failed[:20]:
        print("  failed:", f)
    # Fail the run only if the core scoreboard copy is missing entirely.
    if base is None:
        print("No scoreboard data available.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
