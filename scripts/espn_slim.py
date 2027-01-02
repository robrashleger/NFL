"""Reduce ESPN payloads to the fields the site's pages actually render.

All functions keep ESPN's structure, so espn-fetch.js returns the saved copy
without changing the pages. They are idempotent.
"""
import re


def fields(*names, **nested):
    out = {n: True for n in names}
    out.update(nested)
    return out


def pick(value, spec):
    if spec is True or value is None:
        return value
    if isinstance(value, list):
        return [pick(v, spec) for v in value]
    if isinstance(spec, dict) and isinstance(value, dict):
        return {k: pick(value[k], sub) for k, sub in spec.items() if k in value}
    return value


def arr(v):
    return [x for x in v if x is not None] if isinstance(v, list) else []


PROVIDER_NAMES = {
    "draftkings": "DraftKings",
    "espnbet": "ESPN BET",
    "fanduel": "FanDuel",
    "betmgm": "BetMGM",
    "caesars": "Caesars",
    "bet365": "Bet365",
    "fanatics": "Fanatics",
    "betrivers": "BetRivers",
}


def normalize(value):
    """Normalize sportsbook name variants such as 'Draft Kings' / 'DraftKings'."""
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            v = normalize(v)
            if k == "provider" and isinstance(v, dict):
                for label in ("name", "displayName"):
                    name = v.get(label)
                    if isinstance(name, str):
                        key = re.sub(r"[^a-z0-9]", "", name.lower())
                        v[label] = PROVIDER_NAMES.get(key, re.sub(r"\s+", " ", name).strip())
            out[k] = v
        return out
    if isinstance(value, list):
        return [normalize(v) for v in value]
    return value


TEAM = fields("id", "abbreviation", "displayName", "shortDisplayName", "name")
LOGO_TEAM = fields("id", "abbreviation", "displayName", "name", "logo", logos=fields("href", "rel"))
VENUE = fields("id", "fullName", "name", "indoor", "grass", address=fields("city", "state", "country"))
STATUS = fields("clock", "displayClock", "period",
                type=fields("state", "completed", "name", "detail", "shortDetail", "description"))
RECORD = fields("type", "summary", "displayValue")
POINT = fields("line", "odds")

SCOREBOARD = fields(
    season=fields("type", "year"),
    week=fields("number"),
    events=fields(
        "id", "date", "timeValid",
        status=STATUS,
        competitions=fields(
            "id", "date", "startDate", "timeValid", "neutralSite",
            status=STATUS,
            highlights=fields("originalPublishDate"),
            venue=VENUE,
            competitors=fields("id", "homeAway", "winner", "score", team=TEAM),
            odds=fields(
                "details", "overUnder", "spread",
                awayTeamOdds=fields("moneyLine"),
                homeTeamOdds=fields("moneyLine"),
                moneyline=fields(
                    away={"close": fields("odds"), "open": fields("odds")},
                    home={"close": fields("odds"), "open": fields("odds")},
                ),
            ),
        ),
    ),
)

STANDINGS_STATS = {
    "overall", "wins", "losses", "ties", "clincher", "playoffSeed",
    "winPercent", "differential", "pointDifferential", "streak",
}
LEADER_CATEGORIES = {"passingYards", "rushingYards", "receivingYards", "passingTouchdowns", "sacks", "interceptions"}


def side_odds():
    return fields(open=POINT, close=POINT)


SUMMARY = fields(
    header=fields(
        "id", "week", "timeValid",
        season=fields("year", "type"),
        status=STATUS,
        competitions=fields(
            "id", "date", "startDate", "timeValid", "neutralSite",
            status=STATUS,
            venue=VENUE,
            broadcasts=fields("names"),
            competitors=fields(
                "id", "homeAway", "winner", "score",
                team=LOGO_TEAM,
                record=RECORD,
                records=RECORD,
                linescores=fields("displayValue", "value"),
            ),
        ),
    ),
    gameInfo=fields(venue=VENUE, weather=fields("temperature", "precipitation")),
    broadcasts=fields("station", media=fields("shortName", "name")),
    scoringPlays=fields("text", "awayScore", "homeScore",
                        period=fields("number"), clock=fields("displayValue"), team=TEAM, type=fields("text")),
    boxscore=fields(
        teams=fields("homeAway", team=TEAM, statistics=fields("name", "label", "displayName", "displayValue")),
        players=fields(
            "homeAway", team=TEAM,
            statistics=fields(
                "name", "text", "labels", "names", "descriptions", "totals",
                athletes=fields("stats", athlete=fields("displayName", "shortName", "fullName")),
            ),
        ),
    ),
    leaders=fields(
        team=TEAM,
        leaders=fields(
            "displayName", "name",
            leaders=fields("displayValue", "summary", mainStat=fields("value", "label"),
                           athlete=fields("displayName", position=fields("abbreviation"))),
        ),
    ),
    injuries=fields(
        team=TEAM,
        injuries=fields("status", details=fields("type", "detail"), type=fields("description"),
                        athlete=fields("displayName", "fullName", position=fields("abbreviation"))),
    ),
    predictor=fields(homeTeam=fields("id", "gameProjection"), awayTeam=fields("id", "gameProjection")),
    lastFiveGames=fields(
        team=fields("id"),
        events=fields("id", "gameDate", "homeTeamId", "homeTeamScore", "awayTeamScore", "gameResult",
                      opponent=fields("abbreviation")),
    ),
    pickcenter=fields(
        "details", "overUnder", "overOdds", "underOdds",
        provider=fields("id", "name"),
        pointSpread={"away": side_odds(), "home": side_odds()},
        total={"over": side_odds(), "under": side_odds()},
        moneyline={"away": {"open": fields("odds"), "close": fields("odds")},
                   "home": {"open": fields("odds"), "close": fields("odds")}},
        awayTeamOdds=fields("moneyLine"),
        homeTeamOdds=fields("moneyLine"),
    ),
)

SCHEDULE = fields(events=fields(
    "id", "date",
    season=fields("year"),
    seasonType=fields("type", "id"),
    competitions=fields(
        "date", "neutralSite",
        status={"type": fields("completed", "state", "shortDetail", "detail")},
        competitors=fields("id", "homeAway", score={"value": True}, team=fields("id", "abbreviation", "displayName")),
    ),
))

SPREAD = fields("american", "alternateDisplayValue", "displayValue")
CORE_ODDS = fields(items=fields(
    "details", "overUnder",
    provider=fields("id", "name"),
    homeTeamOdds={"close": {"pointSpread": SPREAD}, "current": {"pointSpread": SPREAD}},
    awayTeamOdds={"close": {"pointSpread": SPREAD}, "current": {"pointSpread": SPREAD}},
    close={"total": fields("american", "alternateDisplayValue")},
))

DEFENSE = {
    "general": ["gamesPlayed", "fumblesForced", "fumblesRecovered"],
    "defensive": ["totalTackles", "soloTackles", "assistTackles", "sacks", "tacklesForLoss", "passesDefended"],
    "defensiveinterceptions": ["interceptions", "interceptionYards", "interceptionTouchdowns"],
}
PLAYER_STATS = {
    "offense:passing": {"passing": ["completions", "passingAttempts", "completionPct", "passingYards",
                                   "passingTouchdowns", "interceptions", "QBRating", "yardsPerPassAttempt",
                                   "passingYardsPerGame", "longPassing", "sacks", "QBR"]},
    "offense:rushing": {"rushing": ["rushingAttempts", "rushingYards", "yardsPerRushAttempt", "rushingTouchdowns",
                                   "rushingYardsPerGame", "longRushing", "rushingBigPlays", "rushingFirstDowns",
                                   "rushingFumbles"]},
    "offense:receiving": {"receiving": ["receptions", "receivingTargets", "receivingYards", "yardsPerReception",
                                       "receivingTouchdowns", "receivingYardsPerGame", "longReception",
                                       "receivingBigPlays", "receivingYardsAfterCatch", "receivingFirstDowns",
                                       "receivingFumbles"]},
    "defense:defensive": DEFENSE,
    "defense:defensiveInterceptions": DEFENSE,
    "specialTeams:kicking": {"kicking": ["fieldGoalsMade", "fieldGoalAttempts", "fieldGoalPct", "longFieldGoalMade",
                                        "fieldGoalsMade1_19", "fieldGoalsMade20_29", "fieldGoalsMade30_39",
                                        "fieldGoalsMade40_49", "fieldGoalsMade50", "extraPointsMade",
                                        "extraPointAttempts", "extraPointPct"]},
    "specialTeams:punting": {"punting": ["punts", "puntYards", "grossAvgPuntYards", "netAvgPuntYards", "longPunt",
                                        "puntsInside20", "touchbacks", "fairCatches", "puntsBlocked"]},
    "specialTeams:returning": {"returning": ["kickReturns", "kickReturnYards", "yardsPerKickReturn", "longKickReturn",
                                            "kickReturnTouchdowns", "puntReturns", "puntReturnYards",
                                            "yardsPerPuntReturn", "longPuntReturn", "puntReturnTouchdowns",
                                            "puntReturnFairCatches"]},
}


def slim_players(data, category, qualified):
    pagination = pick(data.get("pagination") or {}, fields("pages"))
    if qualified:
        return {"pagination": pagination,
                "athletes": [{"athlete": pick(e.get("athlete") or {}, fields("id"))} for e in arr(data.get("athletes"))]}
    wanted = dict(PLAYER_STATS[category])
    wanted.setdefault("general", [])
    indexes = {}
    categories = []
    for c in arr(data.get("categories")):
        name = c.get("name")
        if name not in wanted:
            continue
        names = c.get("names") or []
        if name == "general":
            # The players page reads games played from general[0].
            idx = []
            if names:
                idx.append(0)
            idx += [i for i, n in enumerate(names) if i != 0 and n in wanted[name]]
        else:
            idx = [i for i, n in enumerate(names) if n in wanted[name]]
        indexes[name] = idx
        categories.append({"name": name, "names": [names[i] for i in idx]})

    athletes = []
    for e in arr(data.get("athletes")):
        a = e.get("athlete") or {}
        athlete = pick(a, fields("id", "displayName", "teamShortName"))
        if not a.get("displayName"):
            athlete.update(pick(a, fields("firstName", "lastName")))
        if "teamName" in a and a.get("teamName"):
            athlete["teamName"] = a["teamName"]
        if a.get("position"):
            athlete["position"] = pick(a["position"], fields("abbreviation"))
        link = next((l for l in arr(a.get("links")) if "playercard" in (l.get("rel") or [])), None)
        if link and link.get("href"):
            athlete["links"] = [{"rel": ["playercard"], "href": link["href"]}]
        cats = []
        for c in arr(e.get("categories")):
            name = c.get("name")
            if name in indexes:
                totals = c.get("totals") or []
                cats.append({"name": name, "totals": [totals[i] if i < len(totals) else None for i in indexes[name]]})
        athletes.append({"athlete": athlete, "categories": cats})
    out = {"pagination": pagination, "categories": categories, "athletes": athletes}
    season_key = "requestedSeason" if data.get("requestedSeason") else "currentSeason"
    if data.get(season_key):
        out[season_key] = pick(data[season_key], fields("year", type=fields("name", week=fields("text"))))
    return out


def obj(v):
    return v if isinstance(v, dict) else {}


def slim_core_odds(data):
    """Keep only the odds provider that matchup.js selects."""
    data = normalize(data)
    items = [it for it in arr(data.get("items")) if not re.search("live", str(obj(it.get("provider")).get("name") or ""), re.I)]

    def has_line(it):
        home = obj(it.get("homeTeamOdds"))
        return bool(it.get("details")) or obj(home.get("close")).get("pointSpread") is not None or obj(home.get("current")).get("pointSpread") is not None

    name = lambda it: str(obj(it.get("provider")).get("name") or "")
    chosen = (
        next((it for it in items if str(obj(it.get("provider")).get("id")) == "100" and has_line(it)), None)
        or next((it for it in items if re.fullmatch("draftkings", name(it), re.I) and has_line(it)), None)
        or next((it for it in items if not re.search("accuscore", name(it), re.I) and has_line(it)), None)
        or (items[0] if items else None)
    )
    return {"items": [pick(chosen, CORE_ODDS["items"])] if chosen is not None else []}


def slim(data, name, query=None):
    if not isinstance(data, dict):
        return data
    query = query or {}
    if name.startswith("scoreboard"):
        out = pick(data, SCOREBOARD)
        for e in arr(out.get("events")):
            for c in arr(e.get("competitions")):
                if isinstance(c.get("odds"), list):
                    c["odds"] = c["odds"][:1]
    elif name == "standings.json":
        confs = []
        for conf in arr(data.get("children")):
            c = pick(conf, fields("abbreviation", "shortName", "name"))
            if conf.get("standings"):
                c["standings"] = {"entries": [
                    {"team": pick(e.get("team") or {}, TEAM),
                     "stats": [pick(s, fields("name", "displayValue", "value", "description"))
                               for s in arr(obj(conf["standings"]).get("entries") and e.get("stats"))
                               if s.get("name") in STANDINGS_STATS]}
                    for e in arr(obj(conf["standings"]).get("entries"))
                ]}
            confs.append(c)
        out = {"children": confs}
    elif name == "leaders.json":
        cats = []
        for c in arr(obj(data.get("leaders")).get("categories")):
            if c.get("name") in LEADER_CATEGORIES:
                cats.append({"name": c["name"], "leaders": [
                    pick(l, fields("displayValue", "value",
                                   athlete=fields("displayName", "fullName", "shortName", position=fields("abbreviation")),
                                   team=fields("abbreviation")))
                    for l in arr(c.get("leaders"))[:5]
                ]})
        out = {"leaders": {"categories": cats}}
    elif name.startswith("summary-"):
        out = pick(data, SUMMARY)
        if isinstance(out.get("pickcenter"), list):
            out["pickcenter"] = arr(out["pickcenter"])[:1]
        header = obj(out.get("header"))
        for comp in arr(header.get("competitions")):
            for c in arr(comp.get("competitors")):
                team = obj(c.get("team"))
                logos = arr(team.get("logos"))
                if logos:
                    chosen = next((l for l in logos if "default" in arr(l.get("rel")) and "dark" not in arr(l.get("rel"))), logos[0])
                    team["logos"] = [chosen]
        for group in arr(out.get("leaders")):
            for cat in arr(group.get("leaders")):
                if isinstance(cat.get("leaders"), list):
                    cat["leaders"] = arr(cat["leaders"])[:1]
        for group in arr(obj(out.get("boxscore")).get("players")):
            for cat in arr(group.get("statistics")):
                if isinstance(cat.get("labels"), list) and cat["labels"]:
                    cat.pop("names", None)
    elif re.match(r"team-\d+-schedule-", name):
        out = pick(data, SCHEDULE)
    elif name.startswith("core-odds-"):
        out = slim_core_odds(data)
    elif name.startswith("byathlete-"):
        category = (query.get("category") or [""])[0]
        qualified = (query.get("isqualified") or [""])[0] == "true"
        out = slim_players(data, category, qualified)
    else:
        raise ValueError("no trimming rule for " + name)
    return normalize(out)
