/* PFU Cap Space & Free Agents: loads data/capspace-2027.json and data/free-agents-2027.json. */
(function () {
  "use strict";

  var phoneMQ = window.matchMedia("(max-width: 640px)");
  var phone = phoneMQ.matches;
  var PAGE = phone ? 10 : 25;
  var TEAM_PAGE = 5;
  var LEAGUE_PAGE = phone ? 10 : 16;
  var $ = function (id) { return document.getElementById(id); };
  var cap = null, fa = null;
  var teamSort = { key: "capSpace", dir: "desc" };
  var faSort = { key: "value", dir: "desc" };
  var faState = { q: "", team: "", pos: "", type: "", shown: PAGE };
  var selected = "";
  var leagueAll = false;
  var teamOpen = !phone;
  var teamShown = TEAM_PAGE;
  var byTeam = {};

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) {
    if (n == null) return "&mdash;";
    var s = "$" + Math.abs(Math.round(n)).toLocaleString("en-US");
    return n < 0 ? '<span class="cs-neg">-' + s + "</span>" : s;
  }
  function moneyM(n) {
    if (n == null) return "&mdash;";
    var v = Math.abs(n) / 1e6;
    var s = "$" + (v >= 100 ? v.toFixed(1) : v.toFixed(v >= 10 ? 1 : 2)) + "M";
    return n < 0 ? '<span class="cs-neg">-' + s + "</span>" : s;
  }
  function fmtDate(iso) {
    if (!iso) return "";
    var p = iso.split("-");
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  }
  function logo(t, size) {
    var code = t === "WAS" ? "wsh" : t.toLowerCase();
    return '<img class="ps-logo" src="https://a.espncdn.com/i/teamlogos/nfl/500/' + esc(code) + '.png" alt="" width="' + size + '" height="' + size + '" loading="lazy" decoding="async" />';
  }
  function teamName(t) {
    var row = cap && cap.teams.filter(function (x) { return x.team === t; })[0];
    return row ? row.name : t;
  }
  function mv(p) { return p.spotrac && p.spotrac.marketValue ? p.spotrac.marketValue : null; }
  function value(p) { return Math.max(mv(p) || 0, p.apy || 0); }
  function typeBadge(t) { return '<span class="cs-type cs-type-' + esc(String(t).toLowerCase()) + '">' + esc(t) + "</span>"; }
  function statusNote(p) {
    if (!p.status || p.status === "Active Roster") return "";
    var s = { "Injured Reserve": "IR", "Practice Squad": "PS", "Physically Unable to Perform": "PUP", "Non-Football Injury/Illness": "NFI", "Suspended": "Susp.", "Commissioner Exempt": "Exempt" }[p.status] || p.status;
    return ' <span class="cs-status" title="' + esc(p.status) + '">' + esc(s) + "</span>";
  }

  function sortRows(rows, st, getter, textKeys) {
    var dir = st.dir === "asc" ? 1 : -1;
    return rows.slice().sort(function (a, b) {
      var va = getter(a, st.key), vb = getter(b, st.key);
      var na = va == null || va === "", nb = vb == null || vb === "";
      if (na && nb) return 0;
      if (na) return 1;
      if (nb) return -1;
      if (textKeys[st.key]) { var c = String(va).localeCompare(String(vb)); if (c) return c * dir; }
      else { if (va < vb) return -dir; if (va > vb) return dir; }
      return String(a.name || a.team).localeCompare(String(b.name || b.team));
    });
  }

  function headHtml(cols, st, attr) {
    return cols.map(function (c) {
      var isSorted = st.key === c[0];
      var aria = isSorted ? (st.dir === "asc" ? "ascending" : "descending") : "none";
      var ind = isSorted ? (st.dir === "asc" ? "&#9650;" : "&#9660;") : "&#8597;";
      var cls = (c[2] ? "dt-num " : "") + (c[3] || "");
      return '<th scope="col"' + (cls.trim() ? ' class="' + cls.trim() + (isSorted ? " ps-sorted" : "") + '"' : (isSorted ? ' class="ps-sorted"' : "")) + ' aria-sort="' + aria + '"' + (c[4] ? ' title="' + esc(c[4]) + '"' : "") + ">" +
        '<button type="button" class="ps-sort" data-' + attr + '="' + c[0] + '">' + c[1] + ' <span class="ps-sort-ind" aria-hidden="true">' + ind + "</span></button></th>";
    }).join("");
  }

  /* ---------- summary ---------- */
  function renderSummary() {
    var pc = cap.projectedCap;
    $("cs-updated").textContent = "Data as of " + fmtDate(cap.updated) + " · Over The Cap projects a " + moneyPlain(pc.otc) + " base cap for 2027; Spotrac uses " + moneyPlain(pc.spotrac) + ". The NFL has not set the official figure.";
    var teams = cap.teams.slice().sort(function (a, b) { return b.capSpace - a.capSpace; });
    var over = teams.filter(function (t) { return t.capSpace < 0; }).length;
    var faCount = fa.players.filter(function (p) { return p.type !== "SFA"; }).length;
    var cards = [
      ["Projected 2027 cap", moneyM(pc.otc), "Over The Cap base projection (Spotrac: " + moneyPlain(pc.spotrac) + ")"],
      ["Most cap space", moneyM(teams[0].capSpace), teams[0].name],
      ["Least cap space", moneyM(teams[teams.length - 1].capSpace), teams[teams.length - 1].name],
      ["Teams over the cap", String(over), "of 32, by projected 2027 cap space"],
      ["2027 free agents", faCount.toLocaleString("en-US"), "UFA, RFA, ERFA and void-year players"]
    ];
    $("cs-totals").innerHTML = cards.map(function (c) {
      return '<div class="dt-total"><span class="dt-total-label">' + esc(c[0]) + '</span><strong>' + c[1] + '</strong><span class="dt-total-sub">' + esc(c[2]) + "</span></div>";
    }).join("");
  }
  function moneyPlain(n) { return n == null ? "n/a" : "$" + Math.round(n / 1e6) + "M"; }

  /* ---------- team table ---------- */
  var TEAM_COLS = [
    ["rank", "#", true, "cs-rank cs-fa-phonehide"],
    ["name", "Team", false, "cs-team-col"],
    ["capSpace", "Proj. cap space", true, "cs-main", "Over The Cap projected 2027 cap space"],
    ["effectiveCapSpace", "Effective", true, "cs-hide-sm", "Over The Cap effective cap space after filling to 51 players and signing the rookie class"],
    ["spotrac", "Spotrac top-51", true, "cs-hide-xs", "Spotrac top-51 cap space for 2027"],
    ["committed", "Committed", true, "cs-hide-tiny", "Active cap spending plus dead money for 2027"],
    ["faCount", "FAs", true, "", "Players on this team set to be free agents in 2027 (excluding street free agents)"],
    ["topFa", "Top free agent", false, "cs-topfa", "Highest-value 2027 free agent on the team"]
  ];
  var TEAM_TEXT = { name: 1, topFa: 1 };

  function teamGetter(t, k) {
    if (k === "spotrac") return t.spotrac ? t.spotrac.top51CapSpace : null;
    if (k === "carry") return t.carryoverAndAdjustments;
    if (k === "faCount") return (byTeam[t.team] || { count: 0 }).count;
    if (k === "topFa") { var f = (byTeam[t.team] || {}).top; return f ? f.name : null; }
    if (k === "rank") return -t.capSpace;
    return t[k];
  }

  function renderTeams() {
    var rows = sortRows(cap.teams, teamSort, teamGetter, TEAM_TEXT);
    var visibleRows = leagueAll ? rows : rows.slice(0, LEAGUE_PAGE);
    var body = visibleRows.map(function (t) {
      var info = byTeam[t.team] || { count: 0, top: null };
      var sp = t.spotrac ? t.spotrac.top51CapSpace : null;
      var flag = t.diff != null && Math.abs(t.diff) >= 5000000 ? ' <span class="cs-flag" title="Over The Cap and Spotrac differ by ' + moneyM(Math.abs(t.diff)).replace(/<[^>]+>/g, "") + '">&#9888;</span>' : "";
      return '<tr' + (selected === t.team ? ' class="cs-selected"' : "") + ">" +
        '<td class="dt-num cs-rank">' + t.rank + "</td>" +
        '<td class="cs-team-col"><button type="button" class="cs-team-btn" data-team="' + esc(t.team) + '" aria-pressed="' + (selected === t.team ? "true" : "false") + '">' + logo(t.team, 22) + '<span class="cs-team-abbr">' + esc(t.team) + '</span><span class="cs-team-name">' + esc(t.name.split(" ").slice(-1)[0]) + "</span></button>" + (info.top ? '<span class="cs-team-topfa">Top FA: ' + esc(info.top.name) + "</span>" : "") + "</td>" +
        '<td class="dt-num cs-main">' + moneyM(t.capSpace) + "</td>" +
        '<td class="dt-num cs-hide-sm">' + moneyM(t.effectiveCapSpace) + "</td>" +
        '<td class="dt-num cs-hide-xs">' + moneyM(sp) + flag + "</td>" +
        '<td class="dt-num cs-hide-tiny">' + moneyM(t.committed) + "</td>" +
        '<td class="dt-num">' + info.count + "</td>" +
        '<td class="cs-topfa">' + (info.top ? '<a href="' + esc(info.top.url) + '" target="_blank" rel="noopener noreferrer">' + esc(info.top.name) + '</a> <span class="dt-pos">' + esc(info.top.pos) + "</span>" : "&mdash;") + "</td>" +
        "</tr>";
    }).join("");
    $("cs-teams").innerHTML = '<table class="ps-table dt-table cs-team-table"><thead><tr>' + headHtml(TEAM_COLS, teamSort, "tsort") + "</tr></thead><tbody>" + body + "</tbody></table>";
    $("cs-teams").setAttribute("aria-busy", "false");
    var tb = $("cs-teams-more-btn");
    tb.textContent = leagueAll ? "Show fewer teams" : "Show all " + rows.length + " teams";
    tb.setAttribute("aria-expanded", leagueAll ? "true" : "false");
    $("cs-teams-more").hidden = rows.length <= LEAGUE_PAGE;
  }

  /* ---------- team card ---------- */
  function renderTeamCard() {
    var card = $("cs-team-card");
    if (!selected) {
      card.innerHTML = '<p class="ps-state">Select a team to see its 2027 free agents.</p>';
      return;
    }
    var t = cap.teams.filter(function (x) { return x.team === selected; })[0];
    if (!teamOpen) {
      card.innerHTML = '<div class="cs-card-collapsed"><div class="cs-card-head">' + logo(t.team, 32) +
        '<div><h3>' + esc(t.name) + '</h3><p>Projected cap space: ' + moneyM(t.capSpace) + ' · ' +
        (byTeam[selected] || { count: 0 }).count + ' free agents</p></div></div>' +
        '<div class="ps-more"><button type="button" id="cs-team-toggle" aria-expanded="false" aria-controls="cs-team-card">Show ' + esc(t.team) + ' details and free agents</button></div></div>';
      $("cs-team-toggle").addEventListener("click", function () {
        teamOpen = true;
        renderTeamCard();
        var hide = $("cs-team-hide");
        if (hide) hide.focus({ preventScroll: true });
      });
      return;
    }
    var list = (byTeam[selected] || { list: [] }).list;
    var counts = {};
    list.forEach(function (p) { counts[p.type] = (counts[p.type] || 0) + 1; });
    var chips = ["UFA", "RFA", "ERFA", "Void", "SFA"].filter(function (k) { return counts[k]; }).map(function (k) {
      return '<span class="cs-chip">' + typeBadge(k) + " " + counts[k] + "</span>";
    }).join("");
    var sp = t.spotrac || {};
    var diffNote = "";
    if (t.diff != null && Math.abs(t.diff) >= 5000000) {
      diffNote = '<p class="cs-card-diff">Spotrac lists ' + moneyM(sp.top51CapSpace) + " of top-51 space, " + moneyM(Math.abs(t.diff)).replace(/<[^>]+>/g, "") + (t.diff > 0 ? " less" : " more") + " than Over The Cap.</p>";
    }
    var shown = list.slice(0, teamShown);
    var rows = shown.map(function (p) {
      return "<tr>" +
        '<td class="dt-name"><a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">' + esc(p.name) + "</a>" + statusNote(p) + "</td>" +
        "<td>" + esc(p.pos) + "</td>" +
        '<td class="dt-num cs-card-hide">' + (p.age == null ? "&mdash;" : p.age) + "</td>" +
        "<td>" + typeBadge(p.type) + "</td>" +
        '<td class="dt-num cs-card-hide">' + moneyM(p.capHit2026) + "</td>" +
        '<td class="dt-num">' + moneyM(p.apy) + "</td>" +
        "</tr>";
    }).join("");
    card.innerHTML =
      '<div class="cs-card-grid">' +
      '<div class="cs-card-left">' +
      '<div class="cs-card-head">' + logo(t.team, 40) + "<div><h3>" + esc(t.name) + "</h3><p>Projected 2027 cap space rank: #" + t.rank + " of 32</p></div></div>" +
      '<dl class="cs-card-stats">' +
        "<div><dt>Proj. cap space</dt><dd>" + moneyM(t.capSpace) + "</dd></div>" +
        "<div><dt>Effective</dt><dd>" + moneyM(t.effectiveCapSpace) + "</dd></div>" +
        "<div><dt>Spotrac top-51</dt><dd>" + moneyM(sp.top51CapSpace) + "</dd></div>" +
        "<div><dt>Committed</dt><dd>" + moneyM(t.committed) + "</dd></div>" +
        "<div><dt>Players under contract</dt><dd>" + (t.players == null ? "&mdash;" : t.players) + "</dd></div>" +
        "<div><dt>Carryover &amp; adj.</dt><dd>" + moneyM(t.carryoverAndAdjustments) + "</dd></div>" +
      "</dl>" + diffNote +
      "</div>" +
      '<div class="cs-card-right">' +
      '<div class="cs-card-fa-head"><h4>2027 free agents (' + list.length + ")</h4><div class=\"cs-chips\">" + chips + "</div></div>" +
      (list.length ? '<div class="cs-card-table-wrap"><table class="ps-table dt-table cs-card-table"><thead><tr><th scope="col">Player</th><th scope="col">Pos</th><th scope="col" class="dt-num cs-card-hide">Age</th><th scope="col">Type</th><th scope="col" class="dt-num cs-card-hide">2026 cap hit</th><th scope="col" class="dt-num">APY</th></tr></thead><tbody>' + rows + "</tbody></table></div>" : '<p class="ps-state">No 2027 free agents listed.</p>') +
      (list.length > TEAM_PAGE ? '<div class="ps-more cs-card-more"><button type="button" id="cs-team-more" aria-expanded="' + (list.length > teamShown ? "false" : "true") + '">' + (list.length > teamShown ? "Show all " + list.length : "Show fewer") + "</button></div>" : "") +
      '<p class="cs-card-foot">Sorted by value. <button type="button" class="cs-linkbtn" id="cs-team-filter">Filter the full free agent list to ' + esc(t.team) + "</button></p>" +
      "</div></div>" +
      (phone ? '<div class="ps-more cs-card-more"><button type="button" class="ps-more-secondary" id="cs-team-hide" aria-expanded="true" aria-controls="cs-team-card">Hide team details</button></div>' : "");
    var hideBtn = $("cs-team-hide");
    if (hideBtn) hideBtn.addEventListener("click", function () {
      teamOpen = false;
      teamShown = TEAM_PAGE;
      renderTeamCard();
      $("cs-team-toggle").focus({ preventScroll: true });
      $("cs-team-card").scrollIntoView({ block: "nearest" });
    });
    var more = $("cs-team-more");
    if (more) more.addEventListener("click", function () { teamShown = teamShown < list.length ? list.length : TEAM_PAGE; renderTeamCard(); });
    var fb = $("cs-team-filter");
    if (fb) fb.addEventListener("click", function () {
      faState.team = selected; faState.shown = PAGE;
      $("cs-fa-team").value = selected;
      renderFa();
      $("cs-fa-title").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function selectTeam(t, scroll) {
    selected = t;
    teamOpen = true;
    teamShown = TEAM_PAGE;
    $("cs-team-select").value = t;
    renderTeams();
    renderTeamCard();
    if (scroll) {
      $("cs-team-card").scrollIntoView({ behavior: "smooth", block: "start" });
    }
    if (window.history && history.replaceState) history.replaceState(null, "", t ? "#team-" + t : location.pathname);
  }

  /* ---------- free agents ---------- */
  var FA_COLS = [
    ["rank", "#", true, "cs-rank cs-fa-phonehide"],
    ["name", "Player", false, ""],
    ["team", "Team", false, ""],
    ["pos", "Pos", false, "cs-fa-phonehide"],
    ["age", "Age", true, "cs-hide-sm"],
    ["type", "Type", false, ""],
    ["capHit2026", "2026 cap hit", true, "cs-hide-sm"],
    ["apy", "Current APY", true, "cs-fa-phonehide"],
    ["mv", "Spotrac market value", true, "cs-hide-md", "Spotrac's estimated market value per year"],
    ["value", "Value", true, "cs-main", "Higher of Spotrac market value and current APY"]
  ];
  var FA_TEXT = { name: 1, team: 1, pos: 1, type: 1 };

  function faGetter(p, k) {
    if (k === "mv") return mv(p);
    if (k === "value" || k === "rank") return value(p);
    return p[k];
  }

  function faFiltered() {
    var q = faState.q.trim().toLowerCase();
    return fa.players.filter(function (p) {
      if (faState.team && p.team !== faState.team) return false;
      if (faState.pos && p.pos !== faState.pos) return false;
      if (faState.type && p.type !== faState.type) return false;
      if (q && (p.name + " " + p.team + " " + teamName(p.team)).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }

  function renderFa() {
    var rows = sortRows(faFiltered(), faSort, faGetter, FA_TEXT);
    var wrap = $("cs-fa-wrap");
    wrap.setAttribute("aria-busy", "false");
    if (!rows.length) {
      wrap.innerHTML = '<p class="ps-state">No free agents match these filters.</p>';
      $("cs-fa-more").hidden = true;
      $("cs-fa-summary").textContent = "";
      return;
    }
    var visible = rows.slice(0, faState.shown);
    var body = visible.map(function (p, i) {
      var sp = p.spotrac;
      var tnote = "";
      if (sp && sp.type && sp.type !== p.type && !(p.type === "Void" && sp.type === "UFA")) tnote = ' <span class="cs-flag" title="Spotrac lists ' + esc(sp.type) + '">*</span>';
      return "<tr>" +
        '<td class="dt-num cs-rank cs-fa-phonehide">' + (i + 1) + "</td>" +
        '<td class="dt-name"><a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer"><strong>' + esc(p.name) + "</strong></a>" + statusNote(p) + (p.type === "Void" ? ' <span class="cs-void-note" title="Contract voids after 2026">void yrs</span>' : "") + "</td>" +
        '<td><button type="button" class="cs-team-btn cs-team-mini" data-team="' + esc(p.team) + '" title="' + esc(teamName(p.team)) + '">' + logo(p.team, 18) + esc(p.team) + "</button></td>" +
        '<td class="cs-fa-phonehide">' + esc(p.pos) + "</td>" +
        '<td class="dt-num cs-hide-sm">' + (p.age == null ? "&mdash;" : p.age) + "</td>" +
        "<td>" + typeBadge(p.type) + tnote + "</td>" +
        '<td class="dt-num cs-hide-sm">' + money(p.capHit2026) + "</td>" +
        '<td class="dt-num cs-fa-phonehide">' + money(p.apy) + "</td>" +
        '<td class="dt-num cs-hide-md">' + (mv(p) ? money(mv(p)) : "&mdash;") + "</td>" +
        '<td class="dt-num cs-main" title="' + (value(p) ? "$" + Math.round(value(p)).toLocaleString("en-US") : "") + '"><span class="cs-value-full">' + money(value(p)) + '</span><span class="cs-value-short">' + moneyM(value(p)) + '</span></td>' +
        "</tr>";
    }).join("");
    wrap.innerHTML = '<table class="ps-table dt-table cs-fa-table"><thead><tr>' + headHtml(FA_COLS, faSort, "fsort") + "</tr></thead><tbody>" + body + "</tbody></table>";
    var more = $("cs-fa-more");
    more.hidden = rows.length <= faState.shown;
    $("cs-fa-more-btn").textContent = "Show more (" + Math.min(PAGE, rows.length - faState.shown) + " more)";
    $("cs-fa-summary").innerHTML = "Showing <strong>" + Math.min(faState.shown, rows.length) + "</strong> of <strong>" + rows.length + "</strong> matching free agents.";
  }

  function fillSelects() {
    var teams = cap.teams.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var opts = teams.map(function (t) { return '<option value="' + esc(t.team) + '">' + esc(t.name) + "</option>"; }).join("");
    $("cs-team-select").insertAdjacentHTML("beforeend", opts);
    $("cs-fa-team").insertAdjacentHTML("beforeend", opts);
    var pos = {};
    fa.players.forEach(function (p) { pos[p.pos] = 1; });
    $("cs-fa-pos").insertAdjacentHTML("beforeend", Object.keys(pos).sort().map(function (p) { return '<option value="' + esc(p) + '">' + esc(p) + "</option>"; }).join(""));
  }

  function renderDisagreements() {
    var diffs = cap.teams.filter(function (t) { return t.diff != null && Math.abs(t.diff) >= 5000000; })
      .sort(function (a, b) { return Math.abs(b.diff) - Math.abs(a.diff); });
    var only = (fa.spotracOnly || []).filter(function (x) { return x.type === "Club option" || (x.expiringApy || 0) >= 3500000; });
    var html = '<h3 class="dt-h3">Where the sources differ</h3><ul class="dt-list">';
    if (diffs.length) {
      html += "<li>Cap space: Over The Cap and Spotrac differ by $5M or more for " + diffs.map(function (t) {
        return esc(t.team) + " (OTC " + moneyM(t.capSpace) + ", Spotrac " + moneyM(t.spotrac.top51CapSpace) + ")";
      }).join(", ") + ". Part of the gap is the different cap projection (" + moneyPlain(cap.projectedCap.otc) + " vs " + moneyPlain(cap.projectedCap.spotrac) + ").</li>";
    }
    html += "<li>Void years: Over The Cap labels contracts that void after 2026 as \"Void\". Spotrac lists most of those players as unrestricted free agents. Both mean the player is set to hit the market.</li>";
    if (only.length) {
      html += "<li>Listed by Spotrac as 2027 free agents but not by Over The Cap: " + only.map(function (x) {
        return esc(x.name) + " (" + esc(x.team) + ", " + esc(x.type) + ")";
      }).join(", ") + ".</li>";
    }
    html += "</ul>";
    $("cs-disagree").innerHTML = html;
  }

  function bind() {
    $("cs-teams").addEventListener("click", function (ev) {
      var s = ev.target.closest("[data-tsort]");
      if (s) {
        var k = s.getAttribute("data-tsort");
        if (teamSort.key === k) teamSort.dir = teamSort.dir === "desc" ? "asc" : "desc";
        else { teamSort.key = k; teamSort.dir = (k === "name" || k === "topFa" || k === "rank") ? "asc" : "desc"; }
        renderTeams();
        return;
      }
      var b = ev.target.closest("[data-team]");
      if (b) selectTeam(b.getAttribute("data-team"), true);
    });
    $("cs-team-select").addEventListener("change", function () { selectTeam(this.value, true); });
    $("cs-teams-more-btn").addEventListener("click", function () {
      leagueAll = !leagueAll;
      renderTeams();
      if (!leagueAll && $("cs-teams-title").getBoundingClientRect().top < 0) $("cs-teams-title").scrollIntoView({ block: "start" });
    });
    $("cs-fa-wrap").addEventListener("click", function (ev) {
      var s = ev.target.closest("[data-fsort]");
      if (s) {
        var k = s.getAttribute("data-fsort");
        if (k === "rank") k = "value";
        if (faSort.key === k) faSort.dir = faSort.dir === "desc" ? "asc" : "desc";
        else { faSort.key = k; faSort.dir = FA_TEXT[k] ? "asc" : "desc"; }
        renderFa();
        return;
      }
      var b = ev.target.closest("[data-team]");
      if (b) { selectTeam(b.getAttribute("data-team"), false); $("cs-team-card").scrollIntoView({ behavior: "smooth", block: "start" }); }
    });
    $("cs-fa-search").addEventListener("input", function () { faState.q = this.value; faState.shown = PAGE; renderFa(); });
    [["cs-fa-team", "team"], ["cs-fa-pos", "pos"], ["cs-fa-type", "type"]].forEach(function (pair) {
      $(pair[0]).addEventListener("change", function () { faState[pair[1]] = this.value; faState.shown = PAGE; renderFa(); });
    });
    $("cs-fa-reset").addEventListener("click", function () {
      faState = { q: "", team: "", pos: "", type: "", shown: PAGE };
      $("cs-fa-search").value = ""; $("cs-fa-team").value = ""; $("cs-fa-pos").value = ""; $("cs-fa-type").value = "";
      renderFa();
    });
    $("cs-fa-more-btn").addEventListener("click", function () { faState.shown += PAGE; renderFa(); });
    $("cs-fa-all-btn").addEventListener("click", function () { faState.shown = Infinity; renderFa(); });
    $("cs-fa-filters").addEventListener("submit", function (ev) { ev.preventDefault(); });
  }

  function indexFa() {
    fa.players.forEach(function (p) {
      var m = byTeam[p.team] || (byTeam[p.team] = { list: [], count: 0, top: null });
      m.list.push(p);
    });
    Object.keys(byTeam).forEach(function (t) {
      var m = byTeam[t];
      m.list.sort(function (a, b) { return value(b) - value(a) || a.name.localeCompare(b.name); });
      var real = m.list.filter(function (p) { return p.type !== "SFA"; });
      m.count = real.length;
      m.top = real[0] || null;
    });
  }

  Promise.all([
    fetch("data/capspace-2027.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }),
    fetch("data/free-agents-2027.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
  ]).then(function (res) {
    cap = res[0]; fa = res[1];
    indexFa();
    fillSelects();
    renderSummary();
    bind();
    var hash = (location.hash.match(/^#team-([A-Z]{2,3})$/) || [])[1];
    var top = cap.teams.slice().sort(function (a, b) { return b.capSpace - a.capSpace; })[0];
    selected = hash && byTeam[hash] ? hash : top.team;
    if (hash && byTeam[hash]) teamOpen = true;

    phoneMQ.addEventListener("change", function (ev) {
      phone = ev.matches;
      PAGE = phone ? 10 : 25;
      LEAGUE_PAGE = phone ? 10 : 16;
      faState.shown = PAGE;
      teamOpen = !phone || !!(location.hash.match(/^#team-/));
      teamShown = TEAM_PAGE;
      renderTeams();
      renderTeamCard();
      renderFa();
    });
    $("cs-team-select").value = selected;
    renderTeams();
    renderTeamCard();
    renderFa();
    renderDisagreements();
  }).catch(function (err) {
    $("cs-teams").innerHTML = '<p class="ps-state">The cap data could not be loaded. Please try again later.</p>';
    $("cs-fa-wrap").innerHTML = '<p class="ps-state">The free agent data could not be loaded. Please try again later.</p>';
    $("cs-teams").setAttribute("aria-busy", "false");
    if (window.console) console.error(err);
  });
})();
