#!/usr/bin/env python3
"""Fetch NFL odds from The Odds API (v4) and write compact static JSON for PFU.

The API key is read from the ODDS_API_KEY environment variable and is never
written to disk or printed. The browser only ever loads data/odds.json.

Cost: markets (h2h,spreads,totals = 3) x 1 group of up to 10 bookmakers = 3 credits per call.

Usage:
  python scripts/fetch_odds.py                 # live call (3 credits)
  python scripts/fetch_odds.py --from-file F   # rebuild from a cached response (0 credits)
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API = "https://api.the-odds-api.com/v4/sports/americanfootball_nfl/odds"
ESPN = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard"
# State-licensed US sportsbooks only. Keep in sync with odds-compare.js.
# Every group of up to 10 bookmakers is billed as one region; do not exceed 10
# without revisiting the credit budget in .github/workflows/odds.yml.
ALLOWED_BOOKMAKERS = (
    "draftkings", "fanduel", "betmgm", "williamhill_us", "fanatics",
    "betrivers", "espnbet", "hardrockbet", "ballybet", "betparx",
)
assert len(ALLOWED_BOOKMAKERS) <= 10

PARAMS = {
    "bookmakers": ",".join(ALLOWED_BOOKMAKERS),
    "markets": "h2h,spreads,totals",
    "oddsFormat": "american",
    "dateFormat": "iso",
}

# Odds API full team name -> ESPN abbreviation (plus common variants).
TEAM_ABBR = {
    "arizona cardinals": "ARI", "atlanta falcons": "ATL", "baltimore ravens": "BAL",
    "buffalo bills": "BUF", "carolina panthers": "CAR", "chicago bears": "CHI",
    "cincinnati bengals": "CIN", "cleveland browns": "CLE", "dallas cowboys": "DAL",
    "denver broncos": "DEN", "detroit lions": "DET", "green bay packers": "GB",
    "houston texans": "HOU", "indianapolis colts": "IND", "jacksonville jaguars": "JAX",
    "kansas city chiefs": "KC", "las vegas raiders": "LV", "los angeles chargers": "LAC",
    "los angeles rams": "LAR", "miami dolphins": "MIA", "minnesota vikings": "MIN",
    "new england patriots": "NE", "new orleans saints": "NO", "new york giants": "NYG",
    "new york jets": "NYJ", "philadelphia eagles": "PHI", "pittsburgh steelers": "PIT",
    "san francisco 49ers": "SF", "seattle seahawks": "SEA", "tampa bay buccaneers": "TB",
    "tennessee titans": "TEN", "washington commanders": "WSH",
    "washington football team": "WSH", "washington redskins": "WSH",
    "oakland raiders": "LV", "san diego chargers": "LAC", "st. louis rams": "LAR",
}
NICKNAMES = {name.split()[-1]: abbr for name, abbr in TEAM_ABBR.items()}
NICKNAMES["49ers"] = "SF"


def team_abbr(name):
    key = " ".join(str(name or "").lower().replace("\u2019", "'").split())
    if key in TEAM_ABBR:
        return TEAM_ABBR[key]
    last = key.split()[-1] if key else ""
    return NICKNAMES.get(last)


def parse_time(value):
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def fetch_json(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": "ProFootballUncensored/1.0 (+github pages)"})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read().decode("utf-8")), dict(res.headers)


def espn_events():
    """Current and next scoreboard weeks, so late-week odds for next week still match."""
    events = []
    try:
        data, _ = fetch_json(ESPN)
    except Exception as err:  # ESPN is optional; client can still match by name/date
        print("ESPN scoreboard unavailable:", err, file=sys.stderr)
        return events
    events.extend(data.get("events") or [])
    season = (data.get("season") or {}).get("year")
    stype = (data.get("season") or {}).get("type")
    week = (data.get("week") or {}).get("number")
    if season and stype and week:
        try:
            nxt, _ = fetch_json(f"{ESPN}?dates={season}&seasontype={stype}&week={int(week) + 1}")
            events.extend(nxt.get("events") or [])
        except Exception as err:
            print("ESPN next week unavailable:", err, file=sys.stderr)
    return events


def espn_index(events):
    index = []
    for ev in events:
        comp = (ev.get("competitions") or [{}])[0]
        sides = {}
        for c in comp.get("competitors") or []:
            sides[c.get("homeAway")] = ((c.get("team") or {}).get("abbreviation") or "").upper()
        when = parse_time(comp.get("date") or ev.get("date"))
        if sides.get("home") and sides.get("away") and when:
            index.append({"id": str(ev.get("id")), "home": sides["home"], "away": sides["away"], "time": when})
    return index


def match_espn(game, index):
    home = team_abbr(game.get("home_team"))
    away = team_abbr(game.get("away_team"))
    start = parse_time(game.get("commence_time"))
    if not (home and away and start):
        return None
    best = None
    for ev in index:
        if ev["home"] != home or ev["away"] != away:
            continue
        gap = abs((ev["time"] - start).total_seconds())
        if gap <= 36 * 3600 and (best is None or gap < best[0]):
            best = (gap, ev["id"])
    return best[1] if best else None


def outcome(market, name):
    for o in market.get("outcomes") or []:
        if o.get("name") == name:
            return o
    return None


def compact_book(book, home, away):
    markets = {m.get("key"): m for m in book.get("markets") or []}
    out = {"key": book.get("key"), "title": book.get("title") or book.get("key"),
           "last_update": book.get("last_update")}
    h2h = markets.get("h2h")
    if h2h:
        a, h = outcome(h2h, away), outcome(h2h, home)
        out["h2h"] = {"away": a.get("price") if a else None, "home": h.get("price") if h else None}
    spreads = markets.get("spreads")
    if spreads:
        a, h = outcome(spreads, away), outcome(spreads, home)
        out["spreads"] = {
            "away": {"point": a.get("point"), "price": a.get("price")} if a else None,
            "home": {"point": h.get("point"), "price": h.get("price")} if h else None,
        }
    totals = markets.get("totals")
    if totals:
        o, u = outcome(totals, "Over"), outcome(totals, "Under")
        out["totals"] = {
            "over": {"point": o.get("point"), "price": o.get("price")} if o else None,
            "under": {"point": u.get("point"), "price": u.get("price")} if u else None,
        }
    return out


def header(headers, name):
    for k, v in headers.items():
        if k.lower() == name:
            try:
                return int(float(v))
            except (TypeError, ValueError):
                return v
    return None


def write_json(path, payload):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write("\n")
    os.replace(tmp, path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data")
    ap.add_argument("--from-file", help="cached Odds API response; skips the paid API call")
    ap.add_argument("--headers-file", help="cached response headers (for --from-file)")
    args = ap.parse_args()

    if args.from_file:
        with open(args.from_file, encoding="utf-8") as fh:
            games = json.load(fh)
        headers = {}
        if args.headers_file:
            for line in open(args.headers_file, encoding="utf-8"):
                if ":" in line:
                    k, v = line.split(":", 1)
                    headers[k.strip()] = v.strip()
    else:
        key = os.environ.get("ODDS_API_KEY", "").strip()
        if not key:
            print("ODDS_API_KEY is not set", file=sys.stderr)
            return 2
        url = API + "?" + urllib.parse.urlencode({**PARAMS, "apiKey": key})
        try:
            games, headers = fetch_json(url)
        except urllib.error.HTTPError as err:
            # Never echo the URL: it contains the key.
            print(f"Odds API request failed: HTTP {err.code}", file=sys.stderr)
            return 1
        except Exception as err:
            print("Odds API request failed:", type(err).__name__, file=sys.stderr)
            return 1

    if not isinstance(games, list):
        print("Unexpected Odds API response", file=sys.stderr)
        return 1

    index = espn_index(espn_events())
    fetched_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    compact = []
    matched = 0
    for g in games:
        home, away = g.get("home_team"), g.get("away_team")
        espn_id = match_espn(g, index)
        matched += 1 if espn_id else 0
        compact.append({
            "id": g.get("id"),
            "espn_id": espn_id,
            "commence_time": g.get("commence_time"),
            "home_team": home,
            "away_team": away,
            "home_abbr": team_abbr(home),
            "away_abbr": team_abbr(away),
            "bookmakers": [compact_book(b, home, away) for b in g.get("bookmakers") or [] if b.get("key") in ALLOWED_BOOKMAKERS],
        })
    compact.sort(key=lambda g: g.get("commence_time") or "")

    os.makedirs(args.out, exist_ok=True)
    write_json(os.path.join(args.out, "odds.json"), {
        "source": "The Odds API",
        "fetched_at": fetched_at,
        "games": compact,
    })
    meta_path = os.path.join(args.out, "odds_meta.json")
    meta = {
        "fetched_at": fetched_at,
        "games": len(compact),
        "espn_matched": matched,
        "requests_remaining": header(headers, "x-requests-remaining"),
        "requests_used": header(headers, "x-requests-used"),
        "requests_last": header(headers, "x-requests-last"),
    }
    if args.from_file and os.path.exists(meta_path) and meta["requests_remaining"] is None:
        pass
    write_json(meta_path, meta)
    books = sorted({b["key"] for g in compact for b in g["bookmakers"]})
    print(f"Wrote {len(compact)} games ({matched} matched to ESPN). Books: {', '.join(books)}")
    print(f"Credits remaining: {meta['requests_remaining']}, used: {meta['requests_used']}, last call: {meta['requests_last']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
