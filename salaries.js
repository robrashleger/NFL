/* PFU Player Salaries: loads data/player-salaries-2026.json and renders highlights, totals, a sortable table and team payrolls. */
(function () {
  "use strict";

  var PAGE = 50;
  var state = { q: "", team: "", pos: "", status: "", agency: "", sort: "capHit", dir: "desc", shown: PAGE };
  var agencySort = { key: "value", dir: "desc" };
  var AGENCY_PAGE = 25;
  var agencyShown = AGENCY_PAGE;
  var data = null;
  var teamSort = { key: "cap", dir: "desc" };

  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return n == null ? "&mdash;" : "$" + Number(n).toLocaleString("en-US"); }
  function moneyShort(n) {
    if (n == null) return "&mdash;";
    if (Math.abs(n) >= 1e6) return "$" + (n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1) + "M";
    return money(n);
  }
  function fmtDate(iso) {
    var p = iso.split("-");
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  }
  function teamName(t) { return (data.teams && data.teams[t]) || t; }
  function statusGroup(s) {
    if (s === "Active Roster") return "active53";
    if (s === "Practice Squad") return "ps";
    return "reserve";
  }
  var SELF = "Self-represented";
  var NONE = "Not listed";

  function agentText(p) {
    if (!p.agentListed) return NONE;
    if (p.selfRepped) return SELF;
    return (p.agents && p.agents.length) ? p.agents.join(", ") : NONE;
  }
  function agencyText(p) {
    if (!p.agentListed) return NONE;
    if (p.selfRepped) return SELF;
    return p.agency || NONE;
  }
  function agencyKey(p) {
    if (!p.agentListed) return "__none";
    if (p.selfRepped) return "__self";
    return p.agency || "__noagency";
  }

  function statusShort(s) {
    return { "Active Roster": "Active", "Practice Squad": "Practice squad", "Injured Reserve": "IR", "Physically Unable to Perform": "PUP", "Non-Football Injury/Illness": "NFI", "Suspended": "Suspended", "Commissioner Exempt": "Comm. exempt" }[s] || s;
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return data.players.filter(function (p) {
      if (state.team && p.team !== state.team) return false;
      if (state.agency && agencyKey(p) !== state.agency) return false;
      if (state.pos && p.pos !== state.pos) return false;
      if (state.status) {
        var g = statusGroup(p.status);
        if (state.status === "nops") { if (g === "ps") return false; }
        else if (g !== state.status) return false;
      }
      if (q) {
        var hay = [p.name, p.team, teamName(p.team), p.pos, (p.agents || []).join(" "), p.agency || "", p.selfRepped ? SELF : ""].join(" ").toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  var TEXT = { name: 1, team: 1, pos: 1, status: 1, fa: 1, agent: 1, agency: 1 };

  function val(p, k) {
    if (k === "team") return p.team;
    if (k === "fa") return p.faYear;
    if (k === "status") return statusShort(p.status).toLowerCase();
    if (k === "name" || k === "pos") return String(p[k] || "").toLowerCase();
    if (k === "agent") { var at = agentText(p); return (at === NONE) ? null : at.toLowerCase(); }
    if (k === "agency") { var gt = agencyText(p); return (gt === NONE) ? null : gt.toLowerCase(); }
    return p[k];
  }

  function sorted(rows) {
    var k = state.sort, dir = state.dir === "asc" ? 1 : -1;
    return rows.slice().sort(function (a, b) {
      var va = val(a, k), vb = val(b, k);
      var na = va == null || va === "", nb = vb == null || vb === "";
      if (na && nb) return a.name.localeCompare(b.name);
      if (na) return 1;
      if (nb) return -1;
      if (TEXT[k]) {
        var c = String(va).localeCompare(String(vb), "en", { sensitivity: "base" });
        if (c) return c * dir;
      } else {
        if (va < vb) return -1 * dir;
        if (va > vb) return 1 * dir;
      }
      return a.name.localeCompare(b.name);
    });
  }

  var COLS = [
    ["name", "Player"],
    ["team", "Team"],
    ["agent", "Agent"],
    ["agency", "Agency"],
    ["pos", "Pos"],
    ["status", "Status"],
    ["capHit", "2026 cap hit"],
    ["baseSalary", "2026 base salary"],
    ["cash", "2026 cash"],
    ["totalValue", "Total value"],
    ["guaranteed", "Total guaranteed"],
    ["apy", "Avg per year"],
    ["years", "Contract yrs"],
    ["fa", "Free agency"]
  ];

  function renderTotals(rows) {
    var cap = rows.reduce(function (s, p) { return s + (p.capHit || 0); }, 0);
    var cash = rows.reduce(function (s, p) { return s + (p.cash || 0); }, 0);
    var top = rows.slice().sort(function (a, b) { return b.capHit - a.capHit; })[0];
    var cards = [
      ["Players shown", rows.length.toLocaleString("en-US"), "of " + data.players.length.toLocaleString("en-US") + " under contract"],
      ["2026 cap hits", money(cap), "sum of players shown"],
      ["2026 cash", money(cash), "sum of players shown"],
      ["Highest cap hit", top ? money(top.capHit) : "&mdash;", top ? top.name + " (" + top.team + ")" : ""]
    ];
    $("sal-totals").innerHTML = cards.map(function (c) {
      return '<div class="dt-total"><span class="dt-total-label">' + esc(c[0]) + '</span><strong>' + c[1] + '</strong><span class="dt-total-sub">' + esc(c[2]) + "</span></div>";
    }).join("");
  }

  function renderTable(rows) {
    var wrap = $("sal-table-wrap");
    if (!rows.length) {
      wrap.innerHTML = '<p class="ps-state">No players match these filters.</p>';
      $("sal-more").hidden = true;
      return;
    }
    var visible = rows.slice(0, state.shown);
    var head = COLS.map(function (c) {
      var isSorted = state.sort === c[0];
      var aria = isSorted ? (state.dir === "asc" ? "ascending" : "descending") : "none";
      var ind = isSorted ? (state.dir === "asc" ? "&#9650;" : "&#9660;") : "&#8597;";
      var num = !TEXT[c[0]] || c[0] === "fa";
      return '<th scope="col"' + (isSorted ? ' class="ps-sorted' + (num ? " dt-num" : "") + '"' : (num ? ' class="dt-num"' : "")) + ' aria-sort="' + aria + '">' +
        '<button type="button" class="ps-sort" data-sort="' + c[0] + '">' + esc(c[1]) + ' <span class="ps-sort-ind" aria-hidden="true">' + ind + "</span></button></th>";
    }).join("");
    var body = visible.map(function (p) {
      var fa = p.faYear ? p.faYear + (p.faType ? ' <span class="dt-pos">' + esc(p.faType) + "</span>" : "") : "&mdash;";
      return "<tr>" +
        '<td class="dt-name"><a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer"><strong>' + esc(p.name) + "</strong></a>" + (p.note ? '<span class="dt-note">' + esc(p.note) + "</span>" : "") + "</td>" +
        '<td title="' + esc(teamName(p.team)) + '">' + esc(p.team) + "</td>" +
        '<td class="sal-agent">' + (agentText(p) === NONE ? '<span class="sal-none">Not listed</span>' : esc(agentText(p))) + "</td>" +
        '<td class="sal-agent">' + (agencyText(p) === NONE ? '<span class="sal-none">Not listed</span>' : esc(agencyText(p))) + "</td>" +
        "<td>" + esc(p.pos) + "</td>" +
        '<td class="dt-nowrap">' + esc(statusShort(p.status)) + "</td>" +
        '<td class="dt-num sal-cap">' + money(p.capHit) + "</td>" +
        '<td class="dt-num">' + money(p.baseSalary) + "</td>" +
        '<td class="dt-num">' + money(p.cash) + "</td>" +
        '<td class="dt-num">' + money(p.totalValue) + "</td>" +
        '<td class="dt-num">' + money(p.guaranteed) + "</td>" +
        '<td class="dt-num">' + money(p.apy) + "</td>" +
        '<td class="dt-num">' + (p.years == null ? "&mdash;" : p.years) + "</td>" +
        '<td class="dt-num dt-nowrap">' + fa + "</td>" +
        "</tr>";
    }).join("");
    wrap.innerHTML = '<table class="ps-table dt-table sal-table"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table>";
    var more = $("sal-more");
    more.hidden = rows.length <= state.shown;
    $("sal-more-btn").textContent = "Show more players (" + Math.min(PAGE, rows.length - state.shown) + " more)";
  }

  function render() {
    var rows = sorted(filtered());
    renderTotals(rows);
    renderTable(rows);
    $("sal-summary").innerHTML = "Showing <strong>" + Math.min(state.shown, rows.length) + "</strong> of <strong>" + rows.length + "</strong> matching players. Select a column heading to sort.";
  }

  function topList(id, key) {
    var rows = data.players.slice().sort(function (a, b) { return b[key] - a[key] || a.name.localeCompare(b.name); }).slice(0, 10);
    $(id).innerHTML = rows.map(function (p) {
      return '<li><span class="sal-top-name"><a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">' + esc(p.name) + '</a> <span class="dt-pos">' + esc(p.pos) + " &middot; " + esc(p.team) + '</span></span><strong>' + money(p[key]) + "</strong></li>";
    }).join("");
  }

  var TEAM_COLS = [
    ["team", "Team"],
    ["players", "Players"],
    ["cap", "2026 cap hits"],
    ["cash", "2026 cash"],
    ["active", "Active roster cap hits"],
    ["top", "Highest-paid (cap hit)"]
  ];

  function teamRows() {
    var map = {};
    data.players.forEach(function (p) {
      var m = map[p.team] || (map[p.team] = { team: p.team, players: 0, cap: 0, cash: 0, active: 0, top: null });
      m.players++;
      m.cap += p.capHit || 0;
      m.cash += p.cash || 0;
      if (p.status === "Active Roster") m.active += p.capHit || 0;
      if (!m.top || p.capHit > m.top.capHit) m.top = p;
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    var k = teamSort.key, dir = teamSort.dir === "asc" ? 1 : -1;
    list.sort(function (a, b) {
      var va = k === "team" ? teamName(a.team) : (k === "top" ? a.top.capHit : a[k]);
      var vb = k === "team" ? teamName(b.team) : (k === "top" ? b.top.capHit : b[k]);
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return teamName(a.team).localeCompare(teamName(b.team));
    });
    return list;
  }

  function renderTeams() {
    var rows = teamRows();
    var head = TEAM_COLS.map(function (c) {
      var isSorted = teamSort.key === c[0];
      var aria = isSorted ? (teamSort.dir === "asc" ? "ascending" : "descending") : "none";
      var ind = isSorted ? (teamSort.dir === "asc" ? "&#9650;" : "&#9660;") : "&#8597;";
      var num = c[0] !== "team" && c[0] !== "top";
      return '<th scope="col"' + (isSorted ? ' class="ps-sorted' + (num ? " dt-num" : "") + '"' : (num ? ' class="dt-num"' : "")) + ' aria-sort="' + aria + '">' +
        '<button type="button" class="ps-sort" data-tsort="' + c[0] + '">' + esc(c[1]) + ' <span class="ps-sort-ind" aria-hidden="true">' + ind + "</span></button></th>";
    }).join("");
    var tot = { players: 0, cap: 0, cash: 0, active: 0 };
    var body = rows.map(function (m) {
      tot.players += m.players; tot.cap += m.cap; tot.cash += m.cash; tot.active += m.active;
      return '<tr><td><button type="button" class="dt-cat-btn" data-team="' + esc(m.team) + '">' + esc(teamName(m.team)) + "</button></td>" +
        '<td class="dt-num">' + m.players + '</td><td class="dt-num">' + money(m.cap) + '</td><td class="dt-num">' + money(m.cash) + '</td><td class="dt-num">' + money(m.active) + "</td>" +
        "<td>" + esc(m.top.name) + " (" + moneyShort(m.top.capHit) + ")</td></tr>";
    }).join("");
    var foot = '<tr class="sal-total-row"><td><strong>All teams</strong></td><td class="dt-num"><strong>' + tot.players.toLocaleString("en-US") + '</strong></td><td class="dt-num"><strong>' + money(tot.cap) + '</strong></td><td class="dt-num"><strong>' + money(tot.cash) + '</strong></td><td class="dt-num"><strong>' + money(tot.active) + "</strong></td><td></td></tr>";
    $("sal-teams").innerHTML = '<table class="ps-table dt-table sal-table" id="sal-teams-table"><thead><tr>' + head + "</tr></thead><tbody>" + body + foot + "</tbody></table>";
  }

  function fillSelects() {
    var teams = {}, pos = {};
    data.players.forEach(function (p) { teams[p.team] = 1; pos[p.pos] = 1; });
    $("sal-team").innerHTML = '<option value="">All teams</option>' + Object.keys(teams).sort(function (a, b) { return teamName(a).localeCompare(teamName(b)); }).map(function (t) {
      return '<option value="' + esc(t) + '">' + esc(teamName(t)) + "</option>";
    }).join("");
    $("sal-position").innerHTML = '<option value="">All positions</option>' + Object.keys(pos).sort().map(function (c) {
      return '<option value="' + esc(c) + '">' + esc(c) + "</option>";
    }).join("");
    var ag = {}, special = { __self: 0, __noagency: 0, __none: 0 };
    data.players.forEach(function (p) {
      var k = agencyKey(p);
      if (k.indexOf("__") === 0) special[k]++;
      else ag[k] = (ag[k] || 0) + 1;
    });
    var opts = Object.keys(ag).sort(function (a, b) { return a.localeCompare(b, "en", { sensitivity: "base" }); }).map(function (a) {
      return '<option value="' + esc(a) + '">' + esc(a) + " (" + ag[a] + ")</option>";
    });
    if (special.__noagency) opts.push('<option value="__noagency">Agency not listed, agent named (' + special.__noagency + ")</option>");
    if (special.__self) opts.push('<option value="__self">Self-represented (' + special.__self + ")</option>");
    if (special.__none) opts.push('<option value="__none">Not listed (' + special.__none + ")</option>");
    $("sal-agency").innerHTML = '<option value="">All agencies</option>' + opts.join("");
  }

  function agencyRows() {
    var map = {};
    data.players.forEach(function (p) {
      if (!p.agentListed || p.selfRepped || !p.agency) return;
      var m = map[p.agency] || (map[p.agency] = { agency: p.agency, clients: 0, value: 0, cap: 0 });
      m.clients++;
      m.value += p.totalValue || 0;
      m.cap += p.capHit || 0;
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    var k = agencySort.key, dir = agencySort.dir === "asc" ? 1 : -1;
    list.sort(function (a, b) {
      if (k === "agency") {
        var c = a.agency.localeCompare(b.agency, "en", { sensitivity: "base" });
        return c * dir || b.value - a.value;
      }
      return (a[k] - b[k]) * dir || b.value - a.value || a.agency.localeCompare(b.agency);
    });
    return list;
  }

  var AGENCY_COLS = [
    ["agency", "Agency"],
    ["clients", "Clients"],
    ["value", "Total contract value"],
    ["cap", "Total 2026 cap hit"]
  ];

  function renderAgencies() {
    var rows = agencyRows();
    var head = '<th scope="col" class="dt-num">#</th>' + AGENCY_COLS.map(function (c) {
      var isSorted = agencySort.key === c[0];
      var aria = isSorted ? (agencySort.dir === "asc" ? "ascending" : "descending") : "none";
      var ind = isSorted ? (agencySort.dir === "asc" ? "&#9650;" : "&#9660;") : "&#8597;";
      return '<th scope="col"' + (isSorted ? ' class="ps-sorted' + (c[0] === "agency" ? "" : " dt-num") + '"' : (c[0] === "agency" ? "" : ' class="dt-num"')) + ' aria-sort="' + aria + '">' +
        '<button type="button" class="ps-sort" data-asort="' + c[0] + '">' + esc(c[1]) + ' <span class="ps-sort-ind" aria-hidden="true">' + ind + "</span></button></th>";
    }).join("");
    var shown = rows.slice(0, agencyShown);
    var body = shown.map(function (m, i) {
      return '<tr><td class="dt-num">' + (i + 1) + '</td><td><button type="button" class="sal-agency-btn" data-agency="' + esc(m.agency) + '">' + esc(m.agency) + "</button></td>" +
        '<td class="dt-num">' + m.clients + '</td><td class="dt-num">' + money(m.value) + '</td><td class="dt-num">' + money(m.cap) + "</td></tr>";
    }).join("");
    $("sal-agencies").innerHTML = '<table class="ps-table dt-table sal-table" id="sal-agencies-table"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table>";
    var more = $("sal-agencies-more");
    more.hidden = rows.length <= agencyShown;
    $("sal-agencies-more-btn").textContent = "Show all " + rows.length + " agencies";
    var listed = data.players.filter(function (p) { return p.agentListed; }).length;
    var self = data.players.filter(function (p) { return p.selfRepped; }).length;
    var noag = data.players.filter(function (p) { return p.agentListed && !p.selfRepped && !p.agency; }).length;
    $("sal-agencies-note").textContent = rows.length + " agencies are listed. " + listed.toLocaleString("en-US") + " of " + data.players.length.toLocaleString("en-US") +
      " players have representation listed; " + self + " are self-represented and " + noag + " have a named agent but no agency listed, so they are not counted in any agency row. Select an agency to filter the player table.";
  }

  function bind() {
    $("sal-search").addEventListener("input", function (ev) { state.q = ev.target.value; state.shown = PAGE; render(); });
    $("sal-team").addEventListener("change", function (ev) { state.team = ev.target.value; state.shown = PAGE; render(); });
    $("sal-position").addEventListener("change", function (ev) { state.pos = ev.target.value; state.shown = PAGE; render(); });
    $("sal-status").addEventListener("change", function (ev) { state.status = ev.target.value; state.shown = PAGE; render(); });
    $("sal-agency").addEventListener("change", function (ev) { state.agency = ev.target.value; state.shown = PAGE; render(); });
    $("sal-reset").addEventListener("click", function () {
      state.q = ""; state.team = ""; state.pos = ""; state.status = ""; state.agency = ""; state.shown = PAGE;
      $("sal-search").value = ""; $("sal-team").value = ""; $("sal-position").value = ""; $("sal-status").value = ""; $("sal-agency").value = "";
      render();
    });
    $("sal-more-btn").addEventListener("click", function () { state.shown += PAGE; render(); });
    $("sal-all-btn").addEventListener("click", function () { state.shown = Infinity; render(); });
    $("sal-table-wrap").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-sort]");
      if (!btn) return;
      var k = btn.getAttribute("data-sort");
      if (state.sort === k) state.dir = state.dir === "asc" ? "desc" : "asc";
      else { state.sort = k; state.dir = TEXT[k] ? "asc" : "desc"; }
      render();
      var again = $("sal-table-wrap").querySelector('[data-sort="' + k + '"]');
      if (again) again.focus();
    });
    $("sal-teams").addEventListener("click", function (ev) {
      var s = ev.target.closest("[data-tsort]");
      if (s) {
        var k = s.getAttribute("data-tsort");
        if (teamSort.key === k) teamSort.dir = teamSort.dir === "asc" ? "desc" : "asc";
        else { teamSort.key = k; teamSort.dir = k === "team" ? "asc" : "desc"; }
        renderTeams();
        var again = $("sal-teams").querySelector('[data-tsort="' + k + '"]');
        if (again) again.focus();
        return;
      }
      var t = ev.target.closest("[data-team]");
      if (!t) return;
      state.team = t.getAttribute("data-team");
      $("sal-team").value = state.team;
      state.shown = PAGE;
      render();
      $("sal-table-title").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("sal-filters").addEventListener("submit", function (ev) { ev.preventDefault(); });
    $("sal-agencies").addEventListener("click", function (ev) {
      var s = ev.target.closest("[data-asort]");
      if (s) {
        var k = s.getAttribute("data-asort");
        if (agencySort.key === k) agencySort.dir = agencySort.dir === "asc" ? "desc" : "asc";
        else { agencySort.key = k; agencySort.dir = k === "agency" ? "asc" : "desc"; }
        renderAgencies();
        var again = $("sal-agencies").querySelector('[data-asort="' + k + '"]');
        if (again) again.focus();
        return;
      }
      var a = ev.target.closest("button[data-agency]");
      if (!a) return;
      state.agency = a.getAttribute("data-agency");
      $("sal-agency").value = state.agency;
      state.shown = PAGE;
      render();
      $("sal-table-title").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("sal-agencies-more-btn").addEventListener("click", function () { agencyShown = Infinity; renderAgencies(); });
  }

  fetch("data/player-salaries-2026.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (json) {
      data = json;
      var st = data.coverage.byStatus || {};
      var reserve = data.players.filter(function (p) { return statusGroup(p.status) === "reserve"; }).length;
      $("sal-updated").textContent = "Last updated " + fmtDate(data.updated) + " · " + data.players.length.toLocaleString("en-US") + " players under contract for 2026";
      var withAgent = data.players.filter(function (p) { return p.agentListed; }).length;
      $("sal-agent-coverage").textContent = "Agents: " + withAgent.toLocaleString("en-US") + " of " + data.players.length.toLocaleString("en-US") + " players have an agent or agency listed, from Spotrac. The other " + (data.players.length - withAgent).toLocaleString("en-US") + " show \"Not listed\" because Spotrac has no agent for them or the match could not be confirmed.";
      $("sal-coverage").textContent = "Coverage: all " + data.players.length.toLocaleString("en-US") + " players Over The Cap lists under contract for 2026 across all 32 teams: " + (st["Active Roster"] || 0).toLocaleString("en-US") + " on active rosters, " + reserve.toLocaleString("en-US") + " on injured reserve or other reserve lists, and " + (st["Practice Squad"] || 0).toLocaleString("en-US") + " on practice squads.";
      fillSelects();
      topList("sal-top-cap", "capHit");
      topList("sal-top-apy", "apy");
      bind();
      render();
      renderTeams();
      renderAgencies();
      $("sal-table-wrap").setAttribute("aria-busy", "false");
      $("sal-agencies").setAttribute("aria-busy", "false");
    })
    .catch(function (err) {
      $("sal-table-wrap").innerHTML = '<p class="ps-state">The salary data could not be loaded. Please try again later.</p>';
      $("sal-table-wrap").setAttribute("aria-busy", "false");
      if (window.console) console.error(err);
    });
})();
