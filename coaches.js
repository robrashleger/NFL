/* PFU Coach & league-office pay: loads data/coach-salaries-2026.json. */
(function () {
  "use strict";
  var state = { q: "", show: "", sort: "salary", dir: "desc" };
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

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return data.coaches.filter(function (c) {
      if (state.show === "reported" && c.salary == null) return false;
      if (state.show === "unreported" && c.salary != null) return false;
      if (q && [c.coach, c.team, c.teamName, c.agent || "", c.agency || ""].join(" ").toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }

  var COLS = [
    ["coach", "Head coach"],
    ["team", "Team"],
    ["since", "Head coach since"],
    ["salary", "Reported annual salary"],
    ["contract", "Contract (as reported)"],
    ["source", "Source"],
    ["agent", "Agent (as reported)"],
    ["agency", "Agency"]
  ];

  function agentSortVal(c, k) {
    if (!c.agentReported) return null;
    if (k === "agent") return c.agent === "Not named" ? null : c.agent;
    return c.agency || null;
  }

  function sorted(rows) {
    var k = state.sort, dir = state.dir === "asc" ? 1 : -1;
    return rows.slice().sort(function (a, b) {
      var va, vb;
      if (k === "salary" || k === "since") { va = a[k]; vb = b[k]; }
      else if (k === "team") { va = a.teamName.toLowerCase(); vb = b.teamName.toLowerCase(); }
      else if (k === "agent" || k === "agency") { va = agentSortVal(a, k); vb = agentSortVal(b, k); }
      else { va = String(a[k] || "").toLowerCase(); vb = String(b[k] || "").toLowerCase(); }
      var na = va == null || va === "", nb = vb == null || vb === "";
      if (na && nb) return a.coach.localeCompare(b.coach);
      if (na) return 1;
      if (nb) return -1;
      if (typeof va === "string") {
        var c = va.localeCompare(vb, "en", { sensitivity: "base" });
        if (c) return c * dir;
      } else {
        if (va < vb) return -1 * dir;
        if (va > vb) return 1 * dir;
      }
      return a.coach.localeCompare(b.coach);
    });
  }

  function renderTotals() {
    var rep = data.coaches.filter(function (c) { return c.salary != null; });
    var top = rep.slice().sort(function (a, b) { return b.salary - a.salary; })[0];
    var avg = rep.reduce(function (s, c) { return s + c.salary; }, 0) / (rep.length || 1);
    var cards = [
      ["Head coaches", String(data.coaches.length), "all 32 teams"],
      ["Salary reported", String(rep.length), (data.coaches.length - rep.length) + " not publicly reported"],
      ["Highest reported", top ? money(top.salary) : "&mdash;", top ? top.coach + " (" + top.team + ")" : ""],
      ["Average of reported", money(Math.round(avg)), "reported figures only"]
    ];
    $("co-totals").innerHTML = cards.map(function (c) {
      return '<div class="dt-total"><span class="dt-total-label">' + esc(c[0]) + '</span><strong>' + esc(c[1]) + '</strong><span class="dt-total-sub">' + esc(c[2]) + "</span></div>";
    }).join("");
  }

  function agentCell(c) {
    if (!c.agentReported) return '<span class="co-unreported">Not publicly reported</span>';
    var name = c.agent === "Not named" ? '<span class="co-unreported">Agent not named</span>' : '<span class="co-reported">' + esc(c.agent) + "</span>";
    var src = c.agentSourceUrl ? '<span class="co-agent-src"><a href="' + esc(c.agentSourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(c.agentSource) + "</a></span>" : "";
    var note = c.agentNote ? '<span class="dt-note">' + esc(c.agentNote) + "</span>" : "";
    return name + src + note;
  }

  function render() {
    var rows = sorted(filtered());
    var wrap = $("co-table-wrap");
    $("co-summary").innerHTML = "Showing <strong>" + rows.length + "</strong> of <strong>" + data.coaches.length + "</strong> head coaches.";
    if (!rows.length) { wrap.innerHTML = '<p class="ps-state">No coaches match this search.</p>'; return; }
    var head = COLS.map(function (c) {
      var isSorted = state.sort === c[0];
      var aria = isSorted ? (state.dir === "asc" ? "ascending" : "descending") : "none";
      var ind = isSorted ? (state.dir === "asc" ? "&#9650;" : "&#9660;") : "&#8597;";
      var num = c[0] === "salary" || c[0] === "since";
      return '<th scope="col"' + (isSorted ? ' class="ps-sorted' + (num ? " dt-num" : "") + '"' : (num ? ' class="dt-num"' : "")) + ' aria-sort="' + aria + '">' +
        '<button type="button" class="ps-sort" data-sort="' + c[0] + '">' + esc(c[1]) + ' <span class="ps-sort-ind" aria-hidden="true">' + ind + "</span></button></th>";
    }).join("");
    var body = rows.map(function (c) {
      var sal = c.salary == null ? '<span class="co-unreported">Not publicly reported</span>' : '<span class="co-reported">' + esc(c.salaryLabel) + "</span>";
      var src = c.sourceUrl ? '<a href="' + esc(c.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(c.source) + "</a>" : "&mdash;";
      var note = c.note ? '<span class="dt-note">' + esc(c.note) + "</span>" : "";
      return "<tr>" +
        '<td class="dt-name"><strong>' + esc(c.coach) + "</strong></td>" +
        '<td title="' + esc(c.teamName) + '">' + esc(c.teamName) + "</td>" +
        '<td class="dt-num">' + esc(c.since) + "</td>" +
        '<td class="dt-num co-sal">' + sal + note + "</td>" +
        "<td>" + (c.contract ? esc(c.contract) : '<span class="co-unreported">Not reported</span>') + "</td>" +
        '<td class="co-src">' + src + "</td>" +
        '<td class="co-agent">' + agentCell(c) + "</td>" +
        "<td>" + (c.agentReported ? (c.agency ? esc(c.agency) : '<span class="co-unreported">Not reported</span>') : '<span class="co-unreported">Not publicly reported</span>') + "</td>" +
        "</tr>";
    }).join("");
    wrap.innerHTML = '<table class="ps-table dt-table co-table"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table>";
  }

  function renderGoodell() {
    var g = data.goodell;
    $("co-goodell-note").textContent = g.currentNote;
    var rows = g.figures.map(function (f) {
      var extra = f.extraUrl ? ' <a href="' + esc(f.extraUrl) + '" target="_blank" rel="noopener noreferrer">OutKick</a>' : "";
      return "<tr><td>" + esc(f.period) + '</td><td class="dt-nowrap"><strong>' + esc(f.label) + "</strong></td><td>" + esc(f.detail) + '</td><td><a href="' + esc(f.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(f.source) + "</a>" + extra + "</td></tr>";
    }).join("");
    $("co-goodell").innerHTML = '<table class="ps-table dt-table co-table"><thead><tr><th scope="col">Period</th><th scope="col">Compensation</th><th scope="col">Details</th><th scope="col">Source</th></tr></thead><tbody>' + rows + "</tbody></table>";
  }

  function bind() {
    $("co-search").addEventListener("input", function (ev) { state.q = ev.target.value; render(); });
    $("co-show").addEventListener("change", function (ev) { state.show = ev.target.value; render(); });
    $("co-reset").addEventListener("click", function () { state.q = ""; state.show = ""; $("co-search").value = ""; $("co-show").value = ""; render(); });
    $("co-filters").addEventListener("submit", function (ev) { ev.preventDefault(); });
    $("co-table-wrap").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-sort]");
      if (!btn) return;
      var k = btn.getAttribute("data-sort");
      if (state.sort === k) state.dir = state.dir === "asc" ? "desc" : "asc";
      else { state.sort = k; state.dir = (k === "salary" || k === "since") ? "desc" : "asc"; }
      render();
      var again = $("co-table-wrap").querySelector('[data-sort="' + k + '"]');
      if (again) again.focus();
    });
  }

  fetch("data/coach-salaries-2026.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (json) {
      data = json;
      var rep = data.coaches.filter(function (c) { return c.salary != null; }).length;
      $("co-updated").textContent = "Last updated " + fmtDate(data.updated) + " · " + rep + " of " + data.coaches.length + " head coaches have a reported salary";
      renderTotals();
      renderGoodell();
      bind();
      render();
      $("co-table-wrap").setAttribute("aria-busy", "false");
    })
    .catch(function (err) {
      $("co-table-wrap").innerHTML = '<p class="ps-state">The coach salary data could not be loaded. Please try again later.</p>';
      $("co-table-wrap").setAttribute("aria-busy", "false");
      if (window.console) console.error(err);
    });
})();
