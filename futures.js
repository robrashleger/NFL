/* PFU Futures & Awards page: renders data/futures.json (built by scripts/fetch_futures.py). */
(function () {
  "use strict";

  var TOP = { championship: 8, award: 5 };
  var TOP_BY_MARKET = { afc_champion: 6, nfc_champion: 6 };
  var BOOK_NAMES = {
    draftkings: "DraftKings", fanduel: "FanDuel", betmgm: "BetMGM", williamhill_us: "Caesars",
    fanatics: "Fanatics", betrivers: "BetRivers", espnbet: "ESPN Bet", hardrockbet: "Hard Rock Bet",
    ballybet: "Bally Bet", betparx: "betPARX"
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fmtTime(iso) {
    if (!iso) return "Not available";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "Not available";
    try {
      return d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " CT";
    } catch (e) {
      return d.toLocaleString("en-US");
    }
  }

  var TEAM_SHORT = {
    ARI: "Cardinals", ATL: "Falcons", BAL: "Ravens", BUF: "Bills", CAR: "Panthers", CHI: "Bears", CIN: "Bengals",
    CLE: "Browns", DAL: "Cowboys", DEN: "Broncos", DET: "Lions", GB: "Packers", HOU: "Texans", IND: "Colts",
    JAX: "Jaguars", KC: "Chiefs", LV: "Raiders", LAC: "Chargers", LAR: "Rams", MIA: "Dolphins", MIN: "Vikings",
    NE: "Patriots", NO: "Saints", NYG: "Giants", NYJ: "Jets", PHI: "Eagles", PIT: "Steelers", SF: "49ers",
    SEA: "Seahawks", TB: "Buccaneers", TEN: "Titans", WSH: "Commanders"
  };

  function nameCell(r, m) {
    if (m.kind === "team" && TEAM_SHORT[r.key]) {
      return '<span class="fx-full">' + esc(r.name) + '</span><span class="fx-short">' + esc(TEAM_SHORT[r.key]) + "</span>";
    }
    return esc(r.name);
  }

  function pct(v) {
    if (v == null || isNaN(v)) return '<span class="fx-na" title="Not listed by this source">&ndash;</span>';
    if (v > 0 && v < 1) return "&lt;1%";
    return (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "") + "%";
  }

  function odds(v) {
    if (v == null) return "";
    return (v > 0 ? "+" : "") + v;
  }

  function renderSources(data) {
    var s = data.sources || {};
    var books = data.books || {};
    var bookList = (data.book_order || Object.keys(books)).map(function (k) { return (books[k] && books[k].name) || BOOK_NAMES[k] || k; });
    var items = [
      { key: "kalshi", label: "Kalshi", sub: "Prediction market" },
      { key: "polymarket", label: "Polymarket", sub: "Prediction market" },
      { key: "sportsbooks", label: "Sportsbooks", sub: bookList.length ? bookList.join(", ") + " (Super Bowl only)" : "Licensed U.S. books" }
    ];
    var html = items.map(function (it) {
      var src = s[it.key] || {};
      var stale = src.stale ? ' <span class="fx-stale">Last good data; latest refresh failed</span>' : "";
      return '<div class="fx-source"><span class="fx-source-name">' + esc(it.label) + '</span>' +
        '<span class="fx-source-sub">' + esc(it.sub) + '</span>' +
        '<span class="fx-source-time">Updated ' + esc(fmtTime(src.updated_at)) + stale + "</span></div>";
    }).join("");
    document.getElementById("fx-sources").innerHTML = html;
  }

  function renderMarket(m, data) {
    var hasBooks = !!(m.available && m.available.sportsbooks);
    var rows = m.rows || [];
    var top = TOP_BY_MARKET[m.key] || TOP[m.group] || 6;
    var nameHead = m.kind === "team" ? "Team" : (m.key === "coty" ? "Coach" : "Player");
    var head = '<tr><th scope="col" class="fx-rank">#</th><th scope="col" class="fx-name">' + nameHead + "</th>" +
      '<th scope="col" class="fx-num">Kalshi</th><th scope="col" class="fx-num"><span class="fx-h-full">Polymarket</span><abbr class="fx-h-abbr" title="Polymarket">Poly</abbr></th>' +
      (hasBooks ? '<th scope="col" class="fx-num">Books<span class="fx-th-sub">avg implied</span></th>' : "") +
      '<th scope="col" class="fx-num fx-cons"><span class="fx-h-full">Consensus</span><abbr class="fx-h-abbr" title="Consensus">Cons.</abbr></th></tr>';

    var body = rows.map(function (r, i) {
      var books = r.books;
      var bookCells = "";
      if (hasBooks) {
        if (books) {
          var detail = Object.keys(books.prices || {}).map(function (k) {
            return ((data.books[k] && data.books[k].name) || BOOK_NAMES[k] || k) + " " + odds(books.prices[k]);
          }).join(", ");
          bookCells = '<td class="fx-num fx-books" title="' + esc(detail) + '"><span class="fx-avg">' + pct(books.avg_prob) + '</span><span class="fx-best"><span class="fx-odds">' + esc(odds(books.best_odds)) + '</span> <span class="fx-book">' +
            esc((data.books[books.best_book] && data.books[books.best_book].name) || BOOK_NAMES[books.best_book] || books.best_book) + "</span></span></td>";
        } else {
          bookCells = '<td class="fx-num">' + pct(null) + "</td>";
        }
      }
      return '<tr' + (i >= top ? ' class="fx-extra" hidden' : "") + '><td class="fx-rank">' + (i + 1) + "</td>" +
        '<th scope="row" class="fx-name">' + nameCell(r, m) + "</th>" +
        '<td class="fx-num">' + pct(r.kalshi ? r.kalshi.prob : null) + "</td>" +
        '<td class="fx-num">' + pct(r.polymarket ? r.polymarket.prob : null) + "</td>" +
        bookCells +
        '<td class="fx-num fx-cons">' + pct(r.consensus) + "</td></tr>";
    }).join("");

    var more = rows.length > top
      ? '<div class="fx-more"><button type="button" class="fx-more-btn" aria-expanded="false">Show more (' + (rows.length - top) + " more)</button></div>"
      : "";
    var note = hasBooks
      ? '<p class="fx-card-note">Book % includes the vig.</p>'
      : "";
    var stale = m.stale || {};
    var upd = m.updated || {};
    if (stale.kalshi || stale.polymarket) {
      var which = [stale.kalshi ? "Kalshi (from " + fmtTime(upd.kalshi) + ")" : "", stale.polymarket ? "Polymarket (from " + fmtTime(upd.polymarket) + ")" : ""].filter(Boolean).join(" and ");
      note += '<p class="fx-card-note fx-stale">Latest ' + esc(which) + ' refresh failed; showing the last good prices.</p>';
    }

    return '<article class="fx-card' + (hasBooks ? " fx-card-books" : "") + '" aria-labelledby="fx-' + esc(m.key) + '-title">' +
      '<h3 class="fx-card-title" id="fx-' + esc(m.key) + '-title">' + esc(m.label) + "</h3>" +
      note +
      '<div class="fx-table-wrap" tabindex="0" role="region" aria-label="' + esc(m.label) + ' odds comparison">' +
      '<table class="fx-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>" +
      more + "</article>";
  }

  function wireMore(root) {
    Array.prototype.forEach.call(root.querySelectorAll(".fx-more-btn"), function (btn) {
      btn.addEventListener("click", function () {
        var card = btn.closest(".fx-card");
        var open = btn.getAttribute("aria-expanded") === "true";
        Array.prototype.forEach.call(card.querySelectorAll(".fx-extra"), function (tr) { tr.hidden = open; });
        btn.setAttribute("aria-expanded", open ? "false" : "true");
        btn.textContent = open ? "Show more (" + card.querySelectorAll(".fx-extra").length + " more)" : "Show fewer";
      });
    });
  }

  function fail(msg) {
    ["fx-championship", "fx-awards"].forEach(function (id) {
      document.getElementById(id).innerHTML = '<p class="ps-state">' + esc(msg) + "</p>";
    });
    document.getElementById("fx-sources").innerHTML = "";
  }

  fetch("data/futures.json", { cache: "no-cache" })
    .then(function (res) { if (!res.ok) throw new Error("HTTP " + res.status); return res.json(); })
    .then(function (data) {
      renderSources(data);
      var champ = document.getElementById("fx-championship");
      var awards = document.getElementById("fx-awards");
      var markets = data.markets || [];
      champ.innerHTML = markets.filter(function (m) { return m.group === "championship"; }).map(function (m) { return renderMarket(m, data); }).join("");
      awards.innerHTML = markets.filter(function (m) { return m.group === "award"; }).map(function (m) { return renderMarket(m, data); }).join("");
      wireMore(champ);
      wireMore(awards);
    })
    .catch(function () { fail("Futures data could not be loaded right now. Please try again later."); });
})();
