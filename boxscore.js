// Game box score page, using ESPN's public game summary.
(function () {
  const root = document.getElementById("boxscore-content");
  if (!root) return;

  const id = new URLSearchParams(window.location.search).get("id") || "";
  const validId = /^\d{1,15}$/.test(id);
  const summaryUrl = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=" + encodeURIComponent(id);
  const e = escapeHtml;
  const arr = (value) => Array.isArray(value) ? value.filter((item) => item != null) : [];
  const val = (value) => value == null || value === "" ? "—" : e(value);
  let inFlight = false;
  let lastFetchAt = 0;
  let current = null;
  let timer = null;

  const categories = [
    ["passing", "Passing"],
    ["rushing", "Rushing"],
    ["receiving", "Receiving"],
    ["defensive", "Defense"],
    ["interceptions", "Interceptions"],
    ["fumbles", "Fumbles"],
    ["kickReturns", "Kick Returns"],
    ["puntReturns", "Punt Returns"],
    ["kicking", "Kicking"],
    ["punting", "Punting"],
  ];
  const mainCategories = new Set(["passing", "rushing", "receiving", "defensive"]);

  function safeUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" ? url.href : "";
    } catch (err) {
      return "";
    }
  }

  function periodLabel(period) {
    const n = Number(period);
    if (!Number.isFinite(n) || n <= 0) return "";
    if (n <= 4) return String(n);
    return n === 5 ? "OT" : (n - 4) + "OT";
  }

  function abbr(c) {
    return c.team?.abbreviation || c.team?.displayName || (c.homeAway === "home" ? "Home" : "Away");
  }

  function teamName(c) {
    return c.team?.displayName || c.team?.name || (c.homeAway === "home" ? "Home team" : "Away team");
  }

  function sameTeam(entry, c) {
    if (!entry) return false;
    if (c.homeAway && entry.homeAway) return entry.homeAway === c.homeAway;
    const teamId = c.team?.id ?? c.id;
    if (teamId != null && entry.team?.id != null) return String(entry.team.id) === String(teamId);
    return Boolean(c.team?.abbreviation && entry.team?.abbreviation === c.team.abbreviation);
  }

  function espnLink() {
    if (!validId) return "";
    return '<a class="boxscore-espn" href="https://www.espn.com/nfl/game/_/gameId/' + encodeURIComponent(id) + '" target="_blank" rel="noopener noreferrer">View on ESPN<span class="visually-hidden"> (opens in a new tab)</span></a>';
  }

  function showMessage(title, message) {
    root.innerHTML = '<section class="boxscore-section boxscore-message"><h1>' + e(title) + '</h1><p>' + e(message) + '</p>' +
      '<div class="boxscore-actions"><a href="scores.html">Back to NFL scores</a>' +
      (validId ? '<button type="button" class="boxscore-retry" id="boxscore-retry">Try again</button>' : '') +
      espnLink() + '</div></section>';
    const retry = document.getElementById("boxscore-retry");
    if (retry) retry.addEventListener("click", () => load(true));
  }

  function table(content, label, key, extraClass = "") {
    return '<div class="boxscore-table-wrap" role="region" aria-label="' + e(label) + '" tabindex="0" data-scroll-key="' + e(key) + '">' +
      '<table class="boxscore-table ' + extraClass + '"><caption class="visually-hidden">' + e(label) + '</caption>' + content + '</table></div>';
  }

  function section(key, title, content) {
    return '<section class="boxscore-section" id="' + key + '"><h2>' + e(title) + '</h2>' + content + '</section>';
  }

  function render(data) {
    const header = data.header;
    const comp = header.competitions[0];
    const competitors = arr(comp.competitors);
    const away = competitors.find((c) => c.homeAway === "away") || competitors[0] || {};
    const home = competitors.find((c) => c.homeAway === "home") || competitors.find((c) => c !== away) || {};
    const teams = [away, home];
    const status = comp.status || header.status || {};
    const type = status.type || {};
    const state = type.state || (type.completed ? "post" : "");
    const live = state === "in";
    const pre = state === "pre";
    const final = state === "post";
    const box = data.boxscore || {};
    const kickoff = Date.parse(comp.date || comp.startDate || "");
    const kickoffText = Number.isFinite(kickoff)
      ? new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(kickoff))
      : "";
    const venue = data.gameInfo?.venue || {};
    const address = [venue.address?.city, venue.address?.state].filter(Boolean).join(", ");
    const location = [venue.fullName, address].filter(Boolean).join(", ");

    let statusText = type.detail || type.shortDetail || type.description || "Status unavailable";
    if (pre && kickoffText) statusText = kickoffText;
    let clockText = "";
    if (live) {
      const period = Number(status.period);
      const quarters = { 1: "1st Quarter", 2: "2nd Quarter", 3: "3rd Quarter", 4: "4th Quarter" };
      const p = quarters[period] || (period > 4 ? (period === 5 ? "Overtime" : (period - 4) + "OT") : "");
      if (status.displayClock && type.name !== "STATUS_HALFTIME") {
        clockText = [status.displayClock, p].filter(Boolean).join(" • ");
      }
      if (clockText && (type.detail || type.shortDetail)) {
        const existing = type.detail || type.shortDetail;
        if (existing.includes(status.displayClock)) clockText = "";
      }
      if (!type.detail && !type.shortDetail) statusText = "Live";
    }

    const seasonType = Number(header.season?.type);
    const weekName = seasonType === 1 ? "Preseason Week" : seasonType === 3 ? "Postseason Week" : "Week";
    const context = [
      header.season?.year ? header.season.year + " NFL" : "NFL",
      header.week ? weekName + " " + header.week : "",
      !pre ? kickoffText : "",
    ].filter(Boolean).join(" • ");

    document.title = abbr(away) + " at " + abbr(home) + " Box Score | PFH";

    function matchupTeam(c, side) {
      const logos = arr(c.team?.logos);
      const chosen = logos.find((l) => arr(l.rel).includes("default") && !arr(l.rel).includes("dark")) || logos[0];
      const logo = safeUrl(c.team?.logo || chosen?.href || "");
      const records = arr(c.record || c.records);
      const record = records.find((r) => r.type === "total" || r.type === "overall") || records[0];
      const recordText = record?.summary || record?.displayValue || "";
      const winner = final && c.winner === true;
      return '<div class="boxscore-team boxscore-team-' + side + (winner ? ' is-winner' : '') + '">' +
        '<div class="boxscore-logo">' + (logo ? '<img src="' + e(logo) + '" alt="" width="80" height="80" />' : '<span aria-hidden="true">' + e(abbr(c)) + '</span>') + '</div>' +
        '<div class="boxscore-team-info"><span class="boxscore-side">' + (side === "away" ? "Away" : "Home") + '</span>' +
        '<h2>' + e(teamName(c)) + '</h2>' +
        '<span class="boxscore-record">' + (recordText ? e(recordText) : "Record unavailable") + '</span></div>' +
        '<div class="boxscore-points">' + (pre ? "—" : val(c.score)) + '</div></div>';
    }

    let html = '<section class="boxscore-hero" aria-labelledby="boxscore-title">' +
      '<div class="boxscore-hero-top"><h1 id="boxscore-title">' + e(abbr(away)) + ' at ' + e(abbr(home)) + ' Box Score</h1><span>' + e(context) + '</span></div>' +
      '<div class="boxscore-matchup">' + matchupTeam(away, "away") +
      '<div class="boxscore-status-wrap"><div class="boxscore-status">' +
      (live ? '<span class="boxscore-live">Live</span>' : pre ? '<span class="boxscore-pre">Upcoming</span>' : '') +
      '<strong>' + e(statusText) + '</strong>' +
      (clockText ? '<span>' + e(clockText) + '</span>' : '') +
      '</div></div>' +
      matchupTeam(home, "home") + '</div>' +
      '<div class="boxscore-hero-bottom"><span>' + e(location) + '</span>' +
      (live ? '<span>Updates every minute</span>' : '') +
      espnLink() + '</div></section>' +
      '<p class="boxscore-notice" id="boxscore-notice" role="status" hidden></p>';

    if (pre) {
      html += '<p class="boxscore-pregame">This game has not started. The box score will appear after kickoff. Statistics below are season averages and season leaders where available.</p>';
    }

    const count = Math.max(4, Number(status.period) || 0, ...teams.map((c) => arr(c.linescores).length));
    const hasLines = teams.some((c) => arr(c.linescores).length > 0);
    let lineHtml = "";
    if (hasLines) {
      let head = '<thead><tr><th scope="col">Team</th>';
      for (let i = 0; i < count; i++) head += '<th scope="col">' + e(periodLabel(i + 1)) + '</th>';
      head += '<th scope="col" class="boxscore-total">T</th></tr></thead>';
      const rows = teams.map((c) => {
        const lines = c.linescores && Array.isArray(c.linescores) ? c.linescores : [];
        let cells = "";
        for (let i = 0; i < count; i++) cells += '<td>' + val(lines[i]?.displayValue ?? lines[i]?.value) + '</td>';
        return '<tr><th scope="row"><span class="boxscore-line-name">' + e(teamName(c)) + '</span><span class="boxscore-line-abbr">' + e(abbr(c)) + '</span></th>' + cells +
          '<td class="boxscore-total">' + val(c.score) + '</td></tr>';
      }).join("");
      lineHtml = table(head + '<tbody>' + rows + '</tbody>', "Score by quarter", "linescore", "boxscore-linescore");
    } else if (!pre) {
      lineHtml = '<p class="boxscore-empty">The score by quarter is not available yet.</p>';
    }
    if (lineHtml) html += section("boxscore-linescore", "Score by Quarter", lineHtml);

    const scoring = arr(data.scoringPlays);
    let scoringHtml = "";
    if (scoring.length) {
      const rows = scoring.map((p) => {
        const period = Number(p.period?.number);
        const when = [period > 0 ? (period <= 4 ? "Q" + period : periodLabel(period)) : "", p.clock?.displayValue || ""].filter(Boolean).join(" • ");
        return '<tr><td>' + e(when || "—") + '</td><td><strong>' + e(p.team?.abbreviation || p.team?.displayName || "") + '</strong></td>' +
          '<td class="boxscore-play">' + e(p.text || p.type?.text || "Scoring play") + '</td>' +
          '<td>' + val(p.awayScore) + '</td><td>' + val(p.homeScore) + '</td></tr>';
      }).join("");
      scoringHtml = section("boxscore-scoring", "Scoring Summary",
        table('<thead><tr><th scope="col">Time</th><th scope="col">Team</th><th scope="col">Play</th><th scope="col">' + e(abbr(away)) + '</th><th scope="col">' + e(abbr(home)) + '</th></tr></thead><tbody>' + rows + '</tbody>',
          "Scoring summary", "scoring", "boxscore-scoring"));
    }

    const teamStats = teams.map((c) => arr(arr(box.teams).find((t) => sameTeam(t, c))?.statistics));
    const maps = teamStats.map((stats) => {
      const map = new Map();
      stats.forEach((s) => {
        const key = s.name || s.label;
        if (key && !map.has(key)) map.set(key, s);
      });
      return map;
    });
    const preferred = [
      ["totalYards", "Total Yards"],
      ["netPassingYards", "Passing Yards"],
      ["completionAttempts", "Completions / Attempts"],
      ["rushingYards", "Rushing Yards"],
      ["rushingAttempts", "Rushing Attempts"],
      ["firstDowns", "First Downs"],
      ["thirdDownEff", "Third Downs"],
      ["fourthDownEff", "Fourth Downs"],
      ["redZoneAttempts", "Red Zone"],
      ["turnovers", "Turnovers"],
      ["fumblesLost", "Fumbles Lost"],
      ["interceptions", "Interceptions Thrown"],
      ["sacksYardsLost", "Sacks–Yards Lost"],
      ["totalPenaltiesYards", "Penalties"],
      ["totalOffensivePlays", "Total Plays"],
      ["yardsPerPlay", "Yards per Play"],
      ["possessionTime", "Time of Possession"],
    ];
    const rows = [];
    const seen = new Set();
    preferred.forEach(([key, label]) => {
      if (maps[0].has(key) || maps[1].has(key)) {
        rows.push([key, label]);
        seen.add(key);
      }
    });
    maps.forEach((map) => map.forEach((s, key) => {
      if (!seen.has(key)) {
        seen.add(key);
        rows.push([key, s.label || s.displayName || s.name || key]);
      }
    }));
    if (rows.length) {
      const body = rows.map(([key, label]) => '<tr><td>' + val(maps[0].get(key)?.displayValue) + '</td><th scope="row">' + e(label) + '</th><td>' + val(maps[1].get(key)?.displayValue) + '</td></tr>').join("");
      const teamHtml = section("boxscore-team-stats", pre ? "Season Team Stats" : "Team Stats",
        table('<thead><tr><th scope="col">' + e(abbr(away)) + '</th><th scope="col">Stat</th><th scope="col">' + e(abbr(home)) + '</th></tr></thead><tbody>' + body + '</tbody>',
          "Team stats comparison", "team-stats", "boxscore-comparison"));
      html += teamHtml;
    } else if (!pre) {
      html += section("boxscore-team-stats", "Team Stats", '<p class="boxscore-empty">Team stats are not available yet.</p>');
    }

    html += scoringHtml;

    const leaderGroups = teams.map((c) => {
      const group = arr(data.leaders).find((l) => sameTeam({ team: l.team }, { team: c.team, id: c.id }));
      const items = arr(group?.leaders).map((category) => {
        const leader = arr(category.leaders)[0];
        if (!leader) return "";
        return '<li><span class="boxscore-leader-category">' + e(category.displayName || category.name || "") + '</span>' +
          '<strong>' + e(leader.athlete?.displayName || "Unknown player") + '</strong>' +
          '<span class="boxscore-leader-value">' + e(leader.displayValue ?? leader.summary ?? "") + '</span></li>';
      }).filter(Boolean).join("");
      return items ? '<div class="boxscore-team-panel"><h3 class="boxscore-panel-title">' + e(teamName(c)) + '</h3><ul class="boxscore-leaders">' + items + '</ul></div>' : "";
    }).join("");
    if (leaderGroups) {
      html += section("boxscore-leaders", pre ? "Season Player Leaders" : "Player Leaders", '<div class="boxscore-columns">' + leaderGroups + '</div>');
    }

    function playerTable(c, category, label, index) {
      const athletes = arr(category.athletes);
      if (!athletes.length) return "";
      const labels = Array.isArray(category.labels) && category.labels.length ? category.labels :
        Array.isArray(category.names) && category.names.length ? category.names : [];
      const width = Math.max(labels.length, ...athletes.map((a) => Array.isArray(a.stats) ? a.stats.length : 0));
      let headers = "";
      for (let i = 0; i < width; i++) {
        headers += '<th scope="col"' + (category.descriptions?.[i] ? ' title="' + e(category.descriptions[i]) + '"' : '') + '>' + e(labels[i] || "") + '</th>';
      }
      const body = athletes.map((a) => {
        const athlete = a.athlete || {};
        let cells = "";
        for (let i = 0; i < width; i++) cells += '<td>' + val(a.stats?.[i]) + '</td>';
        return '<tr><th scope="row">' + e(athlete.displayName || athlete.shortName || athlete.fullName || "Unknown player") + '</th>' + cells + '</tr>';
      }).join("");
      let footer = "";
      if (Array.isArray(category.totals) && category.totals.length) {
        let cells = "";
        for (let i = 0; i < width; i++) cells += '<td>' + val(category.totals[i]) + '</td>';
        footer = '<tfoot><tr><th scope="row">Team totals</th>' + cells + '</tr></tfoot>';
      }
      return '<div class="boxscore-player-category"><h4>' + e(label) + '</h4>' +
        table('<thead><tr><th scope="col">Player</th>' + headers + '</tr></thead><tbody>' + body + '</tbody>' + footer,
          teamName(c) + " " + label.toLowerCase(), "players-" + index + "-" + category.name, "boxscore-players") + '</div>';
    }

    let hasPlayers = false;
    const playerPanels = teams.map((c, index) => {
      const group = arr(box.players).find((p) => sameTeam(p, c));
      const stats = arr(group?.statistics);
      let main = "";
      let extra = "";
      const handled = new Set();
      categories.concat(stats.filter((s) => !categories.some(([key]) => key === s.name)).map((s) => [s.name, s.text || s.name || "Stats"])).forEach(([key, label]) => {
        if (handled.has(key)) return;
        handled.add(key);
        const category = stats.find((s) => s.name === key);
        if (!category) return;
        const rendered = playerTable(c, category, label, index);
        if (mainCategories.has(key)) main += rendered;
        else extra += rendered;
      });
      if (!main && !extra) return "";
      hasPlayers = true;
      return '<div class="boxscore-team-panel"><h3 class="boxscore-panel-title">' + e(teamName(c)) + '</h3><div class="boxscore-panel-body">' + main +
        (extra ? '<details data-detail-key="extra-' + index + '"><summary>Special teams and other stats</summary>' + extra + '</details>' : '') +
        '</div></div>';
    }).join("");
    if (hasPlayers) {
      html += section("boxscore-player-stats", "Player Stats", '<div class="boxscore-columns">' + playerPanels + '</div>');
    } else if (!pre) {
      html += section("boxscore-player-stats", "Player Stats", '<p class="boxscore-empty">Player stats are not available yet.</p>');
    }

    html += '<div class="boxscore-end"><a class="back-home" href="scores.html">&larr; Back to NFL scores</a>' + espnLink() + '</div>';

    // Only link to sections that are actually rendered for this game.
    const jumpLinks = [
      ["boxscore-team-stats", "Team Stats"],
      ["boxscore-scoring", "Scoring"],
      ["boxscore-leaders", "Player Leaders"],
      ["boxscore-player-stats", "Player Stats"],
    ].filter(([key]) => html.includes('<section class="boxscore-section" id="' + key + '">'));
    if (jumpLinks.length) {
      const heroEnd = '</section>' + '<p class="boxscore-notice"';
      const jumpNav = '<nav class="boxscore-jump" aria-label="Box score sections">' +
        jumpLinks.map(([key, label]) => '<a href="#' + key + '" data-jump-key="' + key + '">' + e(label) + '</a>').join("") +
        '</nav>';
      html = html.replace(heroEnd, '</section>' + jumpNav + '<p class="boxscore-notice"');
    }

    const siteHeader = document.querySelector("body > header");
    if (siteHeader) {
      root.style.setProperty("--boxscore-header-offset", (Math.ceil(siteHeader.getBoundingClientRect().height) + 12) + "px");
    }

    // Keep open sections, horizontal table positions, and keyboard focus across live updates.
    const open = new Set(Array.from(root.querySelectorAll("details[open]")).map((d) => d.dataset.detailKey));
    const scrolls = new Map(Array.from(root.querySelectorAll("[data-scroll-key]")).map((d) => [d.dataset.scrollKey, d.scrollLeft]));
    const active = document.activeElement;
    const focusKey = active && root.contains(active) ? active.dataset.scrollKey || active.dataset.detailKey : null;
    const summaryFocus = active?.tagName === "SUMMARY" ? active.parentElement?.dataset.detailKey : null;
    const jumpFocus = active && root.contains(active) ? active.dataset.jumpKey : null;
    root.innerHTML = html;
    root.querySelectorAll("details").forEach((d) => {
      if (open.has(d.dataset.detailKey)) d.open = true;
      if (summaryFocus && d.dataset.detailKey === summaryFocus) d.querySelector("summary")?.focus({ preventScroll: true });
    });
    root.querySelectorAll("[data-scroll-key]").forEach((d) => {
      if (scrolls.has(d.dataset.scrollKey)) d.scrollLeft = scrolls.get(d.dataset.scrollKey);
      if (focusKey && d.dataset.scrollKey === focusKey) d.focus({ preventScroll: true });
    });
    if (jumpFocus) {
      Array.from(root.querySelectorAll("[data-jump-key]")).find((a) => a.dataset.jumpKey === jumpFocus)?.focus({ preventScroll: true });
    }
  }

  // Keep jump targets below the sticky site header when the viewport changes.
  window.addEventListener("resize", () => {
    const siteHeader = document.querySelector("body > header");
    if (siteHeader) root.style.setProperty("--boxscore-header-offset", (Math.ceil(siteHeader.getBoundingClientRect().height) + 12) + "px");
  });

  function shouldRefresh() {
    if (!validId) return false;
    if (!current) return true;
    const comp = current.header?.competitions?.[0] || {};
    const type = (comp.status || current.header?.status || {}).type || {};
    if (type.state === "post" || type.completed) return false;
    if (["STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_CANCELLED"].includes(type.name)) return false;
    if (type.state === "in") return true;
    // Check upcoming games near kickoff so an open page picks up the start.
    if (type.state === "pre") {
      const kickoff = Date.parse(comp.date || comp.startDate || "");
      return Number.isFinite(kickoff) && Date.now() >= kickoff - 15 * 60 * 1000;
    }
    return false;
  }

  async function load(manual = false) {
    if (!validId || inFlight) return;
    if (!manual && current && document.hidden) return;
    inFlight = true;
    lastFetchAt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(summaryUrl, { cache: "no-store", signal: controller.signal });
      if (!res.ok) {
        const error = new Error("Box score request failed: " + res.status);
        error.status = res.status;
        throw error;
      }
      const data = await res.json();
      const comp = data?.header?.competitions?.[0];
      if (!comp || !arr(comp.competitors).length || (data.header.id != null && String(data.header.id) !== id)) {
        const error = new Error("Game not found");
        error.status = 404;
        throw error;
      }
      const firstRender = !current;
      render(data);
      current = data;
      // Follow a direct link to a section once the asynchronously loaded game is rendered.
      if (firstRender && window.location.hash) {
        const targetId = window.location.hash.slice(1);
        const target = Array.from(root.querySelectorAll(".boxscore-section[id]")).find((s) => s.id === targetId);
        if (target) target.scrollIntoView({ behavior: "auto", block: "start" });
      }
    } catch (err) {
      console.warn("Box score unavailable:", err);
      if (current) {
        const notice = document.getElementById("boxscore-notice");
        if (notice) {
          notice.textContent = "The latest update could not be loaded. Showing the last available box score.";
          notice.hidden = false;
        }
      } else if (err.status === 404 || err.status === 400) {
        showMessage("Game not found", "We couldn't find a box score for this game. Choose another game from the NFL scores page.");
      } else {
        showMessage("Box score unavailable", "We couldn't load this game right now. Please try again or choose a game from the NFL scores page.");
      }
    } finally {
      clearTimeout(timeout);
      inFlight = false;
      root.setAttribute("aria-busy", "false");
    }
  }

  if (!validId) {
    showMessage(
      id ? "Invalid game link" : "No game selected",
      "Choose a game from the NFL scores page to view its box score."
    );
    root.setAttribute("aria-busy", "false");
    return;
  }

  load();
  const refreshIfVisible = () => {
    if (document.hidden || !shouldRefresh()) return;
    if (Date.now() - lastFetchAt < SCORES_REFRESH_MS) return;
    load();
  };
  timer = setInterval(() => {
    if (current && !shouldRefresh()) {
      const type = current.header?.competitions?.[0]?.status?.type || {};
      if (type.state === "post" || type.completed) {
        clearInterval(timer);
        timer = null;
      }
      return;
    }
    if (!document.hidden && Date.now() - lastFetchAt >= SCORES_REFRESH_MS / 2) load();
  }, SCORES_REFRESH_MS);
  document.addEventListener("visibilitychange", refreshIfVisible);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) refreshIfVisible();
  });
})();
