#!/usr/bin/env python3
"""Build data/futures.json for the PFU Futures & Awards page.

Sources (all public, documented endpoints):
  * Kalshi public market data API (no auth)
  * Polymarket Gamma API (no auth)
  * Licensed US sportsbooks via The Odds API outrights (Super Bowl winner only;
    The Odds API lists no NFL award or conference outrights)

Credit budget: The Odds API outrights call costs 1 credit (1 market x 1 group of
up to 10 bookmakers). Sportsbook futures are refreshed at most once per 20 hours,
so at most ~1 credit/day (~31/month). Kalshi and Polymarket are free.

If a source fails, its previous data from the existing output file is kept and
marked stale, so the page never goes blank.

Usage:
  python scripts/fetch_futures.py                 # normal run
  python scripts/fetch_futures.py --force-books   # ignore the 20h sportsbook gate
  python scripts/fetch_futures.py --books-file F  # use a saved Odds API response (0 credits)
  python scripts/fetch_futures.py --skip-books    # never call The Odds API
"""
import argparse
import json
import os
import re
import sys
import unicodedata
import urllib.parse
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

OUT_DEFAULT = os.path.join("data", "futures.json")
UA = {"User-Agent": "ProFootballUncensored/1.0 (+https://robrashleger.github.io/NFL/)", "Accept": "application/json"}

KALSHI = "https://api.elections.kalshi.com/trade-api/v2"
GAMMA = "https://gamma-api.polymarket.com"
ODDS_API = "https://api.the-odds-api.com/v4/sports/americanfootball_nfl_super_bowl_winner/odds"

# State-licensed US sportsbooks only. Keep in sync with scripts/fetch_odds.py.
ALLOWED_BOOKMAKERS = (
    "draftkings", "fanduel", "betmgm", "williamhill_us", "fanatics",
    "betrivers", "espnbet", "hardrockbet", "ballybet", "betparx",
)
BOOK_NAMES = {
    "draftkings": "DraftKings", "fanduel": "FanDuel", "betmgm": "BetMGM",
    "williamhill_us": "Caesars", "fanatics": "Fanatics", "betrivers": "BetRivers",
    "espnbet": "ESPN Bet", "hardrockbet": "Hard Rock Bet", "ballybet": "Bally Bet",
    "betparx": "betPARX",
}
BOOKS_MIN_AGE = timedelta(hours=20)

MARKETS = [
    # key, label, group, kalshi series, polymarket slug, odds api sport key
    ("super_bowl", "Super Bowl Winner", "championship", "KXSB", "pro-football-2027-champion-20260729185915366", "americanfootball_nfl_super_bowl_winner"),
    ("afc_champion", "AFC Champion", "championship", "KXNFLAFCCHAMP", "pro-football-2027-afc-champion", None),
    ("nfc_champion", "NFC Champion", "championship", "KXNFLNFCCHAMP", "pro-football-2027-nfc-champion", None),
    ("mvp", "MVP", "award", "KXNFLMVP", "pro-football-2026-mvp-winner", None),
    ("opoy", "Offensive Player of the Year", "award", "KXNFLOPOTY", "pro-football-2026-27-ap-offensive-player-of-the-year-winner", None),
    ("dpoy", "Defensive Player of the Year", "award", "KXNFLDPOTY", "pro-football-2026-27-ap-defensive-player-of-the-year-winner", None),
    ("oroy", "Offensive Rookie of the Year", "award", "KXNFLOROTY", "pro-football-2026-27-ap-offensive-rookie-of-the-year-winner", None),
    ("droy", "Defensive Rookie of the Year", "award", "KXNFLDROTY", "pro-football-2026-27-ap-defensive-rookie-of-the-year-winner", None),
    ("coty", "Coach of the Year", "award", "KXNFLCOTY", "pro-football-2026-27-ap-coach-of-the-year-winner", None),
    ("cpoy", "Comeback Player of the Year", "award", "KXNFLCPOTY", "pro-football-2026-27-ap-comeback-player-of-the-year-winner", None),
]

TEAM_BY_CITY = {
    "arizona": ("ARI", "Arizona Cardinals"), "atlanta": ("ATL", "Atlanta Falcons"),
    "baltimore": ("BAL", "Baltimore Ravens"), "buffalo": ("BUF", "Buffalo Bills"),
    "carolina": ("CAR", "Carolina Panthers"), "chicago": ("CHI", "Chicago Bears"),
    "cincinnati": ("CIN", "Cincinnati Bengals"), "cleveland": ("CLE", "Cleveland Browns"),
    "dallas": ("DAL", "Dallas Cowboys"), "denver": ("DEN", "Denver Broncos"),
    "detroit": ("DET", "Detroit Lions"), "green bay": ("GB", "Green Bay Packers"),
    "houston": ("HOU", "Houston Texans"), "indianapolis": ("IND", "Indianapolis Colts"),
    "jacksonville": ("JAX", "Jacksonville Jaguars"), "kansas city": ("KC", "Kansas City Chiefs"),
    "las vegas": ("LV", "Las Vegas Raiders"), "los angeles c": ("LAC", "Los Angeles Chargers"),
    "los angeles r": ("LAR", "Los Angeles Rams"), "la chargers": ("LAC", "Los Angeles Chargers"),
    "la rams": ("LAR", "Los Angeles Rams"), "los angeles chargers": ("LAC", "Los Angeles Chargers"),
    "los angeles rams": ("LAR", "Los Angeles Rams"), "miami": ("MIA", "Miami Dolphins"),
    "minnesota": ("MIN", "Minnesota Vikings"), "new england": ("NE", "New England Patriots"),
    "new orleans": ("NO", "New Orleans Saints"), "new york g": ("NYG", "New York Giants"),
    "new york j": ("NYJ", "New York Jets"), "new york giants": ("NYG", "New York Giants"),
    "new york jets": ("NYJ", "New York Jets"), "philadelphia": ("PHI", "Philadelphia Eagles"),
    "pittsburgh": ("PIT", "Pittsburgh Steelers"), "san francisco": ("SF", "San Francisco 49ers"),
    "seattle": ("SEA", "Seattle Seahawks"), "tampa bay": ("TB", "Tampa Bay Buccaneers"),
    "tennessee": ("TEN", "Tennessee Titans"), "washington": ("WSH", "Washington Commanders"),
}
for _city, _v in list(TEAM_BY_CITY.items()):
    TEAM_BY_CITY[_v[1].lower()] = _v

# Known spelling differences between sources (normalized form -> canonical normalized form).
ALIASES = {
    "jaxson smith njigba": "jaxon smith njigba",
    "pat surtain": "patrick surtain",
}
SUFFIXES = {"jr", "sr", "ii", "iii", "iv", "v"}
PLACEHOLDER = re.compile(r"^(player|coach|team|candidate) [a-z]{1,2}$")


def now_iso():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_iso(value):
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (ValueError, TypeError):
        return None


def get_json(url, params=None, timeout=30):
    if params:
        url = url + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers=UA)
    delay = 1.5
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:
                return json.loads(res.read().decode("utf-8")), dict(res.headers)
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and attempt < 4:
                time.sleep(delay)
                delay *= 2
                continue
            raise


def norm_person(name):
    s = unicodedata.normalize("NFKD", str(name or "")).encode("ascii", "ignore").decode("ascii").lower()
    s = s.replace("&", " and ")
    s = re.sub(r"[^a-z0-9 ]+", " ", s.replace("-", " ").replace(".", " ").replace("'", ""))
    parts = [p for p in s.split() if p]
    while len(parts) > 2 and parts[-1] in SUFFIXES:
        parts.pop()
    key = " ".join(parts)
    return ALIASES.get(key, key)


def team_info(name):
    s = " ".join(str(name or "").lower().replace(".", "").split())
    return TEAM_BY_CITY.get(s)


def is_placeholder(name):
    n = " ".join(str(name or "").lower().split())
    return n in ("other", "") or bool(PLACEHOLDER.match(n))


def fnum(v):
    try:
        if v is None or v == "":
            return None
        return float(v)
    except (TypeError, ValueError):
        return None


def kalshi_prob(m):
    bid = fnum(m.get("yes_bid_dollars"))
    ask = fnum(m.get("yes_ask_dollars"))
    last = fnum(m.get("last_price_dollars"))
    if bid is not None and ask is not None and ask > 0 and ask < 1 and ask >= bid and (ask - bid) <= 0.10:
        return (bid + ask) / 2, "mid"
    if last:
        return last, "last"
    if bid is not None and ask is not None and ask > 0 and ask >= bid:
        return (bid + ask) / 2, "mid"
    return None, None


def poly_prob(m):
    bid = fnum(m.get("bestBid"))
    ask = fnum(m.get("bestAsk"))
    if bid is not None and ask is not None and ask > 0 and ask < 1 and ask >= bid and (ask - bid) <= 0.10:
        return (bid + ask) / 2, "mid"
    op = m.get("outcomePrices")
    try:
        prices = json.loads(op) if isinstance(op, str) else op
        if prices:
            return float(prices[0]), "outcome"
    except (ValueError, TypeError):
        pass
    last = fnum(m.get("lastTradePrice"))
    if last:
        return last, "last"
    return None, None


def american_to_prob(odds):
    o = float(odds)
    return 100.0 / (o + 100.0) if o > 0 else (-o) / (-o + 100.0)


def fetch_kalshi(series):
    data, _ = get_json(KALSHI + "/events", {"series_ticker": series, "status": "open", "with_nested_markets": "true"})
    events = data.get("events") or []
    if not events:
        raise RuntimeError("no open Kalshi event for " + series)
    # Prefer the newest season event (e.g. KXSB-27).
    events.sort(key=lambda e: e.get("event_ticker", ""), reverse=True)
    ev = events[0]
    rows = []
    for m in ev.get("markets") or []:
        name = m.get("yes_sub_title") or m.get("subtitle") or ""
        status = m.get("status")
        active = status in ("active", "open")
        p, how = kalshi_prob(m) if active else (None, None)
        rows.append({"name": name, "active": active, "prob": p, "how": how,
                     "bid": fnum(m.get("yes_bid_dollars")), "ask": fnum(m.get("yes_ask_dollars")),
                     "last": fnum(m.get("last_price_dollars"))})
    return {"event": ev.get("event_ticker"), "title": ev.get("title"), "rows": rows}


def fetch_polymarket(slug):
    data, _ = get_json(GAMMA + "/events", {"slug": slug})
    if not data:
        raise RuntimeError("no Polymarket event for " + slug)
    ev = data[0]
    rows = []
    for m in ev.get("markets") or []:
        name = m.get("groupItemTitle") or m.get("question") or ""
        active = bool(m.get("active")) and not m.get("closed") and not is_placeholder(name)
        p, how = poly_prob(m) if active else (None, None)
        rows.append({"name": name, "active": active, "prob": p, "how": how,
                     "bid": fnum(m.get("bestBid")), "ask": fnum(m.get("bestAsk")),
                     "last": fnum(m.get("lastTradePrice"))})
    return {"event": ev.get("slug"), "title": (ev.get("title") or "").strip(), "rows": rows}


def fetch_books(books_file=None):
    if books_file:
        with open(books_file, encoding="utf-8") as fh:
            data = json.load(fh)
        headers = {}
    else:
        key = os.environ.get("ODDS_API_KEY")
        if not key:
            raise RuntimeError("ODDS_API_KEY is not set")
        data, headers = get_json(ODDS_API, {
            "bookmakers": ",".join(ALLOWED_BOOKMAKERS),
            "markets": "outrights",
            "oddsFormat": "american",
            "dateFormat": "iso",
        })
    books = {}
    commence = None
    for ev in data or []:
        commence = ev.get("commence_time") or commence
        for b in ev.get("bookmakers") or []:
            if b.get("key") not in ALLOWED_BOOKMAKERS:
                continue
            for mk in b.get("markets") or []:
                if mk.get("key") != "outrights":
                    continue
                outs = []
                for o in mk.get("outcomes") or []:
                    price = o.get("price")
                    if price is None:
                        continue
                    outs.append({"name": o.get("name"), "odds": int(price), "prob": american_to_prob(price)})
                if outs:
                    books[b["key"]] = {"name": BOOK_NAMES.get(b["key"], b.get("title") or b["key"]),
                                       "last_update": mk.get("last_update") or b.get("last_update"),
                                       "outcomes": outs}
    lower = {k.lower(): v for k, v in headers.items()}
    meta = {
        "requests_remaining": lower.get("x-requests-remaining"),
        "requests_last": lower.get("x-requests-last"),
        "commence_time": commence,
    }
    return books, meta


def pct(p):
    return None if p is None else round(p * 100, 1)


def build_market(spec, kalshi, poly, books):
    key, label, group, _, _, _ = spec
    is_team = group == "championship"
    entries = {}

    def entry_for(name):
        if is_team:
            info = team_info(name)
            if not info:
                return None
            k = info[0]
            disp = info[1]
        else:
            if is_placeholder(name):
                return None
            k = norm_person(name)
            disp = " ".join(str(name).split())
        if not k:
            return None
        e = entries.setdefault(k, {"key": k, "name": disp, "kalshi": None, "polymarket": None, "books": None})
        return e

    eliminated = set()
    for src, payload in (("kalshi", kalshi), ("polymarket", poly)):
        if not payload:
            continue
        for r in payload["rows"]:
            if is_placeholder(r["name"]):
                continue
            e = entry_for(r["name"])
            if e is None:
                continue
            if not r["active"]:
                eliminated.add(e["key"])
                continue
            e[src] = {"prob": pct(r["prob"]), "bid": r["bid"], "ask": r["ask"], "last": r["last"]}

    if books:
        for bk, b in books.items():
            for o in b["outcomes"]:
                e = entry_for(o["name"])
                if e is None:
                    continue
                if e["books"] is None:
                    e["books"] = {"prices": {}}
                e["books"]["prices"][bk] = o["odds"]

    rows = []
    for e in entries.values():
        if e["key"] in eliminated and not (e["kalshi"] or e["polymarket"]):
            continue
        if not (e["kalshi"] or e["polymarket"] or e["books"]):
            continue
        probs = []
        for src in ("kalshi", "polymarket"):
            if e[src] and e[src]["prob"] is not None:
                probs.append(e[src]["prob"])
        if e["books"]:
            prices = e["books"]["prices"]
            implied = [american_to_prob(v) * 100 for v in prices.values()]
            best_book = max(prices, key=lambda b: prices[b])
            e["books"]["avg_prob"] = round(sum(implied) / len(implied), 1)
            e["books"]["best_odds"] = prices[best_book]
            e["books"]["best_book"] = best_book
            e["books"]["best_prob"] = round(american_to_prob(prices[best_book]) * 100, 1)
            e["books"]["count"] = len(prices)
            probs.append(e["books"]["avg_prob"])
        e["consensus"] = round(sum(probs) / len(probs), 2) if probs else 0
        e["sources"] = len(probs)
        rows.append(e)
    rows.sort(key=lambda r: (-r["consensus"], r["name"]))
    return {"key": key, "label": label, "group": group, "kind": "team" if is_team else "person", "rows": rows}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=OUT_DEFAULT)
    ap.add_argument("--force-books", action="store_true")
    ap.add_argument("--skip-books", action="store_true")
    ap.add_argument("--books-file")
    args = ap.parse_args()

    prev = {}
    if os.path.exists(args.out):
        try:
            with open(args.out, encoding="utf-8") as fh:
                prev = json.load(fh)
        except (ValueError, OSError):
            prev = {}
    prev_sources = prev.get("sources") or {}
    prev_markets = {m["key"]: m for m in prev.get("markets") or []}

    now = datetime.now(timezone.utc)
    fetched = now_iso()
    sources = {}
    kalshi_data, poly_data = {}, {}

    k_ok = p_ok = 0
    k_err, p_err = [], []
    for spec in MARKETS:
        key, _, _, series, slug, _ = spec
        try:
            time.sleep(0.4)
            kalshi_data[key] = fetch_kalshi(series)
            k_ok += 1
        except Exception as exc:  # keep going; previous data is reused below
            k_err.append(f"{key}: {exc}")
        try:
            poly_data[key] = fetch_polymarket(slug)
            p_ok += 1
        except Exception as exc:
            p_err.append(f"{key}: {exc}")

    sources["kalshi"] = {"name": "Kalshi", "type": "prediction market", "updated_at": fetched if k_ok else (prev_sources.get("kalshi") or {}).get("updated_at"),
                         "markets_ok": k_ok, "errors": k_err, "stale": k_ok == 0}
    sources["polymarket"] = {"name": "Polymarket", "type": "prediction market", "updated_at": fetched if p_ok else (prev_sources.get("polymarket") or {}).get("updated_at"),
                             "markets_ok": p_ok, "errors": p_err, "stale": p_ok == 0}

    # Sportsbooks: at most once per 20 hours.
    prev_books_src = prev_sources.get("sportsbooks") or {}
    prev_books_at = parse_iso(prev_books_src.get("updated_at"))
    books = None
    books_meta = {}
    refresh_books = not args.skip_books and (
        args.force_books or args.books_file or prev_books_at is None or (now - prev_books_at) >= BOOKS_MIN_AGE
        or not prev.get("books"))
    if refresh_books:
        try:
            books, books_meta = fetch_books(args.books_file)
            if not books:
                raise RuntimeError("no licensed sportsbook returned Super Bowl futures")
            books_time = fetched
            if args.books_file:
                ups = sorted(b.get("last_update") for b in books.values() if b.get("last_update"))
                books_time = ups[-1] if ups else fetched
            sources["sportsbooks"] = {"name": "Licensed sportsbooks", "type": "sportsbook", "updated_at": books_time,
                                      "via": "The Odds API", "stale": False, "errors": [],
                                      "credits_used": books_meta.get("requests_last"),
                                      "credits_remaining": books_meta.get("requests_remaining")}
        except Exception as exc:
            print("Sportsbook futures fetch failed:", exc, file=sys.stderr)
            books = prev.get("books")
            sources["sportsbooks"] = dict(prev_books_src, stale=True, errors=[str(exc)])
    else:
        books = prev.get("books")
        sources["sportsbooks"] = dict(prev_books_src)
        print("Sportsbook futures are less than 20 hours old; keeping them (0 credits).")

    markets = []
    for spec in MARKETS:
        key = spec[0]
        k = kalshi_data.get(key)
        p = poly_data.get(key)
        b = books if spec[5] else None
        m = build_market(spec, k, p, b)
        pm = prev_markets.get(key)
        # If a prediction source failed this run, carry its previous column forward.
        if pm and (k is None or p is None):
            prev_rows = {r["key"]: r for r in pm.get("rows", [])}
            for r in m["rows"]:
                pr = prev_rows.get(r["key"])
                if not pr:
                    continue
                if k is None and pr.get("kalshi"):
                    r["kalshi"] = pr["kalshi"]
                if p is None and pr.get("polymarket"):
                    r["polymarket"] = pr["polymarket"]
            have = {r["key"] for r in m["rows"]}
            for rk, pr in prev_rows.items():
                if rk not in have and ((k is None and pr.get("kalshi")) or (p is None and pr.get("polymarket"))):
                    m["rows"].append(pr)
            for r in m["rows"]:
                probs = [r[s]["prob"] for s in ("kalshi", "polymarket") if r.get(s) and r[s].get("prob") is not None]
                if r.get("books") and r["books"].get("avg_prob") is not None:
                    probs.append(r["books"]["avg_prob"])
                r["consensus"] = round(sum(probs) / len(probs), 2) if probs else 0
                r["sources"] = len(probs)
            m["rows"].sort(key=lambda r: (-r["consensus"], r["name"]))
        m["available"] = {
            "kalshi": bool(k) or bool(pm and any(r.get("kalshi") for r in pm.get("rows", []))),
            "polymarket": bool(p) or bool(pm and any(r.get("polymarket") for r in pm.get("rows", []))),
            "sportsbooks": bool(b) if spec[5] else False,
        }
        m["events"] = {"kalshi": (k or {}).get("event"), "polymarket": (p or {}).get("event")}
        prev_upd = (pm or {}).get("updated") or {}
        m["updated"] = {
            "kalshi": fetched if k else prev_upd.get("kalshi"),
            "polymarket": fetched if p else prev_upd.get("polymarket"),
        }
        m["stale"] = {"kalshi": k is None, "polymarket": p is None}
        markets.append(m)

    out = {
        "generated_at": fetched,
        "season": "2026-27",
        "sources": sources,
        "books": books or {},
        "book_order": [b for b in ALLOWED_BOOKMAKERS if books and b in books],
        "markets": markets,
        "notes": {
            "sportsbooks": "The Odds API lists Super Bowl winner futures only for the NFL; it offers no NFL award or conference-champion outrights.",
            "probability": "Prediction-market probability is the midpoint of the best bid and best ask when the spread is 10 cents or less, otherwise the last trade price.",
        },
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    tmp = args.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write("\n")
    os.replace(tmp, args.out)
    for m in markets:
        top = m["rows"][0] if m["rows"] else None
        print(f"{m['label']}: {len(m['rows'])} rows; leader {top['name'] if top else '-'} {top['consensus'] if top else ''}%")
    print("Kalshi markets ok:", k_ok, "Polymarket markets ok:", p_ok, "books:", len(books or {}),
          "credits remaining:", (sources.get("sportsbooks") or {}).get("credits_remaining"))
    if k_err or p_err:
        print("Errors:", k_err, p_err, file=sys.stderr)
    if k_ok == 0 and p_ok == 0:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
