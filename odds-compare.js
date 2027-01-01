// Best lines across sportsbooks, from data/odds.json (built by scripts/fetch_odds.py
// in GitHub Actions; the Odds API key never reaches the browser).
(function () {
  const ODDS_URL = "data/odds.json";
  const STALE_MS = 24 * 60 * 60 * 1000;
  // Sportsbooks that have an affiliate card on sportsbooks.html. Their CTAs are
  // still "#" placeholders; data-affiliate marks them so real links are easy to swap in.
  const AFFILIATES = {
    draftkings: "DraftKings",
    fanduel: "FanDuel",
    betmgm: "BetMGM",
    williamhill_us: "Caesars Sportsbook",
    fanatics: "Fanatics Sportsbook",
  };
  // State-licensed US sportsbooks only. Keep in sync with scripts/fetch_odds.py.
  const BOOK_ORDER = ["draftkings", "fanduel", "betmgm", "williamhill_us", "fanatics", "betrivers", "espnbet", "hardrockbet", "ballybet", "betparx"];
  const ALLOWED_BOOKMAKERS = new Set(BOOK_ORDER);
  const TEAM_ABBR = {
    "arizona cardinals": "ARI", "atlanta falcons": "ATL", "baltimore ravens": "BAL", "buffalo bills": "BUF",
    "carolina panthers": "CAR", "chicago bears": "CHI", "cincinnati bengals": "CIN", "cleveland browns": "CLE",
    "dallas cowboys": "DAL", "denver broncos": "DEN", "detroit lions": "DET", "green bay packers": "GB",
    "houston texans": "HOU", "indianapolis colts": "IND", "jacksonville jaguars": "JAX", "kansas city chiefs": "KC",
    "las vegas raiders": "LV", "los angeles chargers": "LAC", "los angeles rams": "LAR", "miami dolphins": "MIA",
    "minnesota vikings": "MIN", "new england patriots": "NE", "new orleans saints": "NO", "new york giants": "NYG",
    "new york jets": "NYJ", "philadelphia eagles": "PHI", "pittsburgh steelers": "PIT", "san francisco 49ers": "SF",
    "seattle seahawks": "SEA", "tampa bay buccaneers": "TB", "tennessee titans": "TEN", "washington commanders": "WSH",
  };

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => x != null) : []);
  const licensedBooks = (game) => arr(game?.bookmakers).filter((b) => ALLOWED_BOOKMAKERS.has(b.key));
  let promise = null;
  let state = { status: "loading" }; // loading | ready | error

  function load() {
    if (!promise) {
      promise = fetch(ODDS_URL, { cache: "no-cache" })
        .then((res) => {
          if (!res.ok) throw new Error("odds.json " + res.status);
          return res.json();
        })
        .then((data) => {
          // Filter older data too, so only licensed sportsbooks are used.
          data = { ...data, games: arr(data?.games).map((g) => ({ ...g, bookmakers: licensedBooks(g) })) };
          state = { status: "ready", data };
          return state;
        })
        .catch((err) => {
          console.warn("Sportsbook odds unavailable:", err);
          state = { status: "error" };
          return state;
        });
    }
    return promise;
  }

  function abbrOf(name, stored) {
    if (stored) return String(stored).toUpperCase();
    return TEAM_ABBR[String(name || "").toLowerCase()] || String(name || "");
  }

  function isStale(data) {
    const t = Date.parse(data?.fetched_at || "");
    return !Number.isFinite(t) || Date.now() - t > STALE_MS;
  }

  // Find the odds game for an ESPN event: by stored ESPN id first, then by team
  // abbreviations + kickoff within 36 hours.
  function findGame(espnId, info) {
    if (state.status !== "ready") return null;
    const games = arr(state.data.games);
    const byId = games.find((g) => g.espn_id && String(g.espn_id) === String(espnId));
    if (byId) return byId;
    if (!info) return null;
    const kickoff = Date.parse(info.date || "");
    return games.find((g) => {
      if (abbrOf(g.home_team, g.home_abbr) !== info.home || abbrOf(g.away_team, g.away_abbr) !== info.away) return false;
      const start = Date.parse(g.commence_time || "");
      return !Number.isFinite(kickoff) || !Number.isFinite(start) || Math.abs(start - kickoff) <= 36 * 3600 * 1000;
    }) || null;
  }

  function decimal(price) {
    const p = Number(price);
    if (!Number.isFinite(p) || p === 0) return null;
    return p > 0 ? 1 + p / 100 : 1 + 100 / Math.abs(p);
  }

  function fmtPrice(price) {
    if (price == null || price === "") return "";
    const p = Number(price);
    if (!Number.isFinite(p)) return "";
    return p > 0 ? "+" + p : String(p);
  }

  function fmtPoint(point, signed) {
    if (point == null || point === "") return "";
    const n = Number(point);
    if (!Number.isFinite(n)) return "";
    if (!signed) return String(n);
    if (n === 0) return "PK";
    return (n > 0 ? "+" : "") + n;
  }

  function fmtCT(value) {
    const ms = Date.parse(value || "");
    if (!Number.isFinite(ms)) return "";
    return new Intl.DateTimeFormat("en-US", {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago",
    }).format(new Date(ms)) + " CT";
  }

  // Column definitions. score(): higher is better for the bettor.
  const COLS = [
    { key: "spread_away", group: "Spread", side: "away", get: (b) => b.spreads?.away,
      score: (o) => (o && o.point != null ? Number(o.point) * 1000 + (decimal(o.price) ?? 0) : null),
      text: (o) => [fmtPoint(o.point, true), fmtPrice(o.price)] },
    { key: "spread_home", group: "Spread", side: "home", get: (b) => b.spreads?.home,
      score: (o) => (o && o.point != null ? Number(o.point) * 1000 + (decimal(o.price) ?? 0) : null),
      text: (o) => [fmtPoint(o.point, true), fmtPrice(o.price)] },
    { key: "over", group: "Total", side: "over", get: (b) => b.totals?.over,
      score: (o) => (o && o.point != null ? -Number(o.point) * 1000 + (decimal(o.price) ?? 0) : null),
      text: (o) => ["O" + fmtPoint(o.point), fmtPrice(o.price)] },
    { key: "under", group: "Total", side: "under", get: (b) => b.totals?.under,
      score: (o) => (o && o.point != null ? Number(o.point) * 1000 + (decimal(o.price) ?? 0) : null),
      text: (o) => ["U" + fmtPoint(o.point), fmtPrice(o.price)] },
    { key: "ml_away", group: "Moneyline", side: "away", get: (b) => (b.h2h && b.h2h.away != null ? { price: b.h2h.away } : null),
      score: (o) => (o ? decimal(o.price) : null),
      text: (o) => [fmtPrice(o.price), ""] },
    { key: "ml_home", group: "Moneyline", side: "home", get: (b) => (b.h2h && b.h2h.home != null ? { price: b.h2h.home } : null),
      score: (o) => (o ? decimal(o.price) : null),
      text: (o) => [fmtPrice(o.price), ""] },
  ];

  function bestScores(books) {
    const best = {};
    for (const col of COLS) {
      let top = null;
      for (const b of books) {
        const s = col.score(col.get(b));
        if (s != null && (top == null || s > top + 1e-9)) top = s;
      }
      best[col.key] = top;
    }
    return best;
  }

  function bookLabel(book) {
    const name = esc(book.title || book.key);
    const aff = AFFILIATES[book.key];
    if (!aff) return '<span class="best-lines-book-name">' + name + "</span>";
    return '<a class="best-lines-book-name best-lines-book-link" href="#" data-affiliate="' + esc(book.key) +
      '" rel="sponsored nofollow noopener" aria-label="' + esc(aff) + ' (affiliate link)">' + name + "</a>";
  }

  function sortBooks(books) {
    return books.slice().sort((a, b) => {
      const ia = BOOK_ORDER.indexOf(a.key), ib = BOOK_ORDER.indexOf(b.key);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return String(a.title || a.key).localeCompare(String(b.title || b.key));
    });
  }

  function shell(content) {
    return '<section class="boxscore-section matchup-section best-lines" id="best-lines"><h2>Best Lines Across Sportsbooks</h2>' + content + "</section>";
  }

  function unavailable() {
    return shell('<p class="best-lines-unavailable">Lines unavailable right now. Check the odds board above for the latest line.</p>');
  }

  // teams: { away: {abbr, name}, home: {abbr, name}, date }
  function matchupSection(espnId, teams, final) {
    if (state.status === "loading") return "";
    if (state.status !== "ready" || isStale(state.data)) return unavailable();
    const game = findGame(espnId, { home: teams.home.abbr, away: teams.away.abbr, date: teams.date });
    const books = sortBooks(licensedBooks(game));
    if (!game || !books.length) return unavailable();

    const best = bestScores(books);
    const label = { away: teams.away.abbr, home: teams.home.abbr, over: "Over", under: "Under" };
    const head = '<thead><tr><th scope="col" rowspan="2" class="best-lines-book">Sportsbook</th>' +
      '<th scope="colgroup" colspan="2">Spread</th><th scope="colgroup" colspan="2">Total</th><th scope="colgroup" colspan="2">Moneyline</th>' +
      '<th scope="col" rowspan="2">Updated</th></tr><tr>' +
      COLS.map((c) => '<th scope="col">' + esc(label[c.side]) + "</th>").join("") + "</tr></thead>";

    const rows = books.map((b) => {
      const cells = COLS.map((c) => {
        const o = c.get(b);
        const s = c.score(o);
        if (!o || s == null) return '<td class="best-lines-cell">—</td>';
        const isBest = best[c.key] != null && Math.abs(s - best[c.key]) < 1e-9;
        const [main, juice] = c.text(o);
        return '<td class="best-lines-cell' + (isBest ? " is-best" : "") + '"' + (isBest ? ' title="Best available"' : "") + ">" +
          "<strong>" + esc(main) + "</strong>" + (juice ? ' <span class="matchup-juice">' + esc(juice) + "</span>" : "") +
          (isBest ? '<span class="visually-hidden"> (best available)</span>' : "") + "</td>";
      }).join("");
      return '<tr><th scope="row" class="best-lines-book">' + bookLabel(b) + "</th>" + cells +
        '<td class="best-lines-updated">' + esc(fmtCT(b.last_update) || "—") + "</td></tr>";
    }).join("");

    const bestRow = '<tr class="best-lines-summary"><th scope="row" class="best-lines-book">Best line</th>' + COLS.map((c) => {
      let pick = null;
      for (const b of books) {
        const o = c.get(b);
        const s = c.score(o);
        if (s != null && best[c.key] != null && Math.abs(s - best[c.key]) < 1e-9) { pick = { o, b }; break; }
      }
      if (!pick) return "<td>—</td>";
      const [main, juice] = c.text(pick.o);
      return '<td><strong>' + esc(main) + "</strong>" + (juice ? ' <span class="matchup-juice">' + esc(juice) + "</span>" : "") +
        '<small>' + esc(pick.b.title || pick.b.key) + "</small></td>";
    }).join("") + "<td></td></tr>";

    const note = '<p class="matchup-note">Compare the spread, total, and moneyline at state-licensed US sportsbooks' +
      (final ? " (lines shown are the last ones collected before or during the game)" : "") +
      '. Highlighted cells are the best available number or price in that column. Sportsbook names link to our affiliate partners where available. ' +
      "Odds via The Odds API, updated " + esc(fmtCT(state.data.fetched_at)) + ".</p>";
    const legal = '<p class="best-lines-legal"><span class="betting-disclosure">We may earn a commission if you sign up through our links.</span> ' +
      'Odds vary by state and can change at any time. 21+ only and only where legal. Gambling problem? Call <a href="tel:1-800-426-2537">1-800-GAMBLER</a>. ' +
      '<a href="sportsbooks.html">Compare sportsbooks</a></p>';
    return shell(note +
      '<div class="boxscore-table-wrap best-lines-wrap" role="region" aria-label="Best lines across sportsbooks" tabindex="0" data-scroll-key="best-lines">' +
      '<table class="boxscore-table matchup-table best-lines-table"><caption class="visually-hidden">Spread, total, and moneyline by sportsbook</caption>' +
      head + "<tbody>" + bestRow + rows + "</tbody></table></div>" + legal);
  }

  function bestFor(books, key) {
    const col = COLS.find((c) => c.key === key);
    let pick = null;
    for (const b of books) {
      const o = col.get(b);
      const s = col.score(o);
      if (s != null && (pick == null || s > pick.s + 1e-9)) pick = { s, o, b };
    }
    return pick;
  }

  // Compact summary for betting cards. Returns "" when unavailable or stale.
  function cardLine(espnId, info) {
    if (state.status !== "ready" || isStale(state.data)) return "";
    const game = findGame(espnId, info);
    const books = licensedBooks(game);
    if (!books.length) return "";
    const parts = [];
    const ml = [];
    for (const side of ["away", "home"]) {
      const p = bestFor(books, "ml_" + side);
      if (p) ml.push(esc(side === "away" ? info.away : info.home) + " " + esc(fmtPrice(p.o.price)));
    }
    if (ml.length) parts.push("<span><b>Best ML:</b> " + ml.join(" · ") + "</span>");
    const sp = [];
    for (const side of ["away", "home"]) {
      const p = bestFor(books, "spread_" + side);
      if (p) sp.push(esc(side === "away" ? info.away : info.home) + " " + esc(fmtPoint(p.o.point, true)) + " <small>" + esc(fmtPrice(p.o.price)) + "</small>");
    }
    if (sp.length) parts.push("<span><b>Best spread:</b> " + sp.join(" · ") + "</span>");
    if (!parts.length) return "";
    const href = "matchup.html?id=" + encodeURIComponent(espnId) + "#best-lines";
    return '<a class="betting-best-lines" href="' + href + '" aria-label="See best lines across sportsbooks for this game">' +
      parts.join("") + '<span class="betting-best-lines-more">Compare sportsbooks &rarr;</span></a>';
  }

  window.PFHOdds = { load, matchupSection, cardLine, getState: () => state };
})();
