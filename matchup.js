// Betting matchup page, using ESPN's public game summary plus team schedules and
// closing lines (ESPN core odds) to build records, recent form, and head-to-head.
(function () {
  const root = document.getElementById("matchup-content");
  if (!root) return;

  const id = new URLSearchParams(window.location.search).get("id") || "";
  const validId = /^\d{1,15}$/.test(id);
  const SUMMARY = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=";
  const SCHEDULE = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/";
  const CORE_ODDS = "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/";
  // Same placeholder affiliate link used by the betting cards in script.js.
  const AFFILIATE_URL = typeof BETTING_AFFILIATE_URL === "string" ? BETTING_AFFILIATE_URL : "https://example.com/affiliate";
  const REFRESH_MS = typeof SCORES_REFRESH_MS === "number" ? SCORES_REFRESH_MS : 60000;
  const H2H_SEASONS_BACK = 3;
  const RECENT_COUNT = 10;

  const e = escapeHtml;
  const arr = (value) => Array.isArray(value) ? value.filter((item) => item != null) : [];
  let inFlight = false;
  let lastFetchAt = 0;
  let current = null;
  let history = null; // schedules + closing lines, loaded once per page view
  let historyPromise = null;
  let timer = null;
  let pendingHash = "";
  let oddsRequested = false;

  function scrollToPendingHash() {
    if (!pendingHash) return;
    const target = Array.from(root.querySelectorAll(".boxscore-section[id]")).find((s) => s.id === pendingHash);
    if (target) {
      target.scrollIntoView({ behavior: "auto", block: "start" });
      pendingHash = "";
    }
  }

  function safeUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" ? url.href : "";
    } catch (err) {
      return "";
    }
  }

  async function getJson(url, timeoutMs = 15000) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { cache: "no-store", signal: controller.signal });
      if (!res.ok) {
        const error = new Error("Request failed: " + res.status);
        error.status = res.status;
        throw error;
      }
      return await res.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  function abbr(c) {
    return c.team?.abbreviation || c.team?.displayName || (c.homeAway === "home" ? "Home" : "Away");
  }

  function teamName(c) {
    return c.team?.displayName || c.team?.name || (c.homeAway === "home" ? "Home team" : "Away team");
  }

  function teamId(c) {
    return String(c.team?.id ?? c.id ?? "");
  }

  function recordOf(c, type) {
    const records = arr(c.record || c.records);
    const rec = records.find((r) => r.type === type || (type === "total" && r.type === "overall"));
    return rec?.summary || rec?.displayValue || "";
  }

  function num(value) {
    if (value == null || value === "") return null;
    const n = Number(String(value).replace(/^[ou]/i, "").replace(/^\+/, ""));
    return Number.isFinite(n) ? n : null;
  }

  function fmtSpread(n) {
    if (n == null) return "—";
    if (n === 0) return "PK";
    return (n > 0 ? "+" : "") + n;
  }

  function fmtOdds(value) {
    if (value == null || value === "") return "";
    const s = String(value).trim();
    if (/^even$/i.test(s)) return "EVEN";
    return /^[+-]/.test(s) ? s : (Number(s) > 0 ? "+" + s : s);
  }

  function fmtDate(value, opts) {
    const ms = Date.parse(value || "");
    if (!Number.isFinite(ms)) return "";
    return new Intl.DateTimeFormat("en-US", opts).format(new Date(ms));
  }

  function table(content, label, key, extraClass = "") {
    return '<div class="boxscore-table-wrap" role="region" aria-label="' + e(label) + '" tabindex="0" data-scroll-key="' + e(key) + '">' +
      '<table class="boxscore-table matchup-table ' + extraClass + '"><caption class="visually-hidden">' + e(label) + '</caption>' + content + '</table></div>';
  }

  function section(key, title, content, note) {
    return '<section class="boxscore-section matchup-section" id="' + key + '"><h2>' + e(title) + '</h2>' +
      (note ? '<p class="matchup-note">' + note + '</p>' : "") + content + '</section>';
  }

  function resultBadge(letter) {
    if (!letter) return "—";
    const cls = letter === "W" ? "is-win" : letter === "L" ? "is-loss" : "is-push";
    return '<span class="matchup-result ' + cls + '">' + e(letter) + '</span>';
  }

  function showMessage(title, message) {
    root.innerHTML = '<section class="boxscore-section boxscore-message"><h1>' + e(title) + '</h1><p>' + e(message) + '</p>' +
      '<div class="boxscore-actions"><a href="betting.html">Back to NFL betting lines</a>' +
      (validId ? '<button type="button" class="boxscore-retry" id="matchup-retry">Try again</button>' : '') +
      '</div></section>';
    const retry = document.getElementById("matchup-retry");
    if (retry) retry.addEventListener("click", () => load(true));
  }

  // ---------- History: schedules and closing lines ----------

  function scheduleGames(data, tid) {
    return arr(data?.events).map((ev) => {
      const comp = ev.competitions?.[0] || {};
      const competitors = arr(comp.competitors);
      const me = competitors.find((c) => String(c.id) === tid || String(c.team?.id) === tid);
      const opp = competitors.find((c) => c !== me);
      if (!me || !opp) return null;
      const type = comp.status?.type || {};
      return {
        id: String(ev.id),
        date: ev.date || comp.date || "",
        ms: Date.parse(ev.date || comp.date || ""),
        season: Number(ev.season?.year),
        seasonType: Number(ev.seasonType?.type ?? ev.seasonType?.id),
        seasonTypeName: ev.seasonType?.name || "",
        week: ev.week?.number,
        completed: Boolean(type.completed) || type.state === "post",
        statusDetail: type.shortDetail || type.detail || "",
        homeAway: me.homeAway,
        neutral: Boolean(comp.neutralSite),
        teamScore: num(me.score?.value ?? me.score),
        oppScore: num(opp.score?.value ?? opp.score),
        oppId: String(opp.id ?? opp.team?.id ?? ""),
        oppAbbr: opp.team?.abbreviation || opp.team?.displayName || "",
      };
    }).filter(Boolean);
  }

  function closingLine(oddsJson, game) {
    const items = arr(oddsJson?.items).filter((it) => !/live/i.test(it.provider?.name || ""));
    if (!items.length) return null;
    const hasLine = (it) => Boolean(it.details) || it.homeTeamOdds?.close?.pointSpread != null || it.homeTeamOdds?.current?.pointSpread != null;
    // Prefer DraftKings (provider 100, or 40 in older seasons), then any sportsbook with a line.
    const item = items.find((it) => String(it.provider?.id) === "100" && hasLine(it)) ||
      items.find((it) => /^draftkings$/i.test(it.provider?.name || "") && hasLine(it)) ||
      items.find((it) => !/accuscore/i.test(it.provider?.name || "") && hasLine(it)) || items[0];
    const sideOf = (side) => side?.close?.pointSpread ?? side?.current?.pointSpread ?? null;
    const side = game.homeAway === "home" ? item.homeTeamOdds : item.awayTeamOdds;
    const ps = sideOf(side);
    let spread = num(ps?.american ?? ps?.alternateDisplayValue ?? ps?.displayValue);
    if (spread == null && item.details) {
      // Use the "TEAM -3.5" summary when no closing spread is listed for this side.
      const m = String(item.details).match(/^(\S+)\s+([+-]?\d+(?:\.\d+)?|EVEN|PK)$/i);
      if (m) {
        const value = /even|pk/i.test(m[2]) ? 0 : Number(m[2]);
        const fav = m[1].toUpperCase();
        if (game.teamAbbr && fav === game.teamAbbr.toUpperCase()) spread = value;
        else if (game.oppAbbr && fav === String(game.oppAbbr).toUpperCase()) spread = -value;
      }
    }
    let total = num(item.close?.total?.american ?? item.close?.total?.alternateDisplayValue);
    if (total == null) total = num(item.overUnder);
    if (spread == null && total == null) return null;
    return { spread, total, provider: item.provider?.name || "" };
  }

  async function mapLimit(list, limit, fn) {
    const results = new Array(list.length);
    let next = 0;
    async function worker() {
      while (next < list.length) {
        const i = next++;
        results[i] = await fn(list[i]);
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
    return results;
  }

  async function loadHistory(data) {
    const comp = data.header.competitions[0];
    const competitors = arr(comp.competitors);
    const season = Number(data.header.season?.year) || new Date().getFullYear();
    const ids = competitors.map(teamId).filter(Boolean);
    const abbrById = {};
    competitors.forEach((c) => { abbrById[teamId(c)] = abbr(c); });
    const jobs = [];
    ids.forEach((tid) => {
      for (let s = season; s >= season - H2H_SEASONS_BACK; s--) {
        jobs.push({ tid, season: s, url: SCHEDULE + encodeURIComponent(tid) + "/schedule?season=" + s });
      }
    });
    const schedules = await mapLimit(jobs, 6, async (job) => {
      try {
        return { ...job, games: scheduleGames(await getJson(job.url), job.tid) };
      } catch (err) {
        return { ...job, games: null };
      }
    });
    const byTeam = {};
    ids.forEach((tid) => { byTeam[tid] = {}; });
    schedules.forEach((s) => { byTeam[s.tid][s.season] = s.games; });

    // Closing lines for every completed game this season (both teams) and earlier meetings.
    const wanted = new Map();
    ids.forEach((tid) => {
      arr(byTeam[tid][season]).forEach((g) => {
        if (g.completed && g.seasonType !== 1 && g.id !== id) wanted.set(g.id, { ...g, teamAbbr: abbrById[tid] });
      });
      for (let s = season - 1; s >= season - H2H_SEASONS_BACK; s--) {
        arr(byTeam[tid][s]).forEach((g) => {
          if (g.completed && g.seasonType !== 1 && ids.includes(g.oppId)) wanted.set(g.id, { ...g, teamAbbr: abbrById[tid] });
        });
      }
    });
    const lines = {};
    await mapLimit([...wanted.values()], 6, async (g) => {
      try {
        lines[g.id] = closingLine(await getJson(CORE_ODDS + g.id + "/competitions/" + g.id + "/odds", 12000), g);
      } catch (err) {
        lines[g.id] = null;
      }
    });
    return { season, byTeam, lines };
  }

  function gradeGame(g, tid) {
    const line = history?.lines?.[g.id] || null;
    const out = { ...g, spread: line?.spread ?? null, total: line?.total ?? null, su: "", ats: "", ou: "" };
    if (g.teamScore == null || g.oppScore == null) return out;
    out.su = g.teamScore > g.oppScore ? "W" : g.teamScore < g.oppScore ? "L" : "T";
    if (out.spread != null) {
      const margin = g.teamScore - g.oppScore + out.spread;
      out.ats = margin > 0 ? "W" : margin < 0 ? "L" : "P";
    }
    if (out.total != null) {
      const points = g.teamScore + g.oppScore;
      out.ou = points > out.total ? "O" : points < out.total ? "U" : "P";
    }
    return out;
  }

  function record(list, key, win, loss) {
    let w = 0, l = 0, p = 0;
    list.forEach((g) => {
      if (g[key] === win) w++;
      else if (g[key] === loss) l++;
      else if (g[key] === "P" || (key === "su" && g[key] === "T")) p++;
    });
    if (!w && !l && !p) return "—";
    return w + "-" + l + "-" + p;
  }

  function straightRecord(list) {
    let w = 0, l = 0, t = 0;
    list.forEach((g) => { if (g.su === "W") w++; else if (g.su === "L") l++; else if (g.su === "T") t++; });
    return w + "-" + l + (t ? "-" + t : "");
  }

  // ---------- Rendering ----------

  function pickOdds(data) {
    const pc = arr(data.pickcenter)[0];
    if (pc) return pc;
    return null;
  }

  function oddsBoard(data, away, home, final) {
    const pc = pickOdds(data);
    if (!pc) return "";
    const provider = pc.provider?.name || "";
    const currentLabel = final ? "Close" : "Current";
    const cell = (line, odds) => {
      if ((line == null || line === "") && (odds == null || odds === "")) return "—";
      return '<strong>' + e(line ?? "—") + '</strong>' + (odds != null && odds !== "" ? ' <span class="matchup-juice">' + e(fmtOdds(odds)) + '</span>' : "");
    };
    const spreadLine = (side, when) => {
      const v = pc.pointSpread?.[side]?.[when]?.line;
      if (v != null) return v;
      return null;
    };
    const rows = [];
    const aSpreadOpen = spreadLine("away", "open"), aSpreadNow = spreadLine("away", "close");
    const hSpreadOpen = spreadLine("home", "open"), hSpreadNow = spreadLine("home", "close");
    const hasSpread = [aSpreadOpen, aSpreadNow, hSpreadOpen, hSpreadNow].some((v) => v != null) || pc.details;
    if (hasSpread) {
      rows.push('<tr><th scope="row">Spread</th>' +
        '<td>' + cell(aSpreadOpen, pc.pointSpread?.away?.open?.odds) + '</td>' +
        '<td class="matchup-current">' + (aSpreadNow != null ? cell(aSpreadNow, pc.pointSpread?.away?.close?.odds) : e(pc.details || "—")) + '</td>' +
        '<td>' + cell(hSpreadOpen, pc.pointSpread?.home?.open?.odds) + '</td>' +
        '<td class="matchup-current">' + (hSpreadNow != null ? cell(hSpreadNow, pc.pointSpread?.home?.close?.odds) : "—") + '</td></tr>');
    }
    const totalOpen = pc.total?.over?.open?.line, totalNow = pc.total?.over?.close?.line;
    if (totalOpen != null || totalNow != null || pc.overUnder != null) {
      const underOpen = pc.total?.under?.open, underNow = pc.total?.under?.close;
      rows.push('<tr><th scope="row">Total</th>' +
        '<td>' + cell(totalOpen ? String(totalOpen).toUpperCase() : null, pc.total?.over?.open?.odds) + '</td>' +
        '<td class="matchup-current">' + cell(totalNow ? String(totalNow).toUpperCase() : (pc.overUnder != null ? "O" + pc.overUnder : null), pc.total?.over?.close?.odds ?? pc.overOdds) + '</td>' +
        '<td>' + cell(underOpen?.line ? String(underOpen.line).toUpperCase() : null, underOpen?.odds) + '</td>' +
        '<td class="matchup-current">' + cell(underNow?.line ? String(underNow.line).toUpperCase() : (pc.overUnder != null ? "U" + pc.overUnder : null), underNow?.odds ?? pc.underOdds) + '</td></tr>');
    }
    const aMlOpen = pc.moneyline?.away?.open?.odds, aMlNow = pc.moneyline?.away?.close?.odds ?? pc.awayTeamOdds?.moneyLine;
    const hMlOpen = pc.moneyline?.home?.open?.odds, hMlNow = pc.moneyline?.home?.close?.odds ?? pc.homeTeamOdds?.moneyLine;
    if ([aMlOpen, aMlNow, hMlOpen, hMlNow].some((v) => v != null)) {
      rows.push('<tr><th scope="row">Moneyline</th>' +
        '<td>' + (aMlOpen != null ? '<strong>' + e(fmtOdds(aMlOpen)) + '</strong>' : "—") + '</td>' +
        '<td class="matchup-current">' + (aMlNow != null ? '<strong>' + e(fmtOdds(aMlNow)) + '</strong>' : "—") + '</td>' +
        '<td>' + (hMlOpen != null ? '<strong>' + e(fmtOdds(hMlOpen)) + '</strong>' : "—") + '</td>' +
        '<td class="matchup-current">' + (hMlNow != null ? '<strong>' + e(fmtOdds(hMlNow)) + '</strong>' : "—") + '</td></tr>');
    }
    if (!rows.length) return "";

    const head = '<thead><tr><th scope="col">Market</th>' +
      '<th scope="col">' + e(abbr(away)) + ' Open</th><th scope="col" class="matchup-current">' + e(abbr(away)) + ' ' + currentLabel + '</th>' +
      '<th scope="col">' + e(abbr(home)) + ' Open</th><th scope="col" class="matchup-current">' + e(abbr(home)) + ' ' + currentLabel + '</th></tr></thead>';

    // Line movement summary.
    const moves = [];
    const ho = num(hSpreadOpen), hn = num(hSpreadNow);
    if (ho != null && hn != null) {
      const fav = (v) => v < 0 ? abbr(home) + " " + v : v > 0 ? abbr(away) + " -" + v : "PK";
      moves.push(ho === hn ? "The spread has held at " + fav(hn) + "." : "The spread opened at " + fav(ho) + " and " + (final ? "closed at " : "is now ") + fav(hn) + ".");
    }
    const to = num(totalOpen), tn = num(totalNow ?? pc.overUnder);
    if (to != null && tn != null) {
      moves.push(to === tn ? "The total has held at " + tn + "." : "The total opened at " + to + " and " + (final ? "closed at " : "is now ") + tn + ".");
    }
    const movement = moves.length ? '<p class="matchup-movement"><strong>Line movement:</strong> ' + e(moves.join(" ")) + '</p>' : "";
    const note = (provider ? "Lines from " + e(provider) + " via ESPN. " : "") +
      (final ? "Open is the opening line; Close is the closing line." : "Open is the opening line; Current is the latest line.") +
      " Smaller numbers beside each line are the odds (juice). On the Total row, the " + e(abbr(away)) + " columns show the Over and the " + e(abbr(home)) + " columns show the Under.";
    return section("matchup-odds", final ? "Closing Odds" : "Odds Board",
      table(head + '<tbody>' + rows.join("") + '</tbody>', "Game odds", "odds", "matchup-odds-table") + movement, note);
  }

  function affiliatePanel(final, live) {
    const heading = final ? "More NFL odds" : live ? "Live odds" : "Compare sportsbook odds";
    const text = final
      ? "This game is final. Check current lines for upcoming NFL games."
      : "See the latest spreads, totals, and moneylines before kickoff.";
    return '<aside class="matchup-affiliate" aria-label="Sportsbook odds">' +
      '<div class="matchup-affiliate-copy"><strong>' + heading + '</strong><span>' + text + '</span></div>' +
      '<a class="betting-cta matchup-cta" href="' + e(AFFILIATE_URL) + '" target="_blank" rel="sponsored nofollow noopener">Get the Odds<span class="visually-hidden"> (opens in a new tab)</span></a>' +
      '<p class="matchup-affiliate-legal"><span class="betting-disclosure">We may earn a commission if you sign up through our links.</span> ' +
      '<span>21+ only. Gambling problem? Call 1-800-GAMBLER.</span> <a class="sb-matchup-link" href="sportsbooks.html">Compare sportsbooks</a></p>' +
      '</aside>';
  }

  function recordsSection(away, home, state) {
    if (!history) return "";
    const season = history.season;
    const teams = [away, home].map((c) => {
      const tid = teamId(c);
      const games = history.byTeam?.[tid]?.[season];
      if (!games) return null;
      const kickoff = state.kickoff;
      const played = games.filter((g) => g.completed && g.seasonType !== 1 && g.id !== id && (!Number.isFinite(kickoff) || !Number.isFinite(g.ms) || g.ms < kickoff))
        .map((g) => gradeGame(g, tid));
      return { c, tid, played };
    });
    if (teams.some((t) => !t)) return "";
    const anyLines = teams.some((t) => t.played.some((g) => g.spread != null || g.total != null));
    const rows = [
      ["Record", (t) => straightRecord(t.played)],
      ["Home", (t) => straightRecord(t.played.filter((g) => g.homeAway === "home"))],
      ["Away", (t) => straightRecord(t.played.filter((g) => g.homeAway === "away"))],
    ];
    if (anyLines) {
      rows.push(["ATS", (t) => record(t.played, "ats", "W", "L")]);
      rows.push(["ATS home", (t) => record(t.played.filter((g) => g.homeAway === "home"), "ats", "W", "L")]);
      rows.push(["ATS away", (t) => record(t.played.filter((g) => g.homeAway === "away"), "ats", "W", "L")]);
      rows.push(["Over/Under", (t) => record(t.played, "ou", "O", "U")]);
      const last5 = (t) => t.played.slice().sort((a, b) => b.ms - a.ms).slice(0, 5);
      rows.push(["ATS last 5", (t) => record(last5(t), "ats", "W", "L")]);
      rows.push(["O/U last 5", (t) => record(last5(t), "ou", "O", "U")]);
    }
    const body = rows.map(([label, fn]) => '<tr><th scope="row">' + e(label) + '</th>' +
      teams.map((t) => '<td>' + e(fn(t)) + '</td>').join("") + '</tr>').join("");
    const head = '<thead><tr><th scope="col">Split</th>' + teams.map((t) => '<th scope="col">' + e(abbr(t.c)) + '</th>').join("") + '</tr></thead>';
    const note = anyLines
      ? "Season results before this game. Against-the-spread (ATS) and over/under (O/U) records are calculated from ESPN closing lines and final scores, shown as wins-losses-pushes."
      : "Season results before this game.";
    return section("matchup-records", "Team Records &amp; Betting Trends".replace("&amp;", "&"), table(head + '<tbody>' + body + '</tbody>', "Team records and betting trends", "records", "boxscore-comparison matchup-records"), note);
  }

  function predictorSection(data, away, home, final) {
    const p = data.predictor;
    if (!p || final) return "";
    const byId = (tid) => [p.homeTeam, p.awayTeam].find((t) => t && String(t.id) === tid);
    const a = num(byId(teamId(away))?.gameProjection);
    const h = num(byId(teamId(home))?.gameProjection);
    if (a == null || h == null) return "";
    const html = '<div class="matchup-predictor">' +
      '<div class="matchup-predictor-labels"><span><strong>' + e(abbr(away)) + '</strong> ' + e(a.toFixed(1)) + '%</span><span>' + e(h.toFixed(1)) + '% <strong>' + e(abbr(home)) + '</strong></span></div>' +
      '<div class="matchup-predictor-bar" role="img" aria-label="' + e(teamName(away) + " " + a.toFixed(1) + "%, " + teamName(home) + " " + h.toFixed(1) + "%") + '">' +
      '<span class="matchup-predictor-away" style="width:' + Math.max(0, Math.min(100, a)) + '%"></span><span class="matchup-predictor-home" style="width:' + Math.max(0, Math.min(100, h)) + '%"></span></div></div>';
    return section("matchup-predictor", "ESPN Matchup Predictor", html, "ESPN's win probability for each team, based on its matchup predictor model.");
  }

  function gameRow(g, opts = {}) {
    const date = fmtDate(g.date, { month: "short", day: "numeric", year: opts.year ? "numeric" : undefined, timeZone: "America/New_York" });
    const where = g.neutral ? "vs" : g.homeAway === "home" ? "vs" : "@";
    const ot = /OT/i.test(g.statusDetail) ? " (OT)" : "";
    const score = g.teamScore != null && g.oppScore != null ? g.teamScore + "-" + g.oppScore + ot : "—";
    const atsText = g.ats ? resultBadge(g.ats) + ' <span class="matchup-line">' + e(fmtSpread(g.spread)) + '</span>' : "—";
    const ouText = g.ou ? resultBadge(g.ou) + ' <span class="matchup-line">' + e(g.total ?? "") + '</span>' : "—";
    return '<tr><td>' + e(date) + '</td>' +
      (opts.season ? '<td>' + e(g.season || "") + '</td>' : "") +
      (opts.homeTeam ? '<td>' + e(opts.homeTeam(g)) + '</td>' : '<td>' + e(where + " " + g.oppAbbr) + '</td>') +
      '<td>' + (opts.resultPrefix !== false ? resultBadge(g.su) + " " : "") + e(score) + '</td>' +
      '<td class="matchup-ats">' + atsText + '</td><td class="matchup-ou">' + ouText + '</td></tr>';
  }

  function recentSection(away, home, state) {
    const teams = [away, home];
    let panels = "";
    let any = false;
    teams.forEach((c) => {
      const tid = teamId(c);
      let games = history?.byTeam?.[tid]?.[history.season];
      let graded;
      if (games) {
        graded = games.filter((g) => g.completed && g.seasonType !== 1 && g.id !== id && (!Number.isFinite(state.kickoff) || !Number.isFinite(g.ms) || g.ms < state.kickoff))
          .sort((a, b) => b.ms - a.ms).slice(0, RECENT_COUNT).map((g) => gradeGame(g, tid));
      } else {
        const l5 = arr(data_lastFive(c));
        graded = l5;
      }
      if (!graded.length) return;
      any = true;
      const summary = '<p class="matchup-form-summary"><span>Last ' + graded.length + ':</span> <strong>' + e(straightRecord(graded)) + '</strong>' +
        (graded.some((g) => g.ats) ? ' <span>ATS</span> <strong>' + e(record(graded, "ats", "W", "L")) + '</strong>' : "") +
        (graded.some((g) => g.ou) ? ' <span>O/U</span> <strong>' + e(record(graded, "ou", "O", "U")) + '</strong>' : "") + '</p>';
      const head = '<thead><tr><th scope="col">Date</th><th scope="col">Opponent</th><th scope="col">Result</th><th scope="col">ATS</th><th scope="col">O/U</th></tr></thead>';
      panels += '<div class="boxscore-team-panel matchup-panel"><h3 class="boxscore-panel-title">' + e(teamName(c)) + '</h3><div class="boxscore-panel-body">' +
        summary + table(head + '<tbody>' + graded.map((g) => gameRow(g)).join("") + '</tbody>', teamName(c) + " recent games", "recent-" + tid, "matchup-games") +
        '</div></div>';
    });
    if (!any) return "";
    return section("matchup-recent", "Recent Form", '<div class="boxscore-columns matchup-columns">' + panels + '</div>',
      "Most recent games before this matchup, newest first. ATS shows whether the team covered the closing spread; O/U shows whether the game went over or under the closing total.");
  }

  // Fallback when a team schedule cannot be loaded: ESPN's lastFiveGames from the summary.
  let summaryData = null;
  function data_lastFive(c) {
    const entry = arr(summaryData?.lastFiveGames).find((t) => String(t.team?.id) === teamId(c));
    return arr(entry?.events).map((ev) => {
      const isHome = String(ev.homeTeamId) === teamId(c);
      const teamScore = num(isHome ? ev.homeTeamScore : ev.awayTeamScore);
      const oppScore = num(isHome ? ev.awayTeamScore : ev.homeTeamScore);
      return {
        id: String(ev.id), date: ev.gameDate, ms: Date.parse(ev.gameDate || ""), homeAway: isHome ? "home" : "away",
        oppAbbr: ev.opponent?.abbreviation || "", teamScore, oppScore, statusDetail: "",
        su: ev.gameResult || (teamScore > oppScore ? "W" : teamScore < oppScore ? "L" : "T"), spread: null, total: null, ats: "", ou: "",
      };
    }).sort((a, b) => b.ms - a.ms);
  }

  function h2hSection(away, home, state) {
    if (!history) return "";
    const aId = teamId(away), hId = teamId(home);
    const meetings = [];
    const seen = new Set();
    for (let s = history.season; s >= history.season - H2H_SEASONS_BACK; s--) {
      arr(history.byTeam?.[aId]?.[s]).forEach((g) => {
        if (g.oppId !== hId || !g.completed || g.id === id || seen.has(g.id)) return;
        if (Number.isFinite(state.kickoff) && Number.isFinite(g.ms) && g.ms >= state.kickoff) return;
        seen.add(g.id);
        meetings.push({ ...gradeGame(g, aId), season: g.season || s, teamAbbr: abbr(away) });
      });
    }
    meetings.sort((a, b) => b.ms - a.ms);
    const list = meetings.slice(0, 10);
    if (!list.length) return "";
    let aWins = 0, hWins = 0, ties = 0, aCovers = 0, hCovers = 0, atsPush = 0, overs = 0, unders = 0, ouPush = 0;
    list.forEach((g) => {
      if (g.su === "W") aWins++; else if (g.su === "L") hWins++; else if (g.su === "T") ties++;
      if (g.ats === "W") aCovers++; else if (g.ats === "L") hCovers++; else if (g.ats === "P") atsPush++;
      if (g.ou === "O") overs++; else if (g.ou === "U") unders++; else if (g.ou === "P") ouPush++;
    });
    const summary = '<ul class="matchup-h2h-summary">' +
      '<li><span>Wins (' + e(abbr(away)) + '-' + e(abbr(home)) + ')</span><strong>' + aWins + '-' + hWins + (ties ? '-' + ties : '') + '</strong></li>' +
      (aCovers + hCovers + atsPush ? '<li><span>ATS (' + e(abbr(away)) + '-' + e(abbr(home)) + ')</span><strong>' + aCovers + '-' + hCovers + '-' + atsPush + '</strong></li>' : "") +
      (overs + unders + ouPush ? '<li><span>Over/Under</span><strong>' + overs + '-' + unders + '-' + ouPush + '</strong></li>' : "") +
      '</ul>';
    const head = '<thead><tr><th scope="col">Date</th><th scope="col">Home</th><th scope="col">Result</th><th scope="col">ATS</th><th scope="col">O/U</th></tr></thead>';
    const rows = list.map((g) => {
      const homeTeam = g.neutral ? "Neutral" : g.homeAway === "home" ? abbr(away) : abbr(home);
      const ot = /OT/i.test(g.statusDetail) ? " (OT)" : "";
      const aScore = g.teamScore, bScore = g.oppScore;
      const winner = g.su === "W" ? abbr(away) : g.su === "L" ? abbr(home) : "Tie";
      let atsText = "—";
      if (g.ats) {
        if (g.ats === "P") atsText = resultBadge("P");
        else {
          const coverTeam = g.ats === "W" ? abbr(away) : abbr(home);
          const coverSpread = g.ats === "W" ? g.spread : -g.spread;
          atsText = '<strong>' + e(coverTeam) + '</strong> <span class="matchup-line">' + e(fmtSpread(coverSpread)) + '</span>';
        }
      }
      const ouText = g.ou ? resultBadge(g.ou) + ' <span class="matchup-line">' + e(g.total ?? "") + '</span>' : "—";
      return '<tr><td>' + e(fmtDate(g.date, { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" })) + '</td>' +
        '<td>' + e(homeTeam) + '</td>' +
        "<td>" + e(abbr(away)) + " " + (g.su === "W" ? "<strong>" + e(aScore) + "</strong>" : e(aScore)) + ", " + e(abbr(home)) + " " + (g.su === "L" ? "<strong>" + e(bScore) + "</strong>" : e(bScore)) + e(ot) + "</td>" +
        '<td class="matchup-ats">' + atsText + '</td><td class="matchup-ou">' + ouText + '</td></tr>';
    }).join("");
    return section("matchup-h2h", "Head-to-Head", summary + table(head + '<tbody>' + rows + '</tbody>', "Head-to-head meetings", "h2h", "matchup-games"),
      "Previous meetings from the last " + (H2H_SEASONS_BACK + 1) + " seasons, newest first, with the winner's score in bold. ATS names the team that covered the closing spread.");
  }

  function injuriesSection(data, away, home) {
    const groups = arr(data.injuries);
    if (!groups.length) return "";
    let panels = "";
    let any = false;
    [away, home].forEach((c) => {
      const group = groups.find((g) => String(g.team?.id) === teamId(c) || g.team?.abbreviation === abbr(c));
      const list = arr(group?.injuries);
      let body;
      if (list.length) {
        any = true;
        const head = '<thead><tr><th scope="col">Player</th><th scope="col">Pos</th><th scope="col">Status</th><th scope="col">Injury</th></tr></thead>';
        const rows = list.map((inj) => {
          const a = inj.athlete || {};
          const injType = inj.details?.type && inj.details.type !== "Not Specified" ? inj.details.type : "";
          const injDetail = inj.details?.detail && inj.details.detail !== "Not Specified" ? inj.details.detail : "";
          const detail = [injType, injDetail && injDetail.toLowerCase() !== injType.toLowerCase() ? injDetail : ""].filter(Boolean).join(", ");
          const status = inj.status || inj.type?.description || "";
          const cls = /out|injured reserve/i.test(status) ? "is-out" : /doubtful/i.test(status) ? "is-doubtful" : /questionable/i.test(status) ? "is-questionable" : "";
          return '<tr><th scope="row">' + e(a.displayName || a.fullName || "Player") + '</th><td>' + e(a.position?.abbreviation || "") + '</td>' +
            '<td><span class="matchup-injury ' + cls + '">' + e(status) + '</span></td><td>' + e(detail || "—") + '</td></tr>';
        }).join("");
        body = table(head + '<tbody>' + rows + '</tbody>', teamName(c) + " injuries", "injuries-" + teamId(c), "matchup-injuries");
      } else {
        body = '<p class="boxscore-empty">No injuries listed.</p>';
      }
      panels += '<div class="boxscore-team-panel matchup-panel"><h3 class="boxscore-panel-title">' + e(teamName(c)) + '</h3><div class="boxscore-panel-body">' + body + '</div></div>';
    });
    if (!any) return "";
    return section("matchup-injuries", "Injury Report", '<div class="boxscore-columns matchup-columns">' + panels + '</div>', "Injuries listed by ESPN for this game.");
  }

  function statsSection(data, away, home, pre) {
    const box = data.boxscore || {};
    const teams = [away, home];
    const statsFor = (c) => arr(arr(box.teams).find((t) => String(t.team?.id) === teamId(c) || t.homeAway === c.homeAway)?.statistics);
    const maps = teams.map((c) => {
      const map = new Map();
      statsFor(c).forEach((s) => { if (s.name && !map.has(s.name)) map.set(s.name, s); });
      return map;
    });
    let html = "";
    if (maps.every((m) => m.size)) {
      const keys = [];
      maps[0].forEach((s, key) => { if (maps[1].has(key)) keys.push(key); });
      const preferred = ["totalPointsPerGame", "yardsPerGame", "passingYardsPerGame", "rushingYardsPerGame", "totalPointsPerGameAllowed", "yardsPerGameAllowed", "passingYardsPerGameAllowed", "rushingYardsPerGameAllowed",
        "totalYards", "netPassingYards", "rushingYards", "turnovers", "firstDowns", "totalPenaltiesYards", "possessionTime"];
      keys.sort((a, b) => {
        const ia = preferred.indexOf(a), ib = preferred.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });
      const rows = keys.slice(0, 15).map((key) => {
        const label = maps[0].get(key).label || maps[1].get(key).label || key;
        return '<tr><td>' + e(maps[0].get(key).displayValue ?? "—") + '</td><th scope="row">' + e(label) + '</th><td>' + e(maps[1].get(key).displayValue ?? "—") + '</td></tr>';
      }).join("");
      if (rows) {
        html += '<h3 class="matchup-subhead">' + (pre ? "Season Averages" : "Game Stats") + '</h3>' +
          table('<thead><tr><th scope="col">' + e(abbr(away)) + '</th><th scope="col">Stat</th><th scope="col">' + e(abbr(home)) + '</th></tr></thead><tbody>' + rows + '</tbody>', "Team stat comparison", "team-stats", "boxscore-comparison");
      }
    }
    const leaders = arr(data.leaders);
    let panels = "";
    teams.forEach((c) => {
      const group = leaders.find((g) => String(g.team?.id) === teamId(c) || g.team?.abbreviation === abbr(c));
      const cats = arr(group?.leaders).filter((cat) => arr(cat.leaders).length);
      if (!cats.length) return;
      const items = cats.map((cat) => {
        const top = cat.leaders[0];
        const value = [top.mainStat?.value, top.mainStat?.label].filter(Boolean).join(" ") || top.displayValue || "";
        return '<li><span class="boxscore-leader-category">' + e(cat.displayName || cat.name || "") + '</span>' +
          '<strong>' + e(top.athlete?.displayName || "") + (top.athlete?.position?.abbreviation ? ' <span class="matchup-pos">' + e(top.athlete.position.abbreviation) + '</span>' : "") + '</strong>' +
          '<span class="boxscore-leader-value">' + e(value) + (top.summary ? '<small>' + e(top.summary) + '</small>' : "") + '</span></li>';
      }).join("");
      panels += '<div class="boxscore-team-panel matchup-panel"><h3 class="boxscore-panel-title">' + e(teamName(c)) + '</h3><div class="boxscore-panel-body"><ul class="boxscore-leaders matchup-leaders">' + items + '</ul></div></div>';
    });
    if (panels) html += '<h3 class="matchup-subhead">' + (pre ? "Season Leaders" : "Game Leaders") + '</h3><div class="boxscore-columns matchup-columns">' + panels + '</div>';
    if (!html) return "";
    return section("matchup-stats", "Team Stats & Leaders", html);
  }

  function render(data) {
    summaryData = data;
    const header = data.header;
    const comp = header.competitions[0];
    const competitors = arr(comp.competitors);
    const away = competitors.find((c) => c.homeAway === "away") || competitors[0] || {};
    const home = competitors.find((c) => c.homeAway === "home") || competitors.find((c) => c !== away) || {};
    const status = comp.status || header.status || {};
    const type = status.type || {};
    const stateName = type.state || (type.completed ? "post" : "");
    const live = stateName === "in";
    const pre = stateName === "pre";
    const final = stateName === "post" || Boolean(type.completed);
    const kickoff = Date.parse(comp.date || comp.startDate || "");
    const state = { kickoff, pre, live, final };

    const dateText = Number.isFinite(kickoff) ? fmtDate(comp.date, { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }) : "";
    const ct = Number.isFinite(kickoff) ? fmtDate(comp.date, { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" }) + " CT" : "";
    const et = Number.isFinite(kickoff) ? fmtDate(comp.date, { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET" : "";
    const tbd = comp.timeValid === false || header.timeValid === false;
    const kickoffText = tbd ? "Time TBD" : [ct, et].filter(Boolean).join(" / ");

    const venue = data.gameInfo?.venue || {};
    const address = [venue.address?.city, venue.address?.state || venue.address?.country].filter(Boolean).join(", ");
    const location = [venue.fullName, address].filter(Boolean).join(", ");
    const broadcast = arr(data.broadcasts).map((b) => b.media?.shortName || b.media?.name || b.station).filter(Boolean);
    const tv = [...new Set(broadcast)].join(", ") || arr(comp.broadcasts).map((b) => arr(b.names).join("/")).filter(Boolean).join(", ");
    const weather = data.gameInfo?.weather;
    const weatherText = weather && weather.temperature != null ? weather.temperature + "°F" + (weather.precipitation ? ", " + weather.precipitation + "% precipitation" : "") : "";

    const seasonType = Number(header.season?.type);
    const weekName = seasonType === 1 ? "Preseason Week" : seasonType === 3 ? "Postseason Week" : "Week";
    const context = [header.season?.year ? header.season.year + " NFL" : "NFL", header.week ? weekName + " " + header.week : ""].filter(Boolean).join(" • ");

    document.title = abbr(away) + " at " + abbr(home) + " Betting Matchup | PFH";

    function matchupTeam(c, side) {
      const logos = arr(c.team?.logos);
      const chosen = logos.find((l) => arr(l.rel).includes("default") && !arr(l.rel).includes("dark")) || logos[0];
      const logo = safeUrl(c.team?.logo || chosen?.href || "");
      const rec = recordOf(c, "total");
      const split = side === "home" ? recordOf(c, "home") : recordOf(c, "road") || recordOf(c, "away");
      const winner = final && c.winner === true;
      return '<div class="boxscore-team boxscore-team-' + side + (winner ? ' is-winner' : '') + '">' +
        '<div class="boxscore-logo">' + (logo ? '<img src="' + e(logo) + '" alt="" width="80" height="80" />' : '<span aria-hidden="true">' + e(abbr(c)) + '</span>') + '</div>' +
        '<div class="boxscore-team-info"><span class="boxscore-side">' + (side === "away" ? "Away" : "Home") + '</span>' +
        '<h2>' + e(teamName(c)) + '</h2>' +
        '<span class="boxscore-record">' + (rec ? e(rec) : "Record unavailable") + (split ? ' <span class="matchup-split">(' + e(split) + ' ' + (side === "home" ? "home" : "away") + ')</span>' : "") + '</span></div>' +
        '<div class="boxscore-points">' + (pre ? "" : e(c.score ?? "—")) + '</div></div>';
    }

    let statusLabel = "";
    let statusText = "";
    if (pre) {
      statusLabel = '<span class="boxscore-pre">Upcoming</span>';
      statusText = kickoffText;
    } else if (live) {
      statusLabel = '<span class="boxscore-live">Live</span>';
      statusText = type.shortDetail || type.detail || "In progress";
    } else {
      statusText = type.shortDetail || type.detail || "Final";
    }

    const facts = [
      dateText && !pre ? ["Date", dateText] : null,
      kickoffText && !pre ? ["Kickoff", kickoffText] : null,
      location ? ["Venue", location + (venue.grass === false ? " (artificial turf)" : venue.grass === true ? " (grass)" : "")] : null,
      tv ? ["TV", tv] : null,
      weatherText && !final ? ["ESPN weather", weatherText] : null,
      weatherText && final ? ["Recorded weather", weather.temperature + "°F"] : null,
    ].filter(Boolean);

    const boxLink = '<a class="matchup-box-link" href="boxscore.html?id=' + encodeURIComponent(id) + '">' + (final ? "View box score" : "View game box score") + ' &rarr;</a>';

    let html = '<section class="boxscore-hero matchup-hero" aria-labelledby="matchup-title">' +
      '<div class="boxscore-hero-top"><h1 id="matchup-title">' + e(teamName(away)) + ' at ' + e(teamName(home)) + ': Betting Matchup</h1><span>' + e(context) + '</span></div>' +
      '<div class="boxscore-matchup">' + matchupTeam(away, "away") +
      '<div class="boxscore-status-wrap"><div class="boxscore-status">' + statusLabel +
      (pre && dateText ? '<span class="matchup-date">' + e(dateText) + '</span>' : "") +
      '<strong>' + e(statusText) + '</strong>' +
      '</div></div>' +
      matchupTeam(home, "home") + '</div>' +
      '<div class="boxscore-hero-bottom matchup-facts">' +
      facts.map(([k, v]) => '<span><small>' + e(k) + '</small>' + e(v) + '</span>').join("") +
      '</div></section>' +
      '<p class="boxscore-notice" id="matchup-notice" role="status" hidden></p>';

    html += affiliatePanel(final, live);
    if (!pre) {
      html += '<p class="matchup-boxscore-cta">' + boxLink + '</p>';
    }

    html += oddsBoard(data, away, home, final);
    if (window.PFHOdds) {
      html += window.PFHOdds.matchupSection(id, {
        away: { abbr: abbr(away), name: teamName(away) },
        home: { abbr: abbr(home), name: teamName(home) },
        date: comp.date || comp.startDate || "",
      }, final);
    }
    if (window.PFHWeather) html += window.PFHWeather.matchupSection(data);
    html += recordsSection(away, home, state);
    html += predictorSection(data, away, home, final);
    html += recentSection(away, home, state);
    html += h2hSection(away, home, state);
    html += injuriesSection(data, away, home);
    html += statsSection(data, away, home, pre);

    html += '<p class="matchup-source">Odds, records, injuries, and stats are provided by ESPN, and sportsbook comparisons by The Odds API, and may change. Lines are for information only.</p>';
    html += '<div class="boxscore-end"><a class="back-home" href="betting.html">&larr; Back to NFL betting lines</a>' +
      '<a class="boxscore-espn" href="https://www.espn.com/nfl/game/_/gameId/' + encodeURIComponent(id) + '" target="_blank" rel="noopener noreferrer">View on ESPN<span class="visually-hidden"> (opens in a new tab)</span></a></div>';

    const jumpLinks = [
      ["matchup-odds", "Odds"],
      ["best-lines", "Best Lines"],
      ["matchup-weather", "Game-Day Weather"],
      ["matchup-records", "Records & Trends"],
      ["matchup-predictor", "Predictor"],
      ["matchup-recent", "Recent Form"],
      ["matchup-h2h", "Head-to-Head"],
      ["matchup-injuries", "Injuries"],
      ["matchup-stats", "Stats & Leaders"],
    ].filter(([key]) => html.includes('id="' + key + '"'));
    if (jumpLinks.length) {
      const jumpNav = '<nav class="boxscore-jump matchup-jump" aria-label="Matchup sections">' +
        jumpLinks.map(([key, label]) => '<a href="#' + key + '" data-jump-key="' + key + '">' + e(label) + '</a>').join("") +
        '</nav>';
      html = html.replace('</section><p class="boxscore-notice"', '</section>' + jumpNav + '<p class="boxscore-notice"');
    }

    const siteHeader = document.querySelector("body > header");
    if (siteHeader) {
      root.style.setProperty("--boxscore-header-offset", (Math.ceil(siteHeader.getBoundingClientRect().height) + 12) + "px");
    }

    const scrolls = new Map(Array.from(root.querySelectorAll("[data-scroll-key]")).map((d) => [d.dataset.scrollKey, d.scrollLeft]));
    const active = document.activeElement;
    const jumpFocus = active && root.contains(active) ? active.dataset.jumpKey : null;
    root.innerHTML = html;
    root.querySelectorAll("[data-scroll-key]").forEach((d) => {
      if (scrolls.has(d.dataset.scrollKey)) d.scrollLeft = scrolls.get(d.dataset.scrollKey);
    });
    if (jumpFocus) {
      Array.from(root.querySelectorAll("[data-jump-key]")).find((a) => a.dataset.jumpKey === jumpFocus)?.focus({ preventScroll: true });
    }
  }

  window.addEventListener("resize", () => {
    const siteHeader = document.querySelector("body > header");
    if (siteHeader) root.style.setProperty("--boxscore-header-offset", (Math.ceil(siteHeader.getBoundingClientRect().height) + 12) + "px");
  });

  function shouldRefresh() {
    if (!validId || !current) return false;
    const comp = current.header?.competitions?.[0] || {};
    const type = (comp.status || current.header?.status || {}).type || {};
    if (type.state === "post" || type.completed) return false;
    if (["STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_CANCELLED"].includes(type.name)) return false;
    if (type.state === "in") return true;
    if (type.state === "pre") {
      const kickoff = Date.parse(comp.date || comp.startDate || "");
      return Number.isFinite(kickoff) && Date.now() >= kickoff - 60 * 60 * 1000;
    }
    return false;
  }

  async function load(manual = false) {
    if (!validId || inFlight) return;
    if (!manual && current && document.hidden) return;
    inFlight = true;
    lastFetchAt = Date.now();
    try {
      const data = await getJson(SUMMARY + encodeURIComponent(id));
      const comp = data?.header?.competitions?.[0];
      if (!comp || !arr(comp.competitors).length || (data.header.id != null && String(data.header.id) !== id)) {
        const error = new Error("Game not found");
        error.status = 404;
        throw error;
      }
      const firstRender = !current;
      current = data;
      render(data);
      if (!historyPromise) {
        historyPromise = loadHistory(data).then((h) => {
          history = h;
          if (current) render(current);
        }).catch((err) => {
          console.warn("Matchup history unavailable:", err);
          history = { season: Number(data.header.season?.year), byTeam: {}, lines: {} };
          if (current) render(current);
        });
      }
      if (firstRender && window.location.hash) pendingHash = window.location.hash.slice(1);
      scrollToPendingHash();
      if (!oddsRequested && window.PFHOdds) {
        oddsRequested = true;
        window.PFHOdds.load().then(() => {
          if (current) render(current);
          scrollToPendingHash();
        });
      }
    } catch (err) {
      console.warn("Matchup unavailable:", err);
      if (current) {
        const notice = document.getElementById("matchup-notice");
        if (notice) {
          notice.textContent = "The latest update could not be loaded. Showing the last available matchup.";
          notice.hidden = false;
        }
      } else if (err.status === 404 || err.status === 400) {
        showMessage("Game not found", "We couldn't find this game. Choose another game from the NFL betting lines page.");
      } else {
        showMessage("Matchup unavailable", "We couldn't load this matchup right now. Please try again or choose a game from the NFL betting lines page.");
      }
    } finally {
      inFlight = false;
      root.setAttribute("aria-busy", "false");
    }
  }

  if (!validId) {
    showMessage(id ? "Invalid game link" : "No game selected", "Choose a game from the NFL betting lines page to view its matchup.");
    root.setAttribute("aria-busy", "false");
    return;
  }

  load();
  timer = setInterval(() => {
    if (!document.hidden && shouldRefresh() && Date.now() - lastFetchAt >= REFRESH_MS / 2) load();
  }, REFRESH_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && shouldRefresh() && Date.now() - lastFetchAt >= REFRESH_MS) load();
  });
})();
