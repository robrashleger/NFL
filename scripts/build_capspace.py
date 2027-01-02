#!/usr/bin/env python3
"""Build data/capspace-2027.json and data/free-agents-2027.json for capspace.html.

Sources
  Over The Cap (primary)
    https://overthecap.com/salary-cap-space            projected cap space, effective cap space, players, spending
    POST https://overthecap.com/wp-admin/admin-ajax.php action=get_free_agents&season=2027   (the free-agency page loads rows this way)
  Spotrac (cross-check)
    https://www.spotrac.com/nfl/cap/_/year/2027         top-51 cap space, adjusted cap
    https://www.spotrac.com/nfl/free-agents/_/year/2027 2027 free agents with type
  data/player-salaries-2026.json (same repo)            2026 cap hit and roster status, joined by OTC player URL

Usage
  python3 scripts/build_capspace.py                 fetch live and rebuild both files
  python3 scripts/build_capspace.py --offline DIR   rebuild from saved pages in DIR (otc_cap.html, otc_fa.html, spotrac_cap.html, spotrac_fa.html)
  python3 scripts/build_capspace.py --keep-spotrac  if Spotrac cannot be fetched, keep the Spotrac figures already in the data files

If Spotrac fails and --keep-spotrac is not given, the script exits without writing, so a partial refresh never
silently drops the cross-check. Standard library only.
"""
import argparse, datetime, html, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAP_OUT = os.path.join(ROOT, "data", "capspace-2027.json")
FA_OUT = os.path.join(ROOT, "data", "free-agents-2027.json")
SAL = os.path.join(ROOT, "data", "player-salaries-2026.json")

OTC_CAP_URL = "https://overthecap.com/salary-cap-space"
OTC_FA_PAGE = "https://overthecap.com/free-agency"
OTC_AJAX = "https://overthecap.com/wp-admin/admin-ajax.php"
SP_CAP_URL = "https://www.spotrac.com/nfl/cap/_/year/2027"
SP_FA_URL = "https://www.spotrac.com/nfl/free-agents/_/year/2027"
CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
# Spotrac answers 403 to a Chrome user agent from scripts but serves Safari.
SAFARI_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

TEAMS = {
    "ARI": "Arizona Cardinals", "ATL": "Atlanta Falcons", "BAL": "Baltimore Ravens", "BUF": "Buffalo Bills",
    "CAR": "Carolina Panthers", "CHI": "Chicago Bears", "CIN": "Cincinnati Bengals", "CLE": "Cleveland Browns",
    "DAL": "Dallas Cowboys", "DEN": "Denver Broncos", "DET": "Detroit Lions", "GB": "Green Bay Packers",
    "HOU": "Houston Texans", "IND": "Indianapolis Colts", "JAX": "Jacksonville Jaguars", "KC": "Kansas City Chiefs",
    "LAC": "Los Angeles Chargers", "LAR": "Los Angeles Rams", "LV": "Las Vegas Raiders", "MIA": "Miami Dolphins",
    "MIN": "Minnesota Vikings", "NE": "New England Patriots", "NO": "New Orleans Saints", "NYG": "New York Giants",
    "NYJ": "New York Jets", "PHI": "Philadelphia Eagles", "PIT": "Pittsburgh Steelers", "SEA": "Seattle Seahawks",
    "SF": "San Francisco 49ers", "TB": "Tampa Bay Buccaneers", "TEN": "Tennessee Titans", "WAS": "Washington Commanders",
}
NICK = {v.split()[-1]: k for k, v in TEAMS.items()}
NICK["49ers"] = "SF"


def fetch(url, ua, data=None, referer=None, tries=3):
    headers = {"User-Agent": ua, "Accept": "text/html,application/xhtml+xml,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9"}
    if referer:
        headers["Referer"] = referer
    body = urllib.parse.urlencode(data).encode() if data else None
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=body, headers=headers)
            with urllib.request.urlopen(req, timeout=45) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # noqa
            last = e
            time.sleep(3 * (i + 1))
    raise RuntimeError("fetch failed %s: %s" % (url, last))


def text(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s)).strip()


def money(s):
    s = text(s).replace("$", "").replace(",", "").strip()
    if not s or s in ("-", "\u2013"):
        return None
    neg = s.startswith("(") and s.endswith(")")
    s = s.strip("()")
    try:
        v = int(round(float(s)))
    except ValueError:
        return None
    return -v if neg else v


def norm_name(n):
    n = unicodedata.normalize("NFKD", n).encode("ascii", "ignore").decode().lower()
    n = re.sub(r"\b(jr|sr|ii|iii|iv|v)\b\.?", "", n)
    return re.sub(r"[^a-z]", "", n)


def parse_otc_cap(s):
    a = s.find('id="season-2027"')
    b = s.find('id="season-2028"')
    if a < 0 or b < 0:
        raise RuntimeError("OTC cap space page: 2027 section not found")
    seg = s[a:b]
    m = re.search(r"Base Salary Cap:\s*\$([\d,]+)", seg)
    base = int(m.group(1).replace(",", "")) if m else None
    out = {}
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", seg, re.S):
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
        if len(tds) < 6:
            continue
        name = text(tds[0])
        ab = NICK.get(name)
        if not ab:
            continue
        out[ab] = dict(capSpace=money(tds[1]), effectiveCapSpace=money(tds[2]), players=money(tds[3]),
                       activeSpending=money(tds[4]), deadMoney=money(tds[5]))
    if len(out) != 32:
        raise RuntimeError("OTC cap space page: expected 32 teams, got %d" % len(out))
    return base, out


def parse_otc_fa(s):
    rows = []
    for m in re.finditer(r'<tr class="sortable"([^>]*)>(.*?)</tr>', s, re.S):
        a = dict(re.findall(r'(data-[a-z-]+)="([^"]*)"', m.group(1)))
        tds = re.findall(r"<td[^>]*>(.*?)</td>", m.group(2), re.S)
        if len(tds) < 9:
            continue
        href = re.search(r'href="([^"]+)"', tds[0])
        url = href.group(1) if href else None
        if url and url.startswith("/"):
            url = "https://overthecap.com" + url
        snaps = text(tds[5]).replace("%", "")
        rows.append(dict(name=text(tds[0]), team=a.get("data-old-team"), pos=text(tds[1]), type=text(tds[4]),
                         snaps=float(snaps) if re.match(r"^[\d.]+$", snaps) else None,
                         age=int(text(tds[6])) if text(tds[6]).isdigit() else None,
                         apy=money(tds[7]), guaranteed=money(tds[8]), url=url))
    if len(rows) < 500:
        raise RuntimeError("OTC free agents: only %d rows" % len(rows))
    return rows


def parse_sp_cap(s):
    m = re.search(r"League Cap</span>\s*<a[^>]*>\$([\d.]+)M</a>", s)
    league = int(round(float(m.group(1)) * 1e6)) if m else None
    out = {}
    for tr in re.findall(r'<tr class="cap-nfl-row">(.*?)</tr>', s, re.S):
        tm = re.search(r'<td class="cap-nfl-team" data-value="(\w+)"', tr)
        if not tm:
            continue
        vals = dict(re.findall(r'data-c="(\w+)" data-value="(-?[\d.]+)"', tr))
        sp = re.search(r'<td class="cap-nfl-space[^"]*" data-c="space" data-value="(-?\d+)"', tr)
        ab = tm.group(1)
        out[ab] = dict(top51CapSpace=int(sp.group(1)) if sp else None,
                       players=int(float(vals["players_active"])) if "players_active" in vals else None,
                       top51Cap=int(float(vals["cap_total2"])) if "cap_total2" in vals else None,
                       adjustedCap=int(float(vals["cap_maximum_adjusted"])) if "cap_maximum_adjusted" in vals else None,
                       deadCap=int(float(vals["cap_dead"])) if "cap_dead" in vals else None)
    if len(out) != 32:
        raise RuntimeError("Spotrac cap page: expected 32 teams, got %d" % len(out))
    return league, out


def parse_sp_fa(s):
    rows = []
    for tr in re.findall(r'<tr data-x="2027/\d+">(.*?)</tr>', s, re.S):
        nm = re.search(r'<span class="lg-name">(?:<span class="fx-name-row">)?<a href="([^"]+)"[^>]*>(.*?)</a>', tr, re.S)
        if not nm:
            continue
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
        pos = text(tds[1]) if len(tds) > 1 else None
        age = text(tds[2]) if len(tds) > 2 else ""
        team = text(re.sub(r"<img[^>]*>", "", tds[3])) if len(tds) > 3 else ""
        typ = text(tds[4]) if len(tds) > 4 else None
        mv = re.search(r'<td class="fx-mv[^"]*" data-sort="([\d.]+)"', tr)
        exp = re.search(r'<td class="fx-exp[^"]*" data-sort="(\d+)"', tr)
        rows.append(dict(name=html.unescape(nm.group(2)).strip(), url=nm.group(1), pos=pos,
                         age=float(age) if re.match(r"^[\d.]+$", age) else None, team=team or None, type=typ,
                         marketValue=int(round(float(mv.group(1)))) if mv and float(mv.group(1)) > 1 else None,
                         expiringApy=int(exp.group(1)) if exp else None))
    if len(rows) < 500:
        raise RuntimeError("Spotrac free agents: only %d rows" % len(rows))
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline")
    ap.add_argument("--keep-spotrac", action="store_true")
    ap.add_argument("--save-raw")
    args = ap.parse_args()

    if args.offline:
        rd = lambda f: open(os.path.join(args.offline, f), encoding="utf-8").read()
        otc_cap_html, otc_fa_html = rd("otc_cap.html"), rd("otc_fa.html")
    else:
        otc_cap_html = fetch(OTC_CAP_URL, CHROME_UA)
        otc_fa_html = fetch(OTC_AJAX, CHROME_UA, data={"action": "get_free_agents", "season": "2027", "team_id": ""}, referer=OTC_FA_PAGE)
    sp_cap_html = sp_fa_html = None
    sp_error = None
    try:
        if args.offline:
            sp_cap_html, sp_fa_html = rd("spotrac_cap.html"), rd("spotrac_fa.html")
        else:
            sp_cap_html = fetch(SP_CAP_URL, SAFARI_UA)
            sp_fa_html = fetch(SP_FA_URL, SAFARI_UA)
    except Exception as e:
        sp_error = str(e)
    if args.save_raw:
        os.makedirs(args.save_raw, exist_ok=True)
        for fn, body in [("otc_cap.html", otc_cap_html), ("otc_fa.html", otc_fa_html), ("spotrac_cap.html", sp_cap_html), ("spotrac_fa.html", sp_fa_html)]:
            if body:
                open(os.path.join(args.save_raw, fn), "w", encoding="utf-8").write(body)

    today = datetime.date.today().isoformat()
    base, otc = parse_otc_cap(otc_cap_html)
    fa_rows = parse_otc_fa(otc_fa_html)

    prev_cap = json.load(open(CAP_OUT)) if os.path.exists(CAP_OUT) else None
    prev_fa = json.load(open(FA_OUT)) if os.path.exists(FA_OUT) else None
    sp_league, sp, sp_fa = None, None, None
    sp_as_of = today
    if sp_cap_html and sp_fa_html:
        try:
            sp_league, sp = parse_sp_cap(sp_cap_html)
            sp_fa = parse_sp_fa(sp_fa_html)
        except Exception as e:
            sp_error = "%s (cap page %d bytes, free agents page %d bytes, title: %s)" % (
                e, len(sp_cap_html or ""), len(sp_fa_html or ""),
                (re.search(r"<title>(.*?)</title>", sp_cap_html or "", re.S) or re.search("(x)", "x")).group(1).strip()[:80])
    if sp is None or sp_fa is None:
        if not (args.keep_spotrac and prev_cap and prev_fa):
            print("Spotrac unavailable: %s" % sp_error, file=sys.stderr)
            sys.exit(2)
        print("Spotrac unavailable (%s); keeping previous Spotrac figures" % sp_error, file=sys.stderr)
        sp_as_of = prev_cap.get("spotracAsOf")
        sp_league = prev_cap["projectedCap"]["spotrac"]
        sp = {t["team"]: t["spotrac"] for t in prev_cap["teams"]}

    sal = json.load(open(SAL))
    sal_by_url = {(p.get("url") or "").rstrip("/"): p for p in sal["players"]}

    # ---------- cap space ----------
    teams = []
    for ab in TEAMS:
        o = otc[ab]
        committed = o["activeSpending"] + o["deadMoney"]
        team_cap = o["capSpace"] + committed
        row = dict(team=ab, name=TEAMS[ab], capSpace=o["capSpace"], effectiveCapSpace=o["effectiveCapSpace"],
                   players=o["players"], committed=committed, activeSpending=o["activeSpending"], deadMoney=o["deadMoney"],
                   teamCap=team_cap, carryoverAndAdjustments=team_cap - base if base else None)
        if sp is not None:
            s = sp[ab]
            row["spotrac"] = dict(top51CapSpace=s["top51CapSpace"], adjustedCap=s["adjustedCap"], players=s["players"],
                                  carryoverAndAdjustments=(s["adjustedCap"] - sp_league) if (s["adjustedCap"] is not None and sp_league) else None)
            row["diff"] = o["capSpace"] - s["top51CapSpace"] if s["top51CapSpace"] is not None else None
        teams.append(row)
    teams.sort(key=lambda t: -t["capSpace"])
    for i, t in enumerate(teams):
        t["rank"] = i + 1

    # ---------- free agents ----------
    sp_index = {}
    if sp_fa is not None:
        for r in sp_fa:
            sp_index.setdefault((norm_name(r["name"]), r["team"]), []).append(r)
        sp_by_name = {}
        for r in sp_fa:
            sp_by_name.setdefault(norm_name(r["name"]), []).append(r)
    prev_sp = {}
    if sp_fa is None and prev_fa:
        for p in prev_fa["players"]:
            prev_sp[(p["name"], p["team"])] = p.get("spotrac")

    players = []
    used = set()
    for r in fa_rows:
        p = sal_by_url.get((r["url"] or "").rstrip("/"))
        item = dict(name=r["name"], team=r["team"], pos=r["pos"], age=r["age"], type=r["type"], apy=r["apy"],
                    guaranteed=r["guaranteed"], snaps=r["snaps"], url=r["url"],
                    capHit2026=p.get("capHit") if p else None, status=p.get("status") if p else None)
        if sp_fa is not None:
            cands = sp_index.get((norm_name(r["name"]), r["team"]))
            if not cands:
                byname = sp_by_name.get(norm_name(r["name"]), [])
                cands = byname if len(byname) == 1 else None
            if not cands:
                # Nicknames and alternate names (Mike/Michael Onwenu, Quan/Jartavius Martin): same team and last name.
                last = norm_name(r["name"].split()[-1]) if r["name"].split() else ""
                alt = [x for x in sp_fa if x["team"] == r["team"] and x["name"].split() and norm_name(x["name"].split()[-1]) == last
                       and id(x) not in used]
                if len(alt) > 1:
                    alt = [x for x in alt if norm_name(x["name"])[:1] == norm_name(r["name"])[:1]]
                cands = alt if len(alt) == 1 else None
            if cands:
                used.add(id(cands[0]))
            if cands:
                c = cands[0]
                st = c["type"]
                item["spotrac"] = dict(type="Club option" if st == "Club" else st, team=c["team"],
                                       marketValue=c["marketValue"], url=c["url"])
            else:
                item["spotrac"] = None
        elif prev_sp:
            item["spotrac"] = prev_sp.get((r["name"], r["team"]))
        players.append(item)

    # Spotrac-only entries (for example club options) so the page can mention them.
    sp_only = []
    if sp_fa is not None:
        otc_keys = {(norm_name(r["name"]), r["team"]) for r in fa_rows}
        otc_names = {norm_name(r["name"]) for r in fa_rows}
        for r in sp_fa:
            if id(r) in used or (norm_name(r["name"]), r["team"]) in otc_keys or norm_name(r["name"]) in otc_names:
                continue
            sp_only.append(dict(name=r["name"], team=r["team"], pos=r["pos"], type="Club option" if r["type"] == "Club" else r["type"],
                                expiringApy=r["expiringApy"], url=r["url"]))
    elif prev_fa:
        sp_only = prev_fa.get("spotracOnly", [])

    counts = {}
    for p in players:
        counts[p["type"]] = counts.get(p["type"], 0) + 1

    cap_doc = dict(
        updated=today, leagueYear=2027,
        projectedCap=dict(otc=base, spotrac=sp_league,
                          note="The NFL has not set the 2027 salary cap. Over The Cap uses a $%sM base projection; Spotrac uses $%sM." % (
                              format(base / 1e6, ",.0f") if base else "?", format(sp_league / 1e6, ",.0f") if sp_league else "?")),
        sources=dict(otc=OTC_CAP_URL, spotrac=SP_CAP_URL,
                     carryoverNote="Over The Cap said on Nov 29, 2026 that its 2027 cap space tables include estimated carryover from 2026."),
        spotracAsOf=sp_as_of if sp is not None else None,
        definitions=dict(
            capSpace="Over The Cap: team salary cap (base cap + carryover +/- adjustments) minus active cap spending minus dead money.",
            effectiveCapSpace="Over The Cap: cap space left after signing at least 51 players and the projected rookie class.",
            committed="Over The Cap: active cap spending plus dead money for 2027.",
            carryoverAndAdjustments="Team salary cap minus the base projection: estimated 2026 carryover plus adjustments.",
            spotracTop51CapSpace="Spotrac: adjusted cap minus the top-51 cap total (offseason rule, only the 51 highest cap hits count)."),
        teams=teams,
    )
    fa_doc = dict(
        updated=today, freeAgencyYear=2027, spotracAsOf=sp_as_of if (sp_fa is not None or prev_sp) else None,
        sources=dict(otc=OTC_FA_PAGE, spotrac=SP_FA_URL, salaries="data/player-salaries-2026.json"),
        types=dict(UFA="Unrestricted free agent: 4+ accrued seasons, free to sign anywhere.",
                   RFA="Restricted free agent: 3 accrued seasons; team can match offers.",
                   ERFA="Exclusive rights free agent: under 3 accrued seasons; team keeps exclusive rights with a qualifying offer.",
                   Void="Contract voids after 2026 (void years), so the player is set to become a free agent unless extended.",
                   SFA="Street free agent."),
        counts=counts, players=players, spotracOnly=sp_only,
    )
    if sp_fa is None and prev_fa:
        fa_doc["spotracOnly"] = prev_fa.get("spotracOnly", [])

    with open(CAP_OUT, "w") as f:
        json.dump(cap_doc, f, indent=1)
        f.write("\n")
    with open(FA_OUT, "w") as f:
        json.dump(fa_doc, f, indent=1)
        f.write("\n")
    print("wrote %s (%d teams) and %s (%d players, %s)" % (CAP_OUT, len(teams), FA_OUT, len(players), counts))


if __name__ == "__main__":
    main()
