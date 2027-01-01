/* Pro Football Uncensored - Player Season Stats (players.html)
   Live regular-season player stats from ESPN's public byathlete endpoint (CORS: *). */
(function () {
  "use strict";

  const API = "https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/statistics/byathlete";
  const PAGE_SIZE = 50;
  const FETCH_LIMIT = 1000;

  const TEAMS = [
    ["ARI", "Arizona Cardinals"], ["ATL", "Atlanta Falcons"], ["BAL", "Baltimore Ravens"], ["BUF", "Buffalo Bills"],
    ["CAR", "Carolina Panthers"], ["CHI", "Chicago Bears"], ["CIN", "Cincinnati Bengals"], ["CLE", "Cleveland Browns"],
    ["DAL", "Dallas Cowboys"], ["DEN", "Denver Broncos"], ["DET", "Detroit Lions"], ["GB", "Green Bay Packers"],
    ["HOU", "Houston Texans"], ["IND", "Indianapolis Colts"], ["JAX", "Jacksonville Jaguars"], ["KC", "Kansas City Chiefs"],
    ["LV", "Las Vegas Raiders"], ["LAC", "Los Angeles Chargers"], ["LAR", "Los Angeles Rams"], ["MIA", "Miami Dolphins"],
    ["MIN", "Minnesota Vikings"], ["NE", "New England Patriots"], ["NO", "New Orleans Saints"], ["NYG", "New York Giants"],
    ["NYJ", "New York Jets"], ["PHI", "Philadelphia Eagles"], ["PIT", "Pittsburgh Steelers"], ["SF", "San Francisco 49ers"],
    ["SEA", "Seattle Seahawks"], ["TB", "Tampa Bay Buccaneers"], ["TEN", "Tennessee Titans"], ["WSH", "Washington Commanders"]
  ];
  const TEAM_NAMES = Object.fromEntries(TEAMS);

  // Column helper: c(key, label, title, source, options)
  // source: [categoryName, statName] or "gp" for games played.
  function c(key, label, title, source, opts) {
    return Object.assign({ key, label, title, source, asc: false }, opts || {});
  }

  const CATEGORIES = {
    passing: {
      label: "Passing",
      sources: [{ category: "offense:passing", sort: "passing.passingYards:desc" }],
      qualified: true,
      defaultSort: "passingYards",
      columns: [
        c("gp", "GP", "Games played", "gp"),
        c("completions", "CMP", "Completions", ["passing", "completions"]),
        c("passingAttempts", "ATT", "Pass attempts", ["passing", "passingAttempts"]),
        c("completionPct", "CMP%", "Completion percentage", ["passing", "completionPct"]),
        c("passingYards", "YDS", "Passing yards", ["passing", "passingYards"]),
        c("passingTouchdowns", "TD", "Passing touchdowns", ["passing", "passingTouchdowns"]),
        c("interceptions", "INT", "Interceptions thrown", ["passing", "interceptions"], { asc: true }),
        c("QBRating", "RTG", "Passer rating", ["passing", "QBRating"]),
        c("yardsPerPassAttempt", "AVG", "Yards per attempt", ["passing", "yardsPerPassAttempt"]),
        c("passingYardsPerGame", "YDS/G", "Passing yards per game", ["passing", "passingYardsPerGame"]),
        c("longPassing", "LNG", "Longest completion", ["passing", "longPassing"]),
        c("sacks", "SCK", "Times sacked", ["passing", "sacks"], { asc: true }),
        c("QBR", "QBR", "Total QBR", ["passing", "QBR"])
      ]
    },
    rushing: {
      label: "Rushing",
      sources: [{ category: "offense:rushing", sort: "rushing.rushingYards:desc" }],
      qualified: true,
      defaultSort: "rushingYards",
      columns: [
        c("gp", "GP", "Games played", "gp"),
        c("rushingAttempts", "CAR", "Rushing attempts", ["rushing", "rushingAttempts"]),
        c("rushingYards", "YDS", "Rushing yards", ["rushing", "rushingYards"]),
        c("yardsPerRushAttempt", "AVG", "Yards per carry", ["rushing", "yardsPerRushAttempt"]),
        c("rushingTouchdowns", "TD", "Rushing touchdowns", ["rushing", "rushingTouchdowns"]),
        c("rushingYardsPerGame", "YDS/G", "Rushing yards per game", ["rushing", "rushingYardsPerGame"]),
        c("longRushing", "LNG", "Longest rush", ["rushing", "longRushing"]),
        c("rushingBigPlays", "20+", "Runs of 20+ yards", ["rushing", "rushingBigPlays"]),
        c("rushingFirstDowns", "FD", "Rushing first downs", ["rushing", "rushingFirstDowns"]),
        c("rushingFumbles", "FUM", "Rushing fumbles", ["rushing", "rushingFumbles"], { asc: true })
      ]
    },
    receiving: {
      label: "Receiving",
      sources: [{ category: "offense:receiving", sort: "receiving.receivingYards:desc" }],
      qualified: true,
      defaultSort: "receivingYards",
      columns: [
        c("gp", "GP", "Games played", "gp"),
        c("receptions", "REC", "Receptions", ["receiving", "receptions"]),
        c("receivingTargets", "TGTS", "Targets", ["receiving", "receivingTargets"]),
        c("receivingYards", "YDS", "Receiving yards", ["receiving", "receivingYards"]),
        c("yardsPerReception", "AVG", "Yards per reception", ["receiving", "yardsPerReception"]),
        c("receivingTouchdowns", "TD", "Receiving touchdowns", ["receiving", "receivingTouchdowns"]),
        c("receivingYardsPerGame", "YDS/G", "Receiving yards per game", ["receiving", "receivingYardsPerGame"]),
        c("longReception", "LNG", "Longest reception", ["receiving", "longReception"]),
        c("receivingBigPlays", "20+", "Receptions of 20+ yards", ["receiving", "receivingBigPlays"]),
        c("receivingYardsAfterCatch", "YAC", "Yards after catch", ["receiving", "receivingYardsAfterCatch"]),
        c("receivingFirstDowns", "FD", "Receiving first downs", ["receiving", "receivingFirstDowns"]),
        c("receivingFumbles", "FUM", "Receiving fumbles", ["receiving", "receivingFumbles"], { asc: true })
      ]
    },
    defense: {
      label: "Defense",
      sources: [
        { category: "defense:defensive", sort: "defensive.totalTackles:desc" },
        { category: "defense:defensiveInterceptions", sort: "defensiveInterceptions.interceptions:desc" }
      ],
      qualified: false,
      defaultSort: "totalTackles",
      columns: [
        c("gp", "GP", "Games played", "gp"),
        c("totalTackles", "TOT", "Total tackles", ["defensive", "totalTackles"]),
        c("soloTackles", "SOLO", "Solo tackles", ["defensive", "soloTackles"]),
        c("assistTackles", "AST", "Assisted tackles", ["defensive", "assistTackles"]),
        c("sacks", "SACK", "Sacks", ["defensive", "sacks"]),
        c("tacklesForLoss", "TFL", "Tackles for loss", ["defensive", "tacklesForLoss"]),
        c("passesDefended", "PD", "Passes defended", ["defensive", "passesDefended"]),
        c("interceptions", "INT", "Interceptions", ["defensiveinterceptions", "interceptions"], { missing: "0" }),
        c("interceptionYards", "INT YDS", "Interception return yards", ["defensiveinterceptions", "interceptionYards"], { missing: "0" }),
        c("interceptionTouchdowns", "INT TD", "Interception return touchdowns", ["defensiveinterceptions", "interceptionTouchdowns"], { missing: "0" }),
        c("fumblesForced", "FF", "Forced fumbles", ["general", "fumblesForced"]),
        c("fumblesRecovered", "FR", "Fumbles recovered", ["general", "fumblesRecovered"])
      ]
    },
    kicking: {
      label: "Kicking",
      sources: [{ category: "specialTeams:kicking", sort: "kicking.fieldGoalsMade:desc" }],
      qualified: true,
      defaultSort: "fieldGoalsMade",
      columns: [
        c("gp", "GP", "Games played", "gp"),
        c("fieldGoalsMade", "FGM", "Field goals made", ["kicking", "fieldGoalsMade"]),
        c("fieldGoalAttempts", "FGA", "Field goal attempts", ["kicking", "fieldGoalAttempts"]),
        c("fieldGoalPct", "FG%", "Field goal percentage", ["kicking", "fieldGoalPct"]),
        c("longFieldGoalMade", "LNG", "Longest field goal", ["kicking", "longFieldGoalMade"]),
        c("fgmUnder40", "1-39", "Field goals made under 40 yards", "fgmUnder40"),
        c("fieldGoalsMade40_49", "40-49", "Field goals made, 40-49 yards", ["kicking", "fieldGoalsMade40_49"]),
        c("fieldGoalsMade50", "50+", "Field goals made, 50+ yards", ["kicking", "fieldGoalsMade50"]),
        c("extraPointsMade", "XPM", "Extra points made", ["kicking", "extraPointsMade"]),
        c("extraPointAttempts", "XPA", "Extra point attempts", ["kicking", "extraPointAttempts"]),
        c("extraPointPct", "XP%", "Extra point percentage", ["kicking", "extraPointPct"])
      ]
    },
    punting: {
      label: "Punting",
      sources: [{ category: "specialTeams:punting", sort: "punting.punts:desc" }],
      qualified: true,
      defaultSort: "punts",
      columns: [
        c("gp", "GP", "Games played", "gp"),
        c("punts", "PUNTS", "Punts", ["punting", "punts"]),
        c("puntYards", "YDS", "Punt yards", ["punting", "puntYards"]),
        c("grossAvgPuntYards", "AVG", "Gross average yards per punt", ["punting", "grossAvgPuntYards"]),
        c("netAvgPuntYards", "NET", "Net average yards per punt", ["punting", "netAvgPuntYards"]),
        c("longPunt", "LNG", "Longest punt", ["punting", "longPunt"]),
        c("puntsInside20", "IN20", "Punts downed inside the 20", ["punting", "puntsInside20"]),
        c("touchbacks", "TB", "Touchbacks", ["punting", "touchbacks"], { asc: true }),
        c("fairCatches", "FC", "Fair catches", ["punting", "fairCatches"]),
        c("puntsBlocked", "BLK", "Punts blocked", ["punting", "puntsBlocked"], { asc: true })
      ]
    },
    returns: {
      label: "Returns",
      sources: [{ category: "specialTeams:returning", sort: "returning.kickReturnYards:desc" }],
      qualified: true,
      defaultSort: "kickReturnYards",
      columns: [
        c("gp", "GP", "Games played", "gp"),
        c("kickReturns", "KR", "Kick returns", ["returning", "kickReturns"]),
        c("kickReturnYards", "KR YDS", "Kick return yards", ["returning", "kickReturnYards"]),
        c("yardsPerKickReturn", "KR AVG", "Yards per kick return", ["returning", "yardsPerKickReturn"]),
        c("longKickReturn", "KR LNG", "Longest kick return", ["returning", "longKickReturn"]),
        c("kickReturnTouchdowns", "KR TD", "Kick return touchdowns", ["returning", "kickReturnTouchdowns"]),
        c("puntReturns", "PR", "Punt returns", ["returning", "puntReturns"]),
        c("puntReturnYards", "PR YDS", "Punt return yards", ["returning", "puntReturnYards"]),
        c("yardsPerPuntReturn", "PR AVG", "Yards per punt return", ["returning", "yardsPerPuntReturn"]),
        c("longPuntReturn", "PR LNG", "Longest punt return", ["returning", "longPuntReturn"]),
        c("puntReturnTouchdowns", "PR TD", "Punt return touchdowns", ["returning", "puntReturnTouchdowns"]),
        c("puntReturnFairCatches", "FC", "Fair catches on punt returns", ["returning", "puntReturnFairCatches"])
      ]
    }
  };

  const els = {
    tabs: document.getElementById("ps-tabs"),
    search: document.getElementById("ps-search"),
    team: document.getElementById("ps-team"),
    position: document.getElementById("ps-position"),
    qualified: document.getElementById("ps-qualified"),
    qualifiedWrap: document.getElementById("ps-qualified-wrap"),
    reset: document.getElementById("ps-reset"),
    summary: document.getElementById("ps-summary"),
    wrap: document.getElementById("ps-table-wrap"),
    more: document.getElementById("ps-more"),
    moreBtn: document.getElementById("ps-more-btn"),
    allBtn: document.getElementById("ps-all-btn"),
    updated: document.getElementById("ps-updated"),
    filters: document.getElementById("ps-filters")
  };
  if (!els.wrap) return;

  const cache = new Map(); // key -> Promise of parsed category data
  const state = {
    cat: "passing",
    team: "",
    pos: "",
    q: "",
    sort: "",
    dir: "desc",
    qualified: false,
    shown: PAGE_SIZE
  };
  let seasonInfo = null;
  let loadedAt = null;
  let renderToken = 0;

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function normalize(text) {
    return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "");
  }

  function toNumber(value) {
    if (value == null) return null;
    const s = String(value).replace(/,/g, "").trim();
    if (s === "" || s === "-") return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function buildUrl(category, sort, qualified, page) {
    const params = new URLSearchParams({
      region: "us", lang: "en", contentorigin: "espn",
      isqualified: qualified ? "true" : "false",
      page: String(page), limit: String(FETCH_LIMIT),
      category, sort
    });
    return API + "?" + params.toString();
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error("ESPN returned " + res.status);
    return res.json();
  }

  async function fetchSource(source, qualified) {
    const first = await fetchJson(buildUrl(source.category, source.sort, qualified, 1));
    const pages = (first.pagination && first.pagination.pages) || 1;
    let athletes = first.athletes || [];
    if (pages > 1) {
      const rest = [];
      for (let p = 2; p <= pages; p++) rest.push(fetchJson(buildUrl(source.category, source.sort, qualified, p)));
      const more = await Promise.all(rest);
      more.forEach((d) => { athletes = athletes.concat(d.athletes || []); });
    }
    return { data: first, athletes };
  }

  function indexStats(athleteEntry) {
    const map = {};
    (athleteEntry.categories || []).forEach((cat) => {
      map[cat.name] = cat.totals || [];
    });
    return map;
  }

  function parseCategory(catKey, results) {
    const def = CATEGORIES[catKey];
    const primary = results[0];
    const names = {};
    ((primary.data && primary.data.categories) || []).forEach((cat) => { names[cat.name] = cat.names || []; });

    // Secondary sources (e.g. interceptions for defense) keyed by athlete id.
    const secondary = results.slice(1).map((r) => {
      const byId = new Map();
      const secNames = {};
      ((r.data && r.data.categories) || []).forEach((cat) => { secNames[cat.name] = cat.names || []; });
      r.athletes.forEach((a) => byId.set(a.athlete.id, indexStats(a)));
      return { byId, names: secNames };
    });

    const rows = primary.athletes.map((entry) => {
      const a = entry.athlete || {};
      const own = indexStats(entry);
      const stats = {};
      def.columns.forEach((col) => {
        let display = null;
        if (col.source === "gp") {
          display = own.general ? own.general[0] : null;
        } else if (col.source === "fgmUnder40") {
          const totals = own.kicking || [];
          const idx = ["fieldGoalsMade1_19", "fieldGoalsMade20_29", "fieldGoalsMade30_39"].map((n) => (names.kicking || []).indexOf(n));
          if (idx.every((i) => i >= 0)) {
            display = String(idx.reduce((sum, i) => sum + (toNumber(totals[i]) || 0), 0));
          }
        } else {
          const [catName, statName] = col.source;
          const i = (names[catName] || []).indexOf(statName);
          if (i >= 0 && own[catName]) display = own[catName][i];
          if ((display == null || display === "-") && secondary.length) {
            for (const sec of secondary) {
              const s = sec.byId.get(a.id);
              const j = (sec.names[catName] || []).indexOf(statName);
              if (s && j >= 0 && s[catName]) { display = s[catName][j]; break; }
            }
          }
          if ((display == null || display === "-") && col.missing != null) display = col.missing;
        }
        if (display == null || display === "") display = "-";
        stats[col.key] = { display: String(display), value: toNumber(display) };
      });
      const team = a.teamShortName || "";
      const link = ((a.links || []).find((l) => (l.rel || []).includes("playercard")) || {}).href ||
        (a.id ? "https://www.espn.com/nfl/player/_/id/" + a.id : "");
      return {
        id: a.id,
        name: a.displayName || ((a.firstName || "") + " " + (a.lastName || "")).trim(),
        search: normalize(a.displayName || ""),
        team,
        teamName: TEAM_NAMES[team] || a.teamName || team,
        pos: (a.position && a.position.abbreviation) || "",
        link,
        stats
      };
    });

    const season = primary.data.requestedSeason || primary.data.currentSeason || null;
    return { rows, season, fetchedAt: new Date() };
  }

  function loadCategory(catKey) {
    if (cache.has(catKey)) return cache.get(catKey);
    const def = CATEGORIES[catKey];
    const promise = Promise.all(def.sources.map((s) => fetchSource(s, false)))
      .then((results) => parseCategory(catKey, results))
      .catch((err) => { cache.delete(catKey); throw err; });
    cache.set(catKey, promise);
    return promise;
  }

  function loadQualified(catKey) {
    const key = catKey + ":qualified";
    if (cache.has(key)) return cache.get(key);
    const def = CATEGORIES[catKey];
    const promise = fetchSource(def.sources[0], true)
      .then((r) => new Set(r.athletes.map((a) => a.athlete.id)))
      .catch((err) => { cache.delete(key); throw err; });
    cache.set(key, promise);
    return promise;
  }

  // ---------- URL state ----------
  function readUrl() {
    const p = new URLSearchParams(location.search);
    const cat = p.get("cat");
    if (cat && CATEGORIES[cat]) state.cat = cat;
    const team = (p.get("team") || "").toUpperCase();
    if (TEAM_NAMES[team]) state.team = team;
    state.pos = (p.get("pos") || "").toUpperCase();
    state.q = p.get("q") || "";
    const def = CATEGORIES[state.cat];
    const sort = p.get("sort");
    state.sort = def.columns.some((col) => col.key === sort) ? sort : def.defaultSort;
    const dir = p.get("dir");
    state.dir = dir === "asc" || dir === "desc" ? dir : defaultDir(def, state.sort);
    state.qualified = def.qualified && p.get("qualified") === "1";
  }

  function writeUrl() {
    const def = CATEGORIES[state.cat];
    const p = new URLSearchParams();
    if (state.cat !== "passing") p.set("cat", state.cat);
    if (state.team) p.set("team", state.team);
    if (state.pos) p.set("pos", state.pos);
    if (state.q) p.set("q", state.q);
    if (state.sort !== def.defaultSort) p.set("sort", state.sort);
    if (state.dir !== defaultDir(def, state.sort)) p.set("dir", state.dir);
    if (state.qualified) p.set("qualified", "1");
    const qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
  }

  function defaultDir(def, key) {
    if (key === "name" || key === "team" || key === "pos") return "asc";
    const col = def.columns.find((x) => x.key === key);
    return col && col.asc ? "asc" : "desc";
  }

  // ---------- Rendering ----------
  function fillTeams() {
    els.team.innerHTML = '<option value="">All teams</option>' +
      TEAMS.map(([abbr, name]) => '<option value="' + abbr + '">' + esc(name) + "</option>").join("");
  }

  function fillPositions(rows) {
    const counts = {};
    rows.forEach((r) => { if (r.pos) counts[r.pos] = (counts[r.pos] || 0) + 1; });
    const positions = Object.keys(counts).sort();
    if (state.pos && !positions.includes(state.pos)) state.pos = "";
    els.position.innerHTML = '<option value="">All positions</option>' +
      positions.map((p) => '<option value="' + esc(p) + '">' + esc(p) + " (" + counts[p] + ")</option>").join("");
    els.position.value = state.pos;
  }

  function syncControls() {
    const def = CATEGORIES[state.cat];
    els.tabs.querySelectorAll("[data-cat]").forEach((btn) => {
      const active = btn.dataset.cat === state.cat;
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.tabIndex = active ? 0 : -1;
    });
    els.team.value = state.team;
    if (els.search.value !== state.q) els.search.value = state.q;
    els.qualifiedWrap.hidden = !def.qualified;
    els.qualified.checked = state.qualified;
  }

  function setUpdated() {
    if (!seasonInfo) return;
    const year = seasonInfo.year || "";
    const type = (seasonInfo.type && seasonInfo.type.name) || "Regular Season";
    const week = seasonInfo.type && seasonInfo.type.week && seasonInfo.type.week.text;
    let text = year + " " + type.toLowerCase() + " stats";
    if (week) text += " through " + week;
    if (loadedAt) {
      text += " \u00b7 Loaded " + loadedAt.toLocaleString("en-US", {
        month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short"
      });
    }
    els.updated.textContent = text;
  }

  function showState(message, isError) {
    els.wrap.setAttribute("aria-busy", isError ? "false" : "true");
    els.wrap.innerHTML = '<p class="ps-state' + (isError ? " ps-state-error" : "") + '">' + message + "</p>";
    els.more.hidden = true;
    if (isError) els.summary.textContent = "";
  }

  function compareValues(a, b, dir) {
    const mul = dir === "asc" ? 1 : -1;
    if (a == null && b == null) return 0;
    if (a == null) return 1; // missing values always last
    if (b == null) return -1;
    return (a - b) * mul;
  }

  function sortRows(rows, def) {
    const key = state.sort;
    const dir = state.dir;
    const mul = dir === "asc" ? 1 : -1;
    const sorted = rows.slice();
    sorted.sort((a, b) => {
      let cmp = 0;
      if (key === "name") cmp = a.name.localeCompare(b.name) * mul;
      else if (key === "team") cmp = a.team.localeCompare(b.team) * mul;
      else if (key === "pos") cmp = a.pos.localeCompare(b.pos) * mul;
      else cmp = compareValues(a.stats[key] ? a.stats[key].value : null, b.stats[key] ? b.stats[key].value : null, dir);
      if (cmp !== 0) return cmp;
      // Tie-breakers: default stat, then name.
      const d = def.defaultSort;
      const tie = compareValues(a.stats[d] ? a.stats[d].value : null, b.stats[d] ? b.stats[d].value : null, "desc");
      return tie !== 0 ? tie : a.name.localeCompare(b.name);
    });
    return sorted;
  }

  function headerCell(key, label, title, cls) {
    const active = state.sort === key;
    const ariaSort = active ? (state.dir === "asc" ? "ascending" : "descending") : "none";
    const indicator = active ? (state.dir === "asc" ? "\u25b2" : "\u25bc") : "\u2195";
    return '<th scope="col" class="' + cls + (active ? " ps-sorted" : "") + '" aria-sort="' + ariaSort + '">' +
      '<button type="button" class="ps-sort" data-sort="' + esc(key) + '" title="' + esc(title) + '">' +
      '<span>' + esc(label) + '</span><span class="ps-sort-ind" aria-hidden="true">' + indicator + "</span></button></th>";
  }

  function renderTable(data, qualifiedIds) {
    const def = CATEGORIES[state.cat];
    const q = normalize(state.q).trim();
    let rows = data.rows;
    if (state.qualified && qualifiedIds) rows = rows.filter((r) => qualifiedIds.has(r.id));
    if (state.team) rows = rows.filter((r) => r.team === state.team);
    if (state.pos) rows = rows.filter((r) => r.pos === state.pos);
    if (q) rows = rows.filter((r) => r.search.includes(q));
    rows = sortRows(rows, def);

    const filters = [];
    if (state.team) filters.push(TEAM_NAMES[state.team]);
    if (state.pos) filters.push(state.pos);
    if (state.q) filters.push('\u201c' + state.q + '\u201d');
    if (state.qualified) filters.push("qualified only");
    const sortCol = def.columns.find((x) => x.key === state.sort);
    const sortLabel = state.sort === "name" ? "Player" : state.sort === "team" ? "Team" : state.sort === "pos" ? "Pos" : (sortCol ? sortCol.title : state.sort);

    if (!rows.length) {
      els.wrap.setAttribute("aria-busy", "false");
      els.wrap.innerHTML = '<p class="ps-state">No ' + esc(def.label.toLowerCase()) + ' stats match these filters. Try clearing the search or choosing another team.</p>';
      els.summary.textContent = "0 players" + (filters.length ? " \u00b7 " + filters.join(" \u00b7 ") : "");
      els.more.hidden = true;
      return;
    }

    const visible = rows.slice(0, state.shown);
    let html = '<table class="ps-table"><caption class="visually-hidden">' + esc(def.label) + ' season stats</caption><thead><tr>' +
      '<th scope="col" class="ps-rank"><span class="ps-rank-label">#</span></th>' +
      headerCell("name", "Player", "Sort by player name", "ps-player") +
      headerCell("team", "Team", "Sort by team", "ps-team") +
      headerCell("pos", "Pos", "Sort by position", "ps-pos") +
      def.columns.map((col) => headerCell(col.key, col.label, col.title, "ps-stat" + (col.key === def.defaultSort ? " ps-key-stat" : ""))).join("") +
      "</tr></thead><tbody>";

    visible.forEach((r, i) => {
      const logo = r.team ? '<img class="ps-logo" src="https://a.espncdn.com/i/teamlogos/nfl/500/' + esc(r.team.toLowerCase()) + '.png" alt="" width="22" height="22" loading="lazy" decoding="async" />' : "";
      const name = r.link
        ? '<a href="' + esc(r.link) + '" target="_blank" rel="noopener noreferrer">' + esc(r.name) + '<span class="visually-hidden"> (ESPN player page, opens in a new tab)</span></a>'
        : esc(r.name);
      html += '<tr><td class="ps-rank">' + (i + 1) + "</td>" +
        '<th scope="row" class="ps-player">' + name + "</th>" +
        '<td class="ps-team"><span class="ps-team-cell">' + logo + "<span>" + esc(r.team || "-") + "</span></span></td>" +
        '<td class="ps-pos">' + esc(r.pos || "-") + "</td>" +
        def.columns.map((col) => {
          const s = r.stats[col.key];
          const active = state.sort === col.key ? " ps-sorted" : "";
          return '<td class="ps-stat' + active + '">' + esc(s ? s.display : "-") + "</td>";
        }).join("") + "</tr>";
    });
    html += "</tbody></table>";
    els.wrap.innerHTML = html;
    els.wrap.setAttribute("aria-busy", "false");

    els.summary.innerHTML = "<strong>" + rows.length + "</strong> player" + (rows.length === 1 ? "" : "s") +
      " \u00b7 " + esc(def.label) + (filters.length ? " \u00b7 " + esc(filters.join(" \u00b7 ")) : "") +
      ' \u00b7 Sorted by ' + esc(sortLabel) + " (" + (state.dir === "asc" ? "low to high" : "high to low") + ")" +
      (visible.length < rows.length ? " \u00b7 Showing " + visible.length : "");

    els.more.hidden = visible.length >= rows.length;
    els.moreBtn.textContent = "Show " + Math.min(PAGE_SIZE, rows.length - visible.length) + " more";
  }

  async function render(options) {
    const opts = options || {};
    const token = ++renderToken;
    const catKey = state.cat;
    const def = CATEGORIES[catKey];
    syncControls();
    if (!cache.has(catKey) || opts.forceLoading) {
      showState("Loading " + esc(def.label.toLowerCase()) + " stats\u2026", false);
    }
    let data;
    try {
      data = await loadCategory(catKey);
    } catch (err) {
      if (token !== renderToken) return;
      showState('Player stats are unavailable right now. <button type="button" class="ps-retry" id="ps-retry">Try again</button>', true);
      const retry = document.getElementById("ps-retry");
      if (retry) retry.addEventListener("click", () => render({ forceLoading: true }));
      return;
    }
    let qualifiedIds = null;
    if (state.qualified && def.qualified) {
      try {
        qualifiedIds = await loadQualified(catKey);
      } catch (err) {
        qualifiedIds = null; // fall back to all players if the qualified list fails
      }
    }
    if (token !== renderToken) return;
    seasonInfo = data.season || seasonInfo;
    loadedAt = data.fetchedAt;
    setUpdated();
    fillPositions(data.rows);
    syncControls();
    renderTable(data, qualifiedIds);
    writeUrl();
  }

  // ---------- Events ----------
  function selectCategory(catKey) {
    if (!CATEGORIES[catKey] || catKey === state.cat) return;
    state.cat = catKey;
    const def = CATEGORIES[catKey];
    state.sort = def.defaultSort;
    state.dir = defaultDir(def, state.sort);
    state.pos = "";
    if (!def.qualified) state.qualified = false;
    state.shown = PAGE_SIZE;
    els.wrap.scrollLeft = 0;
    render();
  }

  els.tabs.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cat]");
    if (btn) selectCategory(btn.dataset.cat);
  });
  els.tabs.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const keys = Object.keys(CATEGORIES);
    const i = keys.indexOf(state.cat);
    const next = keys[(i + (e.key === "ArrowRight" ? 1 : keys.length - 1)) % keys.length];
    selectCategory(next);
    const btn = els.tabs.querySelector('[data-cat="' + next + '"]');
    if (btn) btn.focus();
    e.preventDefault();
  });

  let searchTimer = null;
  els.search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = els.search.value.trim();
      state.shown = PAGE_SIZE;
      render();
    }, 200);
  });
  els.filters.addEventListener("submit", (e) => e.preventDefault());

  els.team.addEventListener("change", () => {
    state.team = els.team.value;
    state.shown = PAGE_SIZE;
    render();
  });
  els.position.addEventListener("change", () => {
    state.pos = els.position.value;
    state.shown = PAGE_SIZE;
    render();
  });
  els.qualified.addEventListener("change", () => {
    state.qualified = els.qualified.checked;
    state.shown = PAGE_SIZE;
    render();
  });
  els.reset.addEventListener("click", () => {
    state.team = "";
    state.pos = "";
    state.q = "";
    state.qualified = false;
    const def = CATEGORIES[state.cat];
    state.sort = def.defaultSort;
    state.dir = defaultDir(def, state.sort);
    state.shown = PAGE_SIZE;
    els.search.value = "";
    render();
  });

  els.wrap.addEventListener("click", (e) => {
    const btn = e.target.closest(".ps-sort");
    if (!btn) return;
    const key = btn.dataset.sort;
    const def = CATEGORIES[state.cat];
    if (state.sort === key) state.dir = state.dir === "asc" ? "desc" : "asc";
    else { state.sort = key; state.dir = defaultDir(def, key); }
    render().then(() => {
      const again = els.wrap.querySelector('.ps-sort[data-sort="' + key + '"]');
      if (again) again.focus({ preventScroll: true });
    });
  });

  els.moreBtn.addEventListener("click", () => {
    state.shown += PAGE_SIZE;
    render();
  });
  els.allBtn.addEventListener("click", () => {
    state.shown = Infinity;
    render();
  });

  window.addEventListener("popstate", () => {
    readUrl();
    render();
  });

  fillTeams();
  readUrl();
  render();
})();
