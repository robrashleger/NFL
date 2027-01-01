#!/usr/bin/env python3
"""Build compact nflverse advanced-stats JSON for Pro Football Uncensored.

Downloads the current season's play-by-play and player summary stats from
nflverse-data GitHub releases and writes:
  data/nflverse/team_epa.json
  data/nflverse/qb_epa.json
  data/nflverse/player_advanced.json
  data/nflverse/meta.json

Regular season only. Numbers come straight from nflverse; nothing is estimated.
Usage: python scripts/build_nflverse.py [--season 2026] [--out data/nflverse] [--cache DIR]
"""
import argparse
import datetime as dt
import io
import json
import os
import sys
import urllib.request

import pandas as pd

BASE = "https://github.com/nflverse/nflverse-data/releases/download"
API_RELEASE = "https://api.github.com/repos/nflverse/nflverse-data/releases/tags/{tag}"

# nflverse abbreviations -> ESPN logo abbreviations
ESPN_ABBR = {"LA": "LAR", "WAS": "WSH"}
TEAM_NAMES = {
    "ARI": "Arizona Cardinals", "ATL": "Atlanta Falcons", "BAL": "Baltimore Ravens",
    "BUF": "Buffalo Bills", "CAR": "Carolina Panthers", "CHI": "Chicago Bears",
    "CIN": "Cincinnati Bengals", "CLE": "Cleveland Browns", "DAL": "Dallas Cowboys",
    "DEN": "Denver Broncos", "DET": "Detroit Lions", "GB": "Green Bay Packers",
    "HOU": "Houston Texans", "IND": "Indianapolis Colts", "JAX": "Jacksonville Jaguars",
    "KC": "Kansas City Chiefs", "LA": "Los Angeles Rams", "LAC": "Los Angeles Chargers",
    "LV": "Las Vegas Raiders", "MIA": "Miami Dolphins", "MIN": "Minnesota Vikings",
    "NE": "New England Patriots", "NO": "New Orleans Saints", "NYG": "New York Giants",
    "NYJ": "New York Jets", "PHI": "Philadelphia Eagles", "PIT": "Pittsburgh Steelers",
    "SEA": "Seattle Seahawks", "SF": "San Francisco 49ers", "TB": "Tampa Bay Buccaneers",
    "TEN": "Tennessee Titans", "WAS": "Washington Commanders",
}

MIN_QB_DROPBACKS = 150
MIN_TARGETS = 40
MIN_CARRIES = 50


def current_season(today=None):
    today = today or dt.date.today()
    # Jan/Feb still belong to the season that started the previous September.
    return today.year - 1 if today.month < 3 else today.year


def fetch(url, cache=None, name=None):
    if cache and name:
        path = os.path.join(cache, name)
        if os.path.exists(path):
            with open(path, "rb") as f:
                return f.read()
    req = urllib.request.Request(url, headers={"User-Agent": "pro-football-uncensored-nflverse"})
    with urllib.request.urlopen(req, timeout=120) as r:
        data = r.read()
    if cache and name:
        os.makedirs(cache, exist_ok=True)
        with open(os.path.join(cache, name), "wb") as f:
            f.write(data)
    return data


def asset_updated(tag, asset_name):
    try:
        req = urllib.request.Request(API_RELEASE.format(tag=tag), headers={"User-Agent": "pro-football-uncensored-nflverse"})
        token = os.environ.get("GITHUB_TOKEN")
        if token:
            req.add_header("Authorization", "Bearer " + token)
        with urllib.request.urlopen(req, timeout=60) as r:
            rel = json.load(r)
        for a in rel.get("assets", []):
            if a["name"] == asset_name:
                return a.get("updated_at")
    except Exception as e:  # metadata only; not fatal
        print("warning: could not read release metadata:", e, file=sys.stderr)
    return None


def r3(x):
    return None if pd.isna(x) else round(float(x), 3)


def r1(x):
    return None if pd.isna(x) else round(float(x), 1)


def pct(x):
    return None if pd.isna(x) else round(float(x) * 100, 1)


def ranks(series, ascending):
    return series.rank(ascending=ascending, method="min").astype(int)


def build(season, cache=None):
    pbp_name = f"play_by_play_{season}.parquet"
    wk_name = f"stats_player_week_{season}.parquet"
    pbp = pd.read_parquet(io.BytesIO(fetch(f"{BASE}/pbp/{pbp_name}", cache, pbp_name)))
    wk = pd.read_parquet(io.BytesIO(fetch(f"{BASE}/stats_player/{wk_name}", cache, wk_name)))

    pbp = pbp[pbp.season_type == "REG"].copy()
    wk = wk[wk.season_type == "REG"].copy()
    if pbp.empty:
        raise SystemExit(f"No regular-season plays for {season}")
    through_week = int(pbp.week.max())
    games = int(pbp.game_id.nunique())

    # Scrimmage plays: passes (incl. sacks), designed runs and scrambles. Excludes kneels, spikes, special teams, no-plays.
    sc = pbp[pbp.play_type.isin(["pass", "run"]) & pbp.epa.notna() & pbp.posteam.notna()].copy()
    sc["is_pass"] = sc["pass"] == 1  # dropbacks: attempts, sacks, scrambles
    sc["is_rush"] = sc["rush"] == 1  # designed runs

    def team_side(col):
        g = sc.groupby(col)
        out = pd.DataFrame({
            "plays": g.size(),
            "epa": g.epa.mean(),
            "success": g.success.mean(),
            "pass_epa": sc[sc.is_pass].groupby(col).epa.mean(),
            "rush_epa": sc[sc.is_rush].groupby(col).epa.mean(),
            "pass_plays": sc[sc.is_pass].groupby(col).size(),
            "rush_plays": sc[sc.is_rush].groupby(col).size(),
        })
        return out

    off = team_side("posteam")
    de = team_side("defteam")
    teams = []
    off_rank = ranks(off.epa, ascending=False)
    def_rank = ranks(de.epa, ascending=True)
    for t in sorted(off.index):
        o, d = off.loc[t], de.loc[t]
        teams.append({
            "team": t,
            "espn": ESPN_ABBR.get(t, t),
            "name": TEAM_NAMES.get(t, t),
            "plays": int(o.plays),
            "off_epa": r3(o.epa), "off_epa_rank": int(off_rank[t]),
            "off_success": pct(o.success),
            "off_pass_epa": r3(o.pass_epa), "off_rush_epa": r3(o.rush_epa),
            "def_plays": int(d.plays),
            "def_epa": r3(d.epa), "def_epa_rank": int(def_rank[t]),
            "def_success": pct(d.success),
            "def_pass_epa": r3(d.pass_epa), "def_rush_epa": r3(d.rush_epa),
        })

    # Player identity from weekly stats (full names, positions, latest team)
    wk_sorted = wk.sort_values(["week"])
    ident = wk_sorted.groupby("player_id").agg(
        name=("player_display_name", "last"),
        pos=("position", "last"),
        team=("team", "last"),
    )

    # Quarterbacks: dropbacks (attempts, sacks, scrambles)
    db = sc[sc.qb_dropback == 1].copy()
    db["qb_id"] = db["id"]
    db = db[db.qb_id.notna()]
    g = db.groupby("qb_id")
    qb = pd.DataFrame({
        "dropbacks": g.size(),
        "epa": g.epa.mean(),
        "success": g.success.mean(),
        "team": g.posteam.last(),
    })
    cpoe_plays = db[db.cpoe.notna()]
    qb["cpoe"] = cpoe_plays.groupby("qb_id").cpoe.mean()
    air = db[db.air_yards.notna() & (db.pass_attempt == 1)]
    qb["adot"] = air.groupby("qb_id").air_yards.mean()
    qb["sacks"] = g.sack.sum()
    qb = qb[qb.dropbacks >= MIN_QB_DROPBACKS].copy()
    qb["rank"] = ranks(qb.epa, ascending=False)
    qbs = []
    for pid, row in qb.sort_values("epa", ascending=False).iterrows():
        info = ident.loc[pid] if pid in ident.index else None
        team = row.team
        qbs.append({
            "id": pid,
            "name": (info["name"] if info is not None else pid),
            "team": team, "espn": ESPN_ABBR.get(team, team),
            "dropbacks": int(row.dropbacks),
            "epa": r3(row.epa), "epa_rank": int(row["rank"]),
            "cpoe": r1(row.cpoe),
            "success": pct(row.success),
            "adot": r1(row.adot),
            "sacks": int(row.sacks) if pd.notna(row.sacks) else 0,
        })

    # Receivers: season totals and shares from weekly player stats
    team_targets = wk.groupby(["game_id", "team"]).targets.sum().rename("team_targets")
    team_air = wk.groupby(["game_id", "team"]).receiving_air_yards.sum().rename("team_air")
    pg = wk[["player_id", "team", "game_id"]].drop_duplicates()
    pg = pg.merge(team_targets.reset_index(), on=["game_id", "team"]).merge(team_air.reset_index(), on=["game_id", "team"])
    den = pg.groupby("player_id")[["team_targets", "team_air"]].sum()
    rec = wk.groupby("player_id").agg(
        targets=("targets", "sum"), rec=("receptions", "sum"), yards=("receiving_yards", "sum"),
        td=("receiving_tds", "sum"), air=("receiving_air_yards", "sum"), yac=("receiving_yards_after_catch", "sum"),
        games=("game_id", "nunique"),
    ).join(den)
    rec = rec[rec.targets >= MIN_TARGETS].copy()
    rec["tshare"] = rec.targets / rec.team_targets
    rec["ashare"] = rec.air / rec.team_air
    rec["wopr"] = 1.5 * rec.tshare + 0.7 * rec.ashare
    rec["adot"] = rec.air / rec.targets
    receivers = []
    for pid, row in rec.sort_values(["wopr", "targets"], ascending=False).iterrows():
        info = ident.loc[pid]
        team = info.team
        receivers.append({
            "id": pid, "name": info["name"], "pos": info.pos,
            "team": team, "espn": ESPN_ABBR.get(team, team),
            "games": int(row.games),
            "targets": int(row.targets), "rec": int(row.rec), "yards": int(row.yards), "td": int(row.td),
            "air_yards": int(row.air), "yac": int(row.yac),
            "adot": r1(row.adot),
            "target_share": pct(row.tshare), "air_yards_share": pct(row.ashare),
            "wopr": r3(row.wopr),
        })

    # Rushers: designed runs and scrambles (matches official carries closely)
    ru = pbp[(pbp.play_type == "run") & (pbp.rush_attempt == 1) & pbp.epa.notna() & pbp.rusher_player_id.notna()]
    g = ru.groupby("rusher_player_id")
    rush = pd.DataFrame({
        "carries": g.size(),
        "epa": g.epa.mean(),
        "success": g.success.mean(),
        "yards": g.rushing_yards.sum(),
        "team": g.posteam.last(),
    })
    rush = rush[rush.carries >= MIN_CARRIES].copy()
    rush["rank"] = ranks(rush.epa, ascending=False)
    rushers = []
    for pid, row in rush.sort_values("epa", ascending=False).iterrows():
        info = ident.loc[pid] if pid in ident.index else None
        team = row.team
        rushers.append({
            "id": pid,
            "name": info["name"] if info is not None else pid,
            "pos": info.pos if info is not None else "",
            "team": team, "espn": ESPN_ABBR.get(team, team),
            "carries": int(row.carries),
            "yards": int(row.yards) if pd.notna(row.yards) else 0,
            "epa": r3(row.epa), "epa_rank": int(row["rank"]),
            "success": pct(row.success),
        })

    meta = {
        "source": "nflverse",
        "source_url": "https://github.com/nflverse/nflverse-data",
        "license": "CC-BY-4.0",
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "season": season,
        "season_type": "REG",
        "through_week": through_week,
        "games": games,
        "pbp_updated_at": asset_updated("pbp", pbp_name),
        "player_stats_updated_at": asset_updated("stats_player", wk_name),
        "thresholds": {"qb_min_dropbacks": MIN_QB_DROPBACKS, "receiver_min_targets": MIN_TARGETS, "rusher_min_carries": MIN_CARRIES},
        "definitions": {
            "plays": "Regular-season scrimmage plays: pass attempts, sacks, scrambles and designed runs. Kneels, spikes, special teams and plays nullified by penalty are excluded.",
            "pass": "Dropbacks (pass attempts, sacks and scrambles).",
            "rush": "Designed runs.",
        },
    }
    return meta, {"teams": teams}, {"qbs": qbs}, {"receivers": receivers, "rushers": rushers}


def dump(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False) + "\n"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--season", type=int, default=None)
    ap.add_argument("--out", default="data/nflverse")
    ap.add_argument("--cache", default=None, help="Optional directory to cache downloaded parquet files")
    args = ap.parse_args()
    season = args.season or current_season()
    meta, teams, qbs, players = build(season, args.cache)
    os.makedirs(args.out, exist_ok=True)
    files = {
        "team_epa.json": teams,
        "qb_epa.json": qbs,
        "player_advanced.json": players,
    }
    changed = False
    for name, obj in files.items():
        path = os.path.join(args.out, name)
        text = dump(obj)
        old = open(path).read() if os.path.exists(path) else None
        if old != text:
            changed = True
            with open(path, "w") as f:
                f.write(text)
    meta_path = os.path.join(args.out, "meta.json")
    old_meta = json.load(open(meta_path)) if os.path.exists(meta_path) else None
    comparable = dict(meta)
    if old_meta and not changed:
        # keep previous generated timestamp when nothing changed
        meta["generated_at"] = old_meta.get("generated_at")
        if {k: v for k, v in old_meta.items() if k != "generated_at"} == comparable:
            print("No changes.")
            return
    meta["generated_at"] = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    with open(meta_path, "w") as f:
        f.write(json.dumps(meta, indent=1, ensure_ascii=False) + "\n")
    print(f"Wrote {args.out}: season {season}, through week {meta['through_week']}, "
          f"{len(teams['teams'])} teams, {len(qbs['qbs'])} QBs, {len(players['receivers'])} receivers, {len(players['rushers'])} rushers")


if __name__ == "__main__":
    main()
