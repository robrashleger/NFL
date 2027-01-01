/* Advanced stats page (advanced.html) - nflverse aggregates from data/nflverse/ */
(function () {
  "use strict";

  var VIEWS = {
    teams: { label: "Team Tiers", nameLabel: "Team", player: false },
    qb: { label: "Quarterbacks", nameLabel: "Quarterback", player: true },
    rec: { label: "Receivers", nameLabel: "Receiver", player: true },
    rush: { label: "Rushers", nameLabel: "Rusher", player: true }
  };

  var COLS = {
    teams: [
      { key: "off_epa_rank", label: "Off Rk", title: "Offense EPA/play rank", asc: true },
      { key: "off_epa", label: "Off EPA/Play", title: "Offense EPA per play", fmt: "epa", desc: true },
      { key: "off_success", label: "Off SR%", title: "Offense success rate", fmt: "pct", desc: true },
      { key: "off_pass_epa", label: "Pass EPA", title: "Offense EPA per dropback", fmt: "epa", desc: true },
      { key: "off_rush_epa", label: "Rush EPA", title: "Offense EPA per designed run", fmt: "epa", desc: true },
      { key: "plays", label: "Plays", title: "Offensive plays", desc: true },
      { key: "def_epa_rank", label: "Def Rk", title: "Defense EPA/play rank", asc: true },
      { key: "def_epa", label: "Def EPA/Play", title: "Defense EPA per play allowed (lower is better)", fmt: "epa", asc: true },
      { key: "def_success", label: "Def SR%", title: "Success rate allowed (lower is better)", fmt: "pct", asc: true },
      { key: "def_pass_epa", label: "Def Pass EPA", title: "EPA per dropback allowed", fmt: "epa", asc: true },
      { key: "def_rush_epa", label: "Def Rush EPA", title: "EPA per designed run allowed", fmt: "epa", asc: true }
    ],
    qb: [
      { key: "team", label: "Team", text: true },
      { key: "dropbacks", label: "Dropbacks", desc: true },
      { key: "epa", label: "EPA/Play", title: "EPA per dropback", fmt: "epa", desc: true },
      { key: "cpoe", label: "CPOE", title: "Completion percentage over expected", fmt: "signed1", desc: true },
      { key: "success", label: "SR%", title: "Success rate", fmt: "pct", desc: true },
      { key: "adot", label: "aDOT", title: "Average depth of target (yards)", fmt: "num1", desc: true },
      { key: "sacks", label: "Sacks", desc: false }
    ],
    rec: [
      { key: "team", label: "Team", text: true },
      { key: "pos", label: "Pos", text: true },
      { key: "games", label: "G", title: "Games", desc: true },
      { key: "targets", label: "Tgt", title: "Targets", desc: true },
      { key: "rec", label: "Rec", title: "Receptions", desc: true },
      { key: "yards", label: "Yds", title: "Receiving yards", desc: true },
      { key: "td", label: "TD", title: "Receiving touchdowns", desc: true },
      { key: "air_yards", label: "Air Yds", title: "Receiving air yards", desc: true },
      { key: "yac", label: "YAC", title: "Yards after catch", desc: true },
      { key: "adot", label: "aDOT", title: "Average depth of target", fmt: "num1", desc: true },
      { key: "target_share", label: "Tgt%", title: "Target share", fmt: "pct", desc: true },
      { key: "air_yards_share", label: "AY%", title: "Air yards share", fmt: "pct", desc: true },
      { key: "wopr", label: "WOPR", title: "Weighted Opportunity Rating", fmt: "num3", desc: true }
    ],
    rush: [
      { key: "team", label: "Team", text: true },
      { key: "pos", label: "Pos", text: true },
      { key: "carries", label: "Carries", desc: true },
      { key: "yards", label: "Yds", title: "Rushing yards", desc: true },
      { key: "epa", label: "EPA/Rush", title: "EPA per carry", fmt: "epa", desc: true },
      { key: "success", label: "SR%", title: "Success rate", fmt: "pct", desc: true }
    ]
  };

  var DEFAULT_SORT = { teams: "off_epa", qb: "epa", rec: "wopr", rush: "epa" };
  var PAGE = 50;

  var state = { view: "teams", team: "", pos: "", q: "", sort: "off_epa", dir: "desc", limit: PAGE };
  var data = null;
  var meta = null;

  var $ = function (id) { return document.getElementById(id); };
  var tabsEl = $("adv-tabs");
  var wrap = $("adv-table-wrap");
  var summary = $("adv-summary");
  var more = $("adv-more");

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fmt(v, kind) {
    if (v == null || v === "" || (typeof v === "number" && isNaN(v))) return "\u2013";
    if (kind === "epa") return (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v).toFixed(3);
    if (kind === "signed1") return (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v).toFixed(1);
    if (kind === "pct") return v.toFixed(1) + "%";
    if (kind === "num1") return v.toFixed(1);
    if (kind === "num3") return v.toFixed(3);
    if (typeof v === "number") return v.toLocaleString("en-US");
    return esc(v);
  }

  function logo(espn, size) {
    if (!espn) return "";
    return '<img class="ps-logo" src="https://a.espncdn.com/i/teamlogos/nfl/500/' + esc(espn.toLowerCase()) + '.png" alt="" width="' + size + '" height="' + size + '" loading="lazy" decoding="async" />';
  }

  function rows() {
    if (state.view === "teams") return data.teams;
    if (state.view === "qb") return data.qbs;
    if (state.view === "rec") return data.receivers;
    return data.rushers;
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return rows().filter(function (r) {
      if (state.team && r.team !== state.team) return false;
      if (state.pos && state.view !== "teams" && state.view !== "qb" && r.pos !== state.pos) return false;
      if (q && VIEWS[state.view].player && String(r.name).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }

  function sorted(list) {
    var key = state.sort;
    var dir = state.dir === "asc" ? 1 : -1;
    var col = COLS[state.view].filter(function (c) { return c.key === key; })[0];
    var text = (col && col.text) || key === "name";
    return list.slice().sort(function (a, b) {
      var av = key === "name" ? (state.view === "teams" ? a.name : a.name) : a[key];
      var bv = key === "name" ? b.name : b[key];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (text) return dir * String(av).localeCompare(String(bv));
      if (av === bv) return String(a.name).localeCompare(String(b.name));
      return dir * (av - bv);
    });
  }

  function readHash() {
    var p = new URLSearchParams(location.search);
    var v = p.get("view");
    if (v && VIEWS[v]) state.view = v;
    state.team = p.get("team") || "";
    state.pos = p.get("pos") || "";
    state.q = p.get("q") || "";
    var s = p.get("sort");
    var keys = COLS[state.view].map(function (c) { return c.key; }).concat(["name"]);
    state.sort = s && keys.indexOf(s) !== -1 ? s : DEFAULT_SORT[state.view];
    var d = p.get("dir");
    if (d === "asc" || d === "desc") state.dir = d;
    else state.dir = defaultDir(state.sort);
  }

  function defaultDir(key) {
    if (key === "name") return "asc";
    var col = COLS[state.view].filter(function (c) { return c.key === key; })[0];
    if (!col) return "desc";
    if (col.text) return "asc";
    return col.asc ? "asc" : "desc";
  }

  function writeUrl() {
    var p = new URLSearchParams();
    if (state.view !== "teams") p.set("view", state.view);
    if (state.team) p.set("team", state.team);
    if (state.pos && (state.view === "rec" || state.view === "rush")) p.set("pos", state.pos);
    if (state.q && VIEWS[state.view].player) p.set("q", state.q);
    if (state.sort !== DEFAULT_SORT[state.view]) p.set("sort", state.sort);
    if (state.dir !== defaultDir(state.sort)) p.set("dir", state.dir);
    var qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  }

  function renderTabs() {
    Array.prototype.forEach.call(tabsEl.querySelectorAll("[role=tab]"), function (b) {
      var on = b.dataset.view === state.view;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    });
    $("adv-view").setAttribute("aria-labelledby", "adv-tab-" + state.view);
    $("adv-chart-block").hidden = state.view !== "teams";
    $("adv-search-wrap").hidden = !VIEWS[state.view].player;
    $("adv-pos-wrap").hidden = !(state.view === "rec" || state.view === "rush");
  }

  function fillFilters() {
    var teams = data.teams.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var sel = $("adv-team");
    sel.innerHTML = '<option value="">All teams</option>' + teams.map(function (t) {
      return '<option value="' + esc(t.team) + '">' + esc(t.name) + "</option>";
    }).join("");
    if (state.team && !teams.some(function (t) { return t.team === state.team; })) state.team = "";
    sel.value = state.team;
    $("adv-search").value = state.q;
    fillPositions();
  }

  function fillPositions() {
    var sel = $("adv-pos");
    if (state.view !== "rec" && state.view !== "rush") return;
    var set = {};
    rows().forEach(function (r) { if (r.pos) set[r.pos] = true; });
    var list = Object.keys(set).sort();
    if (state.pos && list.indexOf(state.pos) === -1) state.pos = "";
    sel.innerHTML = '<option value="">All positions</option>' + list.map(function (p) {
      return '<option value="' + esc(p) + '">' + esc(p) + "</option>";
    }).join("");
    sel.value = state.pos;
  }

  function nameCell(r) {
    if (state.view === "teams") {
      return '<span class="ps-team-cell">' + logo(r.espn, 22) + "<span>" + esc(r.name) + "</span></span>";
    }
    return esc(r.name);
  }

  function renderTable() {
    var list = sorted(filtered());
    var cols = COLS[state.view];
    var shown = state.view === "teams" ? list : list.slice(0, state.limit);
    var v = VIEWS[state.view];

    if (!list.length) {
      wrap.innerHTML = '<p class="ps-state">No ' + (v.player ? "players" : "teams") + " match these filters.</p>";
      wrap.setAttribute("aria-busy", "false");
      more.hidden = true;
      summary.textContent = "";
      return;
    }

    function th(key, label, title, cls) {
      var on = state.sort === key;
      var ind = on ? (state.dir === "asc" ? "\u25B2" : "\u25BC") : "\u25BC";
      return '<th scope="col" class="' + cls + (on ? " ps-sorted" : "") + '" aria-sort="' + (on ? (state.dir === "asc" ? "ascending" : "descending") : "none") + '"' + (title ? ' title="' + esc(title) + '"' : "") + '>' +
        '<button type="button" class="ps-sort" data-sort="' + esc(key) + '">' + esc(label) + ' <span class="ps-sort-ind" aria-hidden="true">' + ind + "</span></button></th>";
    }

    var html = '<table class="ps-table adv-table"><thead><tr><th scope="col" class="ps-rank">#</th>';
    html += th("name", v.nameLabel, "", "ps-player");
    cols.forEach(function (c) { html += th(c.key, c.label, c.title || "", ""); });
    html += "</tr></thead><tbody>";
    shown.forEach(function (r, i) {
      html += '<tr><td class="ps-rank">' + (i + 1) + '</td><th scope="row" class="ps-player">' + nameCell(r) + "</th>";
      cols.forEach(function (c) {
        var on = state.sort === c.key ? " ps-sorted" : "";
        if (c.key === "team") {
          html += '<td class="' + on.trim() + '"><span class="ps-team-cell">' + logo(r.espn, 20) + "<span>" + esc(r.team) + "</span></span></td>";
        } else {
          html += '<td class="' + on.trim() + '">' + fmt(r[c.key], c.fmt) + "</td>";
        }
      });
      html += "</tr>";
    });
    html += "</tbody></table>";
    wrap.innerHTML = html;
    wrap.setAttribute("aria-busy", "false");
    wrap.setAttribute("aria-label", v.label + " advanced stats table");

    var noun = v.player ? (list.length === 1 ? "player" : "players") : (list.length === 1 ? "team" : "teams");
    summary.innerHTML = "Showing <strong>" + shown.length + "</strong> of <strong>" + list.length + "</strong> " + noun +
      (state.view === "teams" ? "" : " (regular season)");

    if (state.view !== "teams" && list.length > shown.length) {
      more.hidden = false;
      $("adv-more-btn").textContent = "Show " + Math.min(PAGE, list.length - shown.length) + " more";
    } else {
      more.hidden = true;
    }

    var th = meta && meta.thresholds ? meta.thresholds : {};
    var note = "";
    if (state.view === "qb") note = "Minimum " + th.qb_min_dropbacks + " dropbacks. Dropbacks include pass attempts, sacks and scrambles.";
    if (state.view === "rec") note = "Minimum " + th.receiver_min_targets + " targets. Team shown is the player's most recent team; shares count only games played for each team.";
    if (state.view === "rush") note = "Minimum " + th.rusher_min_carries + " carries, including quarterback scrambles.";
    if (state.view === "teams") note = "Off Rk: 1 = highest offensive EPA per play. Def Rk: 1 = lowest EPA per play allowed.";
    $("adv-threshold").textContent = note;
  }

  /* ---------- Scatter chart ---------- */
  function renderChart() {
    var el = $("adv-chart");
    var teams = data.teams;
    if (!teams.length) { el.innerHTML = ""; return; }
    var W = 760, H = 560;
    var m = { top: 28, right: 26, bottom: 58, left: 64 };
    var iw = W - m.left - m.right, ih = H - m.top - m.bottom;

    var xs = teams.map(function (t) { return t.off_epa; });
    var ys = teams.map(function (t) { return t.def_epa; });
    var avgX = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length;
    var avgY = ys.reduce(function (a, b) { return a + b; }, 0) / ys.length;
    function bounds(arr, avg) {
      var lo = Math.min.apply(null, arr), hi = Math.max.apply(null, arr);
      var span = Math.max(hi - avg, avg - lo) * 1.18 || 0.1;
      return [avg - span, avg + span];
    }
    var xb = bounds(xs, avgX), yb = bounds(ys, avgY);
    function sx(v) { return m.left + (v - xb[0]) / (xb[1] - xb[0]) * iw; }
    // invert: lower defensive EPA (better) is higher on the chart
    function sy(v) { return m.top + (v - yb[0]) / (yb[1] - yb[0]) * ih; }

    function ticks(b) {
      var span = b[1] - b[0];
      var step = span > 0.6 ? 0.1 : 0.05;
      var out = [];
      var start = Math.ceil(b[0] / step) * step;
      for (var v = start; v <= b[1] + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
      return out;
    }
    function tickLabel(v) {
      if (Math.abs(v) < 1e-9) return "0.00";
      return (v > 0 ? "+" : "\u2212") + Math.abs(v).toFixed(2);
    }

    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-labelledby="adv-chart-title adv-chart-desc" class="adv-svg">';
    s += '<title id="adv-chart-title">Team offense vs defense EPA per play</title>';
    s += '<desc id="adv-chart-desc">Scatter plot of all 32 teams. The same values are listed in the table below.</desc>';
    // quadrant shading
    var ax = sx(avgX), ay = sy(avgY);
    s += '<rect x="' + ax + '" y="' + m.top + '" width="' + (m.left + iw - ax) + '" height="' + (ay - m.top) + '" class="adv-q-best" />';
    s += '<rect x="' + m.left + '" y="' + ay + '" width="' + (ax - m.left) + '" height="' + (m.top + ih - ay) + '" class="adv-q-worst" />';
    s += '<rect x="' + m.left + '" y="' + m.top + '" width="' + iw + '" height="' + ih + '" class="adv-plot-border" />';

    ticks(xb).forEach(function (v) {
      var x = sx(v);
      s += '<line x1="' + x + '" y1="' + m.top + '" x2="' + x + '" y2="' + (m.top + ih) + '" class="adv-grid" />';
      s += '<text x="' + x + '" y="' + (m.top + ih + 20) + '" class="adv-tick" text-anchor="middle">' + tickLabel(v) + "</text>";
    });
    ticks(yb).forEach(function (v) {
      var y = sy(v);
      s += '<line x1="' + m.left + '" y1="' + y + '" x2="' + (m.left + iw) + '" y2="' + y + '" class="adv-grid" />';
      s += '<text x="' + (m.left - 8) + '" y="' + (y + 4) + '" class="adv-tick" text-anchor="end">' + tickLabel(v) + "</text>";
    });
    s += '<line x1="' + ax + '" y1="' + m.top + '" x2="' + ax + '" y2="' + (m.top + ih) + '" class="adv-avg" />';
    s += '<line x1="' + m.left + '" y1="' + ay + '" x2="' + (m.left + iw) + '" y2="' + ay + '" class="adv-avg" />';

    s += '<text x="' + (m.left + iw / 2) + '" y="' + (H - 14) + '" class="adv-axis-label" text-anchor="middle">Offense EPA per play \u2192</text>';
    s += '<text transform="translate(18 ' + (m.top + ih / 2) + ') rotate(-90)" class="adv-axis-label" text-anchor="middle">\u2190 Defense EPA per play allowed</text>';

    var ql = 'class="adv-quad-label"';
    s += '<text x="' + (m.left + iw - 8) + '" y="' + (m.top + 18) + '" text-anchor="end" ' + ql + ">Elite</text>";
    s += '<text x="' + (m.left + 8) + '" y="' + (m.top + 18) + '" text-anchor="start" ' + ql + ">Defense carries</text>";
    s += '<text x="' + (m.left + iw - 8) + '" y="' + (m.top + ih - 10) + '" text-anchor="end" ' + ql + ">Offense carries</text>";
    s += '<text x="' + (m.left + 8) + '" y="' + (m.top + ih - 10) + '" text-anchor="start" ' + ql + ">Struggling</text>";

    // logos, with simple label offsets; logos are 30px
    var size = 30;
    teams.forEach(function (t) {
      var x = sx(t.off_epa), y = sy(t.def_epa);
      var tip = t.name + ": offense " + fmt(t.off_epa, "epa") + " EPA/play (#" + t.off_epa_rank + "), defense " + fmt(t.def_epa, "epa") + " (#" + t.def_epa_rank + ")";
      s += '<g class="adv-pt"><title>' + esc(tip) + "</title>";
      s += '<image href="https://a.espncdn.com/i/teamlogos/nfl/500/' + esc(t.espn.toLowerCase()) + '.png" x="' + (x - size / 2) + '" y="' + (y - size / 2) + '" width="' + size + '" height="' + size + '" />';
      s += '<text x="' + x + '" y="' + (y + size / 2 + 10) + '" text-anchor="middle" class="adv-pt-label">' + esc(t.team) + "</text>";
      s += "</g>";
    });
    s += "</svg>";
    el.innerHTML = s;
  }

  function renderAll() {
    renderTabs();
    renderTable();
    writeUrl();
  }

  function setView(v) {
    if (!VIEWS[v] || v === state.view) return;
    state.view = v;
    state.sort = DEFAULT_SORT[v];
    state.dir = defaultDir(state.sort);
    state.limit = PAGE;
    state.pos = "";
    if (!VIEWS[v].player) state.q = "";
    fillPositions();
    renderAll();
  }

  tabsEl.addEventListener("click", function (e) {
    var b = e.target.closest("[role=tab]");
    if (b) setView(b.dataset.view);
  });
  tabsEl.addEventListener("keydown", function (e) {
    var order = ["teams", "qb", "rec", "rush"];
    var i = order.indexOf(state.view);
    var n = null;
    if (e.key === "ArrowRight") n = order[(i + 1) % order.length];
    if (e.key === "ArrowLeft") n = order[(i + order.length - 1) % order.length];
    if (e.key === "Home") n = order[0];
    if (e.key === "End") n = order[order.length - 1];
    if (n) {
      e.preventDefault();
      setView(n);
      $("adv-tab-" + n).focus();
    }
  });

  wrap.addEventListener("click", function (e) {
    var b = e.target.closest(".ps-sort");
    if (!b) return;
    var key = b.dataset.sort;
    if (state.sort === key) state.dir = state.dir === "asc" ? "desc" : "asc";
    else { state.sort = key; state.dir = defaultDir(key); }
    renderTable();
    writeUrl();
    var again = wrap.querySelector('.ps-sort[data-sort="' + key + '"]');
    if (again) again.focus();
  });

  $("adv-team").addEventListener("change", function (e) { state.team = e.target.value; state.limit = PAGE; renderTable(); writeUrl(); });
  $("adv-pos").addEventListener("change", function (e) { state.pos = e.target.value; state.limit = PAGE; renderTable(); writeUrl(); });
  $("adv-search").addEventListener("input", function (e) { state.q = e.target.value; state.limit = PAGE; renderTable(); writeUrl(); });
  $("adv-filters").addEventListener("submit", function (e) { e.preventDefault(); });
  $("adv-reset").addEventListener("click", function () {
    state.team = ""; state.pos = ""; state.q = ""; state.limit = PAGE;
    state.sort = DEFAULT_SORT[state.view]; state.dir = defaultDir(state.sort);
    $("adv-team").value = ""; $("adv-pos").value = ""; $("adv-search").value = "";
    renderTable(); writeUrl();
  });
  $("adv-more-btn").addEventListener("click", function () { state.limit += PAGE; renderTable(); });
  $("adv-all-btn").addEventListener("click", function () { state.limit = Infinity; renderTable(); });

  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " " + r.status);
      return r.json();
    });
  }

  function fail() {
    wrap.innerHTML = '<p class="ps-state ps-state-error">Advanced stats could not be loaded right now. <button type="button" class="ps-retry" id="adv-retry">Try again</button></p>';
    wrap.setAttribute("aria-busy", "false");
    $("adv-updated").textContent = "Data unavailable";
    var b = $("adv-retry");
    if (b) b.addEventListener("click", load);
  }

  function load() {
    wrap.innerHTML = '<p class="ps-state">Loading advanced stats\u2026</p>';
    wrap.setAttribute("aria-busy", "true");
    Promise.all([
      getJSON("data/nflverse/meta.json"),
      getJSON("data/nflverse/team_epa.json"),
      getJSON("data/nflverse/qb_epa.json"),
      getJSON("data/nflverse/player_advanced.json")
    ]).then(function (res) {
      meta = res[0];
      data = {
        teams: res[1].teams || [],
        qbs: res[2].qbs || [],
        receivers: res[3].receivers || [],
        rushers: res[3].rushers || []
      };
      var when = "";
      var stamp = meta.pbp_updated_at || meta.generated_at;
      if (stamp) {
        var d = new Date(stamp);
        if (!isNaN(d)) when = " \u00b7 nflverse updated " + d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
      }
      $("adv-updated").textContent = meta.season + " regular season, through Week " + meta.through_week + when;
      var credit = $("adv-credit");
      credit.innerHTML = 'Data: <a href="https://github.com/nflverse/nflverse-data" target="_blank" rel="noopener">nflverse</a> (updated nightly), through Week ' + esc(meta.through_week) +
        '. nflverse data is licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC-BY 4.0</a>. Aggregated by Pro Football Uncensored.';
      readHash();
      fillFilters();
      renderChart();
      renderAll();
    }).catch(function (err) {
      console.error(err);
      fail();
    });
  }

  readHash();
  load();
})();
