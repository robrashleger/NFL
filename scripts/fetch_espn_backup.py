#!/usr/bin/env python3
"""Save copies of the ESPN JSON the site's pages load, under data/espn/.

The pages always try ESPN live first (espn-fetch.js) and only read these files
when ESPN fails. Each file is named after its endpoint and parameters, and wraps
the trimmed ESPN payload (see espn_slim.py):

    {"fetched_at": "<UTC ISO time>", "source": "<ESPN URL>", "data": {...}}

fetched_at is the time this copy's content last changed, so a file is only
rewritten (and committed) when ESPN's data actually changed.

Usage: python scripts/fetch_espn_backup.py [--out data/espn] [--migrate-only]
Player stats, team schedules and closing odds refresh at most once a day,
after 09:17 UTC. Matchup history is consolidated by season.
"""
import argparse
import json
import re
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from concurrent.futures import ThreadPoolExecutor
from espn_slim import slim, slim_core_odds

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

DAILY_CRON = "17 9 * * *"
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

class Store:
    def __init__(self, out):
        self.out = out
        os.makedirs(out, exist_ok=True)
        self.written = 0
        self.unchanged = 0
        self.failed = []
        self.requests = 0
        self.state_name = "daily-refresh.json"
        self.state = self.load(self.state_name) or {}

    def load(self, name):
        try:
            with open(os.path.join(self.out, name), encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return None

    def path(self, url):
        return os.path.join(self.out, backup_name(url))

    def read(self, url):
        return self.load(backup_name(url))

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
            if i + 1 < tries:
                time.sleep(1.5 * (i + 1))
        raise RuntimeError("%s: %s" % (url, last))

    def write(self, name, obj):
        p = os.path.join(self.out, name)
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(json.dumps(obj, separators=(",", ":"), ensure_ascii=False))
        os.replace(tmp, p)
        self.written += 1

    def write_data(self, name, data, source=None, fetched_at=None):
        path = os.path.join(self.out, name)
        old = self.load(name)
        if old is not None and old.get("data") == data and old.get("source") == source:
            with open(path, encoding="utf-8") as f:
                text = f.read()
            compact = json.dumps(old, separators=(",", ":"), ensure_ascii=False)
            if text != compact:
                self.write(name, old)
            else:
                self.unchanged += 1
            return False
        obj = {"fetched_at": fetched_at or iso(now_utc())}
        if source is not None:
            obj["source"] = source
        obj["data"] = data
        self.write(name, obj)
        return True

    def save(self, url, data):
        name = backup_name(url)
        q = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
        data = slim(data, name, q)
        self.write_data(name, data, source=url)
        return data

    def grab(self, url):
        """Fetch and save one URL. Returns the payload (fresh or previously saved)."""
        try:
            data = self.fetch(url)
        except Exception as e:
            self.failed.append(str(e))
            old = self.read(url)
            return old.get("data") if old else None
        return self.save(url, data)

    def due(self, key):
        return self.state.get(key) != daily_window(now_utc())

    def mark(self, key):
        self.state[key] = daily_window(now_utc())


def daily_window(now):
    boundary = now.replace(hour=9, minute=17, second=0, microsecond=0)
    if now < boundary:
        boundary -= timedelta(days=1)
    return boundary.date().isoformat()


def schedules_name(season):
    return "schedules-%s.json" % season


CLOSING_ODDS = "closing-odds.json"


def migrate(st):
    """Trim existing backups and combine legacy per-team and per-game history files."""
    legacy = [n for n in os.listdir(st.out)
              if re.fullmatch(r"team-\d+-schedule-\d+\.json|core-odds-\d+\.json", n)]
    schedules = {}
    odds = {}
    stamps = {}

    def stamp(name, value):
        if value and (name not in stamps or value < stamps[name]):
            stamps[name] = value

    for n in sorted(os.listdir(st.out)):
        if not n.endswith(".json") or n in ("_state.json", st.state_name, CLOSING_ODDS) or n.startswith("schedules-"):
            continue
        saved = st.load(n)
        if not saved or "data" not in saved:
            continue
        q = urllib.parse.parse_qs(urllib.parse.urlsplit(saved.get("source") or "").query)
        data = slim(saved["data"], n, q)
        m = re.fullmatch(r"team-(\d+)-schedule-(\d+)\.json", n)
        if m:
            tid, season = m.groups()
            target = schedules_name(season)
            if target not in schedules:
                schedules[target] = (st.load(target) or {}).get("data") or {"teams": {}}
            schedules[target]["teams"].setdefault(tid, data)
            stamp(target, saved.get("fetched_at"))
        elif n.startswith("core-odds-"):
            gid = n[len("core-odds-"):-5]
            odds.setdefault(gid, data)
            stamp(CLOSING_ODDS, saved.get("fetched_at"))
        else:
            st.write_data(n, data, source=saved.get("source"), fetched_at=saved.get("fetched_at"))

    for target, data in schedules.items():
        st.write_data(target, data, fetched_at=stamps.get(target))
    if odds:
        existing = (st.load(CLOSING_ODDS) or {}).get("data") or {"games": {}}
        for gid, data in odds.items():
            existing["games"].setdefault(gid, data)
        st.write_data(CLOSING_ODDS, existing, fetched_at=stamps.get(CLOSING_ODDS))
    for n in legacy:
        os.remove(os.path.join(st.out, n))
    if legacy:
        for key in ("players", "history"):
            st.state.setdefault(key, daily_window(now_utc()))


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


def save_state(st):
    old = st.load(st.state_name)
    if old != st.state:
        st.write(st.state_name, dict(sorted(st.state.items())))


def refresh_history(st, season_year):
    seasons = list(range(season_year, season_year - H2H_SEASONS_BACK - 1, -1))
    bundles = {}
    for season in seasons:
        bundles[season] = (st.load(schedules_name(season)) or {}).get("data") or {"teams": {}}

    jobs = []
    for season in seasons:
        for tid in TEAM_IDS:
            if season < season_year and str(tid) in bundles[season]["teams"]:
                continue
            jobs.append((tid, season, SITE + "/teams/%d/schedule?season=%d" % (tid, season)))

    def get(url):
        try:
            return url, st.fetch(url), None
        except Exception as e:
            return url, None, str(e)

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(get, [j[2] for j in jobs]))
    for (tid, season, url), (_, data, error) in zip(jobs, results):
        if error:
            st.failed.append(error)
        else:
            bundles[season]["teams"][str(tid)] = slim(data, backup_name(url))

    closing = (st.load(CLOSING_ODDS) or {}).get("data") or {"games": {}}
    needed = set()
    fetch_ids = set()
    now = now_utc()
    for season in seasons:
        for data in bundles[season]["teams"].values():
            for e in events_of(data):
                comp = (e.get("competitions") or [{}])[0] or {}
                t = (comp.get("status") or {}).get("type") or {}
                stype = (e.get("seasonType") or {}).get("type")
                if stype == 1:
                    continue
                if not (t.get("completed") or t.get("state") == "post"):
                    continue
                gid = str(e["id"])
                needed.add(gid)
                if gid not in closing["games"]:
                    fetch_ids.add(gid)
                elif season == season_year:
                    kickoff = parse_iso(e.get("date") or comp.get("date") or "")
                    # Closing lines are stable; recheck only recent games.
                    if kickoff and now - kickoff <= timedelta(days=2):
                        fetch_ids.add(gid)

    ids = sorted(fetch_ids)
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(get, [CORE_ODDS.format(id=gid) for gid in ids]))
    for gid, (_, data, error) in zip(ids, results):
        if error:
            st.failed.append(error)
        else:
            closing["games"][gid] = slim_core_odds(data)

    for season in seasons:
        if bundles[season]["teams"]:
            st.write_data(schedules_name(season), bundles[season])
    closing["games"] = {gid: closing["games"][gid] for gid in sorted(closing["games"]) if gid in needed}
    st.write_data(CLOSING_ODDS, closing)
    for name in os.listdir(st.out):
        m = re.fullmatch(r"schedules-(\d+)\.json", name)
        if m and int(m.group(1)) not in seasons:
            os.remove(os.path.join(st.out, name))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/espn")
    ap.add_argument("--migrate-only", action="store_true",
                    help="Trim and consolidate existing files without fetching ESPN")
    args = ap.parse_args()
    st = Store(args.out)
    now = now_utc()
    migrate(st)
    if args.migrate_only:
        save_state(st)
        print("migrated: written=%d unchanged=%d" % (st.written, st.unchanged))
        return 0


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

    # --- player stats and matchup history: at most once a day ---
    missing_players = not os.path.exists(os.path.join(args.out, backup_name(byathlete_url(*PLAYER_SOURCES[0][:2], False, 1))))
    if missing_players or st.due("players"):
        st.mark("players")
        expected = set()
        complete = True
        for cat, sort, has_q in PLAYER_SOURCES:
            for qualified in ([False, True] if has_q else [False]):
                page = 1
                while True:
                    url = byathlete_url(cat, sort, qualified, page)
                    expected.add(backup_name(url))
                    data = st.grab(url)
                    if data is None:
                        complete = False
                        break
                    pages = int(((data.get("pagination") or {}).get("pages")) or 1)
                    if page >= pages or page >= 5:
                        break
                    page += 1
        if complete:
            for name in os.listdir(args.out):
                if name.startswith("byathlete-") and name.endswith(".json") and name not in expected:
                    os.remove(os.path.join(args.out, name))

    missing_history = not os.path.exists(os.path.join(args.out, schedules_name(season_year)))
    if base and (missing_history or st.due("history")):
        st.mark("history")
        refresh_history(st, season_year)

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

    # --- prune weekly scoreboards that the site no longer requests ---
    if base:
        active = {backup_name(SCOREBOARD + "?seasontype=%d&week=%d" % (a, b)) for a, b in week_payloads}
        for name in os.listdir(args.out):
            if name.startswith("scoreboard-seasontype-") and name.endswith(".json") and name not in active:
                os.remove(os.path.join(args.out, name))

    save_state(st)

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
