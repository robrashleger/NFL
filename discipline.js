/* PFU Discipline Tracker: loads data/discipline-2026.json and renders comparisons, totals, and a sortable table. */
(function () {
  "use strict";

  var PAGE = 50;
  var state = { q: "", team: "", category: "", type: "", sort: "date", dir: "desc", shown: PAGE };
  var data = null;

  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return "$" + Number(n).toLocaleString("en-US"); }
  function fmtDate(iso) {
    var p = iso.split("-");
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  }
  function teamName(t) { return (data.teams && data.teams[t]) || t; }
  function penaltyText(e) {
    if (e.type === "suspension") return "Suspension: " + e.suspension;
    return money(e.amount);
  }
  function penaltyValue(e) {
    // Suspensions sort above any fine, ordered by games.
    if (e.type === "suspension") return 10000000 + (e.games == null ? 99 : e.games) * 1000;
    return e.amount || 0;
  }
  function isRescinded(e) { return e.appeal === "Rescinded"; }
  function isReduced(e) { return typeof e.finalAmount === "number" && !isRescinded(e); }
  function standingAmount(e) { return isReduced(e) ? e.finalAmount : (e.amount || 0); }
  function isPlayer(e) { return !e.role || e.role === "Player"; }

  function byId(id) {
    for (var i = 0; i < data.entries.length; i++) if (data.entries[i].id === id) return data.entries[i];
    return null;
  }
  function byName(n) {
    return data.entries.filter(function (e) { return e.name === n; });
  }

  function sideCard(e, label) {
    if (!e) return "";
    return '<div class="dt-side">' +
      '<p class="dt-side-label">' + esc(label || (isPlayer(e) ? e.pos : e.role)) + "</p>" +
      '<p class="dt-side-name">' + esc(e.name) + ' <span class="dt-side-team">' + esc(e.team) + "</span></p>" +
      '<p class="dt-side-penalty">' + esc(penaltyText(e)) + "</p>" +
      '<p class="dt-side-infraction">' + esc(e.infraction) + "</p>" +
      '<p class="dt-side-meta">' + esc(fmtDate(e.date)) + (e.week ? " &middot; Week " + e.week : "") +
      ' &middot; <a href="' + esc(e.source) + '" target="_blank" rel="noopener noreferrer">' + esc(e.sourceName.split(":")[0]) + "</a></p>" +
      "</div>";
  }

  function idSide(ids) {
    var list = ids.map(byId).filter(Boolean);
    if (!list.length) return "";
    if (list.length === 1) return sideCard(list[0]);
    var total = list.reduce(function (s, e) { return s + (e.amount || 0); }, 0);
    var clone = Object.assign({}, list[0], {
      amount: total,
      infraction: list.length + " fines: " + list.map(function (e) { return money(e.amount) + " (" + e.infraction.toLowerCase() + ")"; }).join(" + "),
    });
    return sideCard(clone);
  }

  function renderComparisons() {
    var html = (data.comparisons || []).map(function (c) {
      var sides = [];
      if (c.left && c.right) sides = [sideCard(byId(c.left)), sideCard(byId(c.right))];
      else if (c.ids) sides = c.ids.map(idSide);
      sides = sides.filter(Boolean);
      return '<article class="dt-compare">' +
        '<h3 class="dt-compare-title">' + esc(c.title) + "</h3>" +
        '<div class="dt-sides dt-sides-' + sides.length + '">' + sides.join('<div class="dt-vs" aria-hidden="true">vs</div>') + "</div>" +
        '<p class="dt-compare-text">' + esc(c.text) + "</p>" +
        "</article>";
    }).join("");
    $("dt-compare").innerHTML = html || '<p class="ps-state">No comparisons available.</p>';
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return data.entries.filter(function (e) {
      if (state.team && e.team !== state.team) return false;
      if (state.category && e.category !== state.category) return false;
      if (state.type && e.type !== state.type) return false;
      if (q) {
        var hay = [e.name, e.team, teamName(e.team), e.category, e.infraction, e.opponent, e.role].join(" ").toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function sorted(rows) {
    var k = state.sort, dir = state.dir === "asc" ? 1 : -1;
    return rows.slice().sort(function (a, b) {
      var va, vb;
      if (k === "penalty") { va = penaltyValue(a); vb = penaltyValue(b); }
      else if (k === "week") { va = a.week || 0; vb = b.week || 0; }
      else { va = String(a[k] || "").toLowerCase(); vb = String(b[k] || "").toLowerCase(); }
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
  }

  function renderTotals(rows) {
    var fines = rows.filter(function (e) { return e.type === "fine" && isPlayer(e); });
    var active = fines.filter(function (e) { return !isRescinded(e); });
    var rescinded = fines.filter(isRescinded);
    var reduced = fines.filter(isReduced);
    var susp = rows.filter(function (e) { return e.type === "suspension" && isPlayer(e); });
    var otherSusp = rows.filter(function (e) { return e.type === "suspension" && !isPlayer(e); });
    var others = rows.filter(function (e) { return e.type === "fine" && !isPlayer(e); });
    var total = active.reduce(function (s, e) { return s + standingAmount(e); }, 0);
    var rescTotal = rescinded.reduce(function (s, e) { return s + e.amount; }, 0);
    var cards = [
      ["Entries shown", rows.length.toLocaleString("en-US"), "of " + data.entries.length.toLocaleString("en-US") + " tracked"],
      ["Player fines", fines.length.toLocaleString("en-US"), money(total) + " standing after appeals"],
      ["Player suspensions", susp.length.toLocaleString("en-US"), "regular season" + (otherSusp.length ? " (+" + otherSusp.length + " owner)" : "")],
      ["Rescinded on appeal", rescinded.length.toLocaleString("en-US"), money(rescTotal) + " withdrawn"],
    ];
    if (reduced.length) cards.push(["Reduced on appeal", reduced.length.toLocaleString("en-US"), money(reduced.reduce(function (s, e) { return s + (e.amount - e.finalAmount); }, 0)) + " cut"]);
    if (others.length) cards.push(["Coach, team & owner fines", others.length.toLocaleString("en-US"), money(others.reduce(function (s, e) { return s + e.amount; }, 0)) + " reported"]);
    $("dt-totals").innerHTML = cards.map(function (c) {
      return '<div class="dt-total"><span class="dt-total-label">' + esc(c[0]) + '</span><strong>' + esc(c[1]) + '</strong><span class="dt-total-sub">' + esc(c[2]) + "</span></div>";
    }).join("");
  }

  function renderCategories(rows) {
    var map = {};
    rows.forEach(function (e) {
      var c = map[e.category] || (map[e.category] = { category: e.category, fines: 0, amount: 0, rescinded: 0, suspensions: 0 });
      if (e.type === "suspension") c.suspensions++;
      else if (isPlayer(e)) {
        c.fines++;
        if (isRescinded(e)) c.rescinded++; else c.amount += standingAmount(e);
      } else { c.fines++; }
    });
    var list = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.amount - a.amount || (b.fines + b.suspensions) - (a.fines + a.suspensions); });
    var html = '<table class="ps-table dt-table"><thead><tr><th scope="col">Category</th><th scope="col" class="dt-num">Fines</th><th scope="col" class="dt-num">Total fined</th><th scope="col" class="dt-num">Rescinded</th><th scope="col" class="dt-num">Suspensions</th></tr></thead><tbody>' +
      list.map(function (c) {
        return '<tr><td><button type="button" class="dt-cat-btn" data-cat="' + esc(c.category) + '">' + esc(c.category) + "</button></td>" +
          '<td class="dt-num">' + c.fines + '</td><td class="dt-num">' + money(c.amount) + '</td><td class="dt-num">' + c.rescinded + '</td><td class="dt-num">' + c.suspensions + "</td></tr>";
      }).join("") + "</tbody></table>";
    $("dt-cats").innerHTML = html;
  }

  var COLS = [
    ["date", "Date"],
    ["week", "Week"],
    ["name", "Player"],
    ["team", "Team"],
    ["category", "Category"],
    ["penalty", "Fine / suspension"],
    ["flagged", "Flagged in game?"],
    ["appeal", "Appeal"],
    ["source", "Source"],
  ];

  function renderTable(rows) {
    var wrap = $("dt-table-wrap");
    if (!rows.length) {
      wrap.innerHTML = '<p class="ps-state">No entries match these filters.</p>';
      $("dt-more").hidden = true;
      return;
    }
    var visible = rows.slice(0, state.shown);
    var head = COLS.map(function (c) {
      var sortable = c[0] !== "source";
      var isSorted = state.sort === c[0];
      var aria = isSorted ? (state.dir === "asc" ? "ascending" : "descending") : "none";
      var ind = isSorted ? (state.dir === "asc" ? "&#9650;" : "&#9660;") : "&#8597;";
      return '<th scope="col"' + (isSorted ? ' class="ps-sorted"' : "") + (sortable ? ' aria-sort="' + aria + '"' : "") + ">" +
        (sortable ? '<button type="button" class="ps-sort" data-sort="' + c[0] + '">' + esc(c[1]) + ' <span class="ps-sort-ind" aria-hidden="true">' + ind + "</span></button>" : esc(c[1])) +
        "</th>";
    }).join("");
    var body = visible.map(function (e) {
      var extra = (e.extraSources || []).map(function (s) {
        return ' <a class="dt-src-extra" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s.name) + '">+</a>';
      }).join("");
      var note = e.note ? '<span class="dt-note">' + esc(e.note) + "</span>" : "";
      var appealCls = isRescinded(e) ? " dt-rescinded" : "";
      return '<tr' + (isRescinded(e) ? ' class="dt-row-rescinded"' : "") + ">" +
        '<td class="dt-nowrap">' + esc(fmtDate(e.date)) + "</td>" +
        '<td class="dt-num">' + (e.week || "") + "</td>" +
        '<td class="dt-name"><strong>' + esc(e.name) + "</strong>" + (!isPlayer(e) ? ' <span class="dt-role">' + esc(e.role) + "</span>" : (e.pos ? ' <span class="dt-pos">' + esc(e.pos) + "</span>" : "")) + note + "</td>" +
        '<td title="' + esc(teamName(e.team)) + '">' + esc(e.team) + "</td>" +
        "<td>" + esc(e.category) + (e.infraction && e.infraction !== e.category ? '<span class="dt-infraction">' + esc(e.infraction) + (e.opponent ? " vs " + esc(e.opponent) : "") + "</span>" : (e.opponent ? '<span class="dt-infraction">vs ' + esc(e.opponent) + "</span>" : "")) + "</td>" +
        '<td class="dt-penalty' + (e.type === "suspension" ? " dt-susp" : "") + '">' + esc(penaltyText(e)) + (isReduced(e) ? '<span class="dt-infraction">Reduced to ' + money(e.finalAmount) + " on appeal</span>" : "") + "</td>" +
        "<td>" + esc(e.flagged) + "</td>" +
        '<td class="' + appealCls.trim() + '">' + esc(e.appeal) + "</td>" +
        '<td class="dt-nowrap"><a href="' + esc(e.source) + '" target="_blank" rel="noopener noreferrer">' + esc(e.sourceName.split(":")[0]) + "</a>" + extra + "</td>" +
        "</tr>";
    }).join("");
    wrap.innerHTML = '<table class="ps-table dt-table"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table>";
    var more = $("dt-more");
    more.hidden = rows.length <= state.shown;
    $("dt-more-btn").textContent = "Show more rows (" + Math.min(PAGE, rows.length - state.shown) + " more)";
  }

  function render() {
    var rows = sorted(filtered());
    renderTotals(rows);
    renderCategories(rows);
    renderTable(rows);
    $("dt-summary").innerHTML = "Showing <strong>" + Math.min(state.shown, rows.length) + "</strong> of <strong>" + rows.length + "</strong> matching entries. Select a column heading to sort.";
  }

  function fillSelects() {
    var teams = {};
    var cats = {};
    data.entries.forEach(function (e) { teams[e.team] = 1; cats[e.category] = 1; });
    $("dt-team").innerHTML = '<option value="">All teams</option>' + Object.keys(teams).sort(function (a, b) { return teamName(a).localeCompare(teamName(b)); }).map(function (t) {
      return '<option value="' + esc(t) + '">' + esc(teamName(t)) + "</option>";
    }).join("");
    $("dt-category").innerHTML = '<option value="">All categories</option>' + Object.keys(cats).sort().map(function (c) {
      return '<option value="' + esc(c) + '">' + esc(c) + "</option>";
    }).join("");
  }

  function renderSchedule() {
    var s = data.fineSchedule;
    if (!s) return;
    $("dt-schedule").innerHTML = '<table class="ps-table dt-table"><thead><tr><th scope="col">Violation</th><th scope="col" class="dt-num">First offense</th><th scope="col" class="dt-num">Second offense</th></tr></thead><tbody>' +
      s.rows.map(function (r) { return "<tr><td>" + esc(r[0]) + '</td><td class="dt-num">' + esc(r[1]) + '</td><td class="dt-num">' + esc(r[2]) + "</td></tr>"; }).join("") +
      '</tbody></table><p class="ps-note">Source: <a href="' + esc(s.source) + '" target="_blank" rel="noopener noreferrer">' + esc(s.sourceName) + "</a>.</p>";
  }

  function bind() {
    $("dt-search").addEventListener("input", function (ev) { state.q = ev.target.value; state.shown = PAGE; render(); });
    $("dt-team").addEventListener("change", function (ev) { state.team = ev.target.value; state.shown = PAGE; render(); });
    $("dt-category").addEventListener("change", function (ev) { state.category = ev.target.value; state.shown = PAGE; render(); });
    $("dt-type").addEventListener("change", function (ev) { state.type = ev.target.value; state.shown = PAGE; render(); });
    $("dt-reset").addEventListener("click", function () {
      state.q = ""; state.team = ""; state.category = ""; state.type = ""; state.shown = PAGE;
      $("dt-search").value = ""; $("dt-team").value = ""; $("dt-category").value = ""; $("dt-type").value = "";
      render();
    });
    $("dt-more-btn").addEventListener("click", function () { state.shown += PAGE; render(); });
    $("dt-all-btn").addEventListener("click", function () { state.shown = Infinity; render(); });
    $("dt-table-wrap").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-sort]");
      if (!btn) return;
      var k = btn.getAttribute("data-sort");
      if (state.sort === k) state.dir = state.dir === "asc" ? "desc" : "asc";
      else { state.sort = k; state.dir = (k === "name" || k === "team" || k === "category" || k === "flagged" || k === "appeal") ? "asc" : "desc"; }
      render();
      var again = $("dt-table-wrap").querySelector('[data-sort="' + k + '"]');
      if (again) again.focus();
    });
    $("dt-cats").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-cat]");
      if (!btn) return;
      state.category = btn.getAttribute("data-cat");
      $("dt-category").value = state.category;
      state.shown = PAGE;
      render();
      $("dt-table-title").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("dt-filters").addEventListener("submit", function (ev) { ev.preventDefault(); });
  }

  fetch("data/discipline-2026.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (json) {
      data = json;
      $("dt-updated").textContent = "Last updated " + fmtDate(data.updated) + " · " + data.entries.length + " entries from the 2026 regular season";
      fillSelects();
      renderComparisons();
      renderSchedule();
      bind();
      render();
      $("dt-table-wrap").setAttribute("aria-busy", "false");
    })
    .catch(function (err) {
      $("dt-table-wrap").innerHTML = '<p class="ps-state">The discipline data could not be loaded. Please try again later.</p>';
      $("dt-table-wrap").setAttribute("aria-busy", "false");
      $("dt-compare").innerHTML = "";
      if (window.console) console.error(err);
    });
})();
