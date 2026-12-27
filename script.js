// Fallback data
const fallbackScores = [
  { away: "Packers", home: "Bears", awayScore: 28, homeScore: 21, status: "Final" },
  { away: "Chiefs", home: "Raiders", awayScore: 24, homeScore: 17, status: "Final" },
  { away: "Eagles", home: "Cowboys", awayScore: 31, homeScore: 27, status: "Final" },
  { away: "Bills", home: "Jets", awayScore: 35, homeScore: 20, status: "Final" },
];

// Latest News: curated from NFL stories trending on X, Dec 25-27, 2026 (Week 16).
// Each item links to a verified article, with a different outlet for each story.
const fallbackNews = [
  { title: "Bengals rout Colts 41-23, take another step toward AFC North title", date: "Dec 26, 2026", source: "NBC Sports", url: "https://www.nbcsports.com/nfl/profootballtalk/rumor-mill/news/bengals-rout-colts-41-23-take-another-step-toward-afc-north-title" },
  { title: "Refs appear to blow call before Pat Bryant’s critical fumble in gut-wrenching Broncos loss", date: "Dec 26, 2026", source: "New York Post", url: "https://nypost.com/2026/12/26/sports/broncos-pat-bryant-appears-down-by-contact-before-fumble/" },
  { title: "Agent Drew Rosenhaus comes to Zaire Franklin’s defense after 'dirty' hit on Kyle Monangai", date: "Dec 26, 2026", source: "USA Today", url: "https://www.usatoday.com/story/sports/nfl/packers/2026/12/26/zaire-franklin-statement-drew-rosenhaus-kyle-monangai-bears/93382822007/" },
  { title: "Swift scores 2 TDs as the Bears beat the Packers 21-19 to clinch playoff spot", date: "Dec 25, 2026", source: "AP News", url: "https://apnews.com/article/packers-bears-score-151c2c0269dd9bef257fbec25343907e" },
  { title: "Josh Allen rallies Bills past Broncos to close in on AFC's top seed", date: "Dec 26, 2026", source: "CBS Sports", url: "https://www.cbssports.com/nfl/news/josh-allen-rallies-bills-past-broncos-to-close-in-on-afcs-top-seed/" },
  { title: "Jaxon Smith-Njigba Says He 'Cannot Be Stopped' After Seahawks Beat Rams", date: "Dec 26, 2026", source: "FOX Sports", url: "https://www.foxsports.com/stories/nfl/jaxon-smith-njigba-says-he-cannot-stopped-after-seahawks-beat-rams" },
];

const standings = {
  AFC: [
    { team: "Chiefs", w: 12, l: 3, t: 0 },
    { team: "Bills", w: 11, l: 4, t: 0 },
    { team: "Ravens", w: 10, l: 5, t: 0 },
    { team: "Steelers", w: 9, l: 6, t: 0 },
  ],
  NFC: [
    { team: "Eagles", w: 12, l: 3, t: 0 },
    { team: "Lions", w: 11, l: 4, t: 0 },
    { team: "49ers", w: 10, l: 5, t: 0 },
    { team: "Packers", w: 9, l: 6, t: 0 },
  ]
};

const leaders = [
  { category: "Passing Yards", player: "Josh Allen", team: "Bills", value: "4,128" },
  { category: "Rushing Yards", player: "Derrick Henry", team: "Ravens", value: "1,412" },
  { category: "Receiving Yards", player: "Ja'Marr Chase", team: "Bengals", value: "1,356" },
  { category: "Sacks", player: "Myles Garrett", team: "Browns", value: "15.5" },
];

// Scores: only games in progress, or games that finished within the last 24 hours.
// ESPN's scoreboard has no explicit end timestamp (event.date / competition.startDate
// are kickoff). For completed games, estimate the finish time as the highlight
// originalPublishDate when ESPN includes one after kickoff (those clips are posted
// shortly after the final whistle); otherwise kickoff plus 3.5 hours, a typical NFL
// game length including overtime. A completed game is kept only when that estimated
// finish is within the last 24 hours. Scheduled games (state "pre") are excluded.
const SCORE_WINDOW_MS = 24 * 60 * 60 * 1000;
const ESTIMATED_GAME_MS = 3.5 * 60 * 60 * 1000;

function espnEasternDate(date) {
  // ESPN's dates= parameter is the US Eastern calendar date, not the UTC date.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return get("year") + get("month") + get("day");
}

function estimatedFinishMs(event) {
  const comp = event.competitions?.[0] || {};
  const kickoff = Date.parse(event.date || comp.startDate || comp.date);
  if (!Number.isFinite(kickoff)) return NaN;

  const published = (comp.highlights || [])
    .map((h) => Date.parse(h.originalPublishDate))
    .filter((t) => Number.isFinite(t) && t >= kickoff && t - kickoff <= 8 * 60 * 60 * 1000);
  if (published.length) return Math.min(...published);

  return kickoff + ESTIMATED_GAME_MS;
}

function isLiveOrRecentlyFinished(event, now = Date.now()) {
  const type = event.status?.type || event.competitions?.[0]?.status?.type || {};
  const state = type.state;

  if (state === "in") return true;
  if (state === "pre") return false;

  const completed = state === "post" || type.completed === true;
  if (!completed) return false;

  const finished = estimatedFinishMs(event);
  if (!Number.isFinite(finished)) return false;
  return finished <= now && now - finished <= SCORE_WINDOW_MS;
}

async function fetchScores() {
  try {
    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    // Current week plus the last few Eastern dates, so a late game from two
    // calendar days ago is still available if it finished inside the last 24 hours.
    const urls = [
      "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard",
      ...[0, 1, 2, 3].map((daysAgo) => {
        const d = new Date(now.getTime() - daysAgo * dayMs);
        return "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=" + espnEasternDate(d);
      }),
    ];

    const responses = await Promise.allSettled(urls.map((url) => fetch(url).then((res) => {
      if (!res.ok) throw new Error("Scoreboard request failed: " + res.status);
      return res.json();
    })));

    const payloads = responses.filter((r) => r.status === "fulfilled").map((r) => r.value);
    if (!payloads.length) throw new Error("No scoreboard responses");

    const seen = new Set();
    const scores = payloads
      .flatMap((data) => data.events || [])
      .filter((event) => {
        if (seen.has(event.id)) return false;
        seen.add(event.id);
        return isLiveOrRecentlyFinished(event, now.getTime());
      })
      .map((event) => {
        const comp = event.competitions[0];
        const away = comp.competitors.find((c) => c.homeAway === "away");
        const home = comp.competitors.find((c) => c.homeAway === "home");
        const live = (event.status?.type || {}).state === "in";
        return {
          away: away.team.displayName,
          home: home.team.displayName,
          awayScore: away.score,
          homeScore: home.score,
          status: event.status.type.shortDetail || event.status.type.description,
          live,
          finished: live ? now.getTime() : estimatedFinishMs(event),
        };
      })
      .sort((a, b) => Number(b.live) - Number(a.live) || b.finished - a.finished);

    // Do not use fallbackScores here: those sample finals have no timestamps and
    // may be older than 24 hours or otherwise not live/recent.
    renderScores(scores);
  } catch (err) {
    console.warn("Scores unavailable:", err);
    renderScores([]);
  }
}

// Latest News: show the curated trending stories above.
// (The live ESPN feed is intentionally not used here so these hand-picked stories stay on the page.)
async function fetchNews() {
  renderNews(fallbackNews);
}

// Fetch betting lines for current week
async function fetchBettingLines() {
  try {
    // Week 17 is a reasonable default around this time of year — adjust if needed
    const res = await fetch("https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=17");
    const data = await res.json();

    const lines = (data.events || []).map(event => {
      const comp = event.competitions[0];
      const odds = comp.odds?.[0];
      const away = comp.competitors.find(c => c.homeAway === "away");
      const home = comp.competitors.find(c => c.homeAway === "home");

      return {
        matchup: `${away.team.displayName} @ ${home.team.displayName}`,
        status: event.status.type.shortDetail || "Scheduled",
        spread: odds?.details || "—",
        total: odds?.overUnder ? `O/U ${odds.overUnder}` : "—",
        moneyline: odds 
          ? `${away.team.abbreviation} ${odds.awayTeamOdds?.moneyLine || "—"} / ${home.team.abbreviation} ${odds.homeTeamOdds?.moneyLine || "—"}` 
          : "—"
      };
    }).filter(g => g.spread !== "—");

    renderBetting(lines);
  } catch (err) {
    console.warn("Betting lines unavailable:", err);
    document.getElementById("betting-container").innerHTML = "<p>Betting lines unavailable right now.</p>";
  }
}

function renderScores(scores) {
  const container = document.getElementById("scores-container");
  if (!scores.length) {
    container.innerHTML = '<p class="meta">No live games or final scores from the past 24 hours.</p>';
    return;
  }
  container.innerHTML = scores.map(g => `
    <div class="card">
      <div class="meta">${g.status}</div>
      <h3>${g.away} @ ${g.home}</h3>
      <p style="font-size:1.25rem; font-weight:600;">${g.awayScore} - ${g.homeScore}</p>
    </div>
  `).join("");
}

function renderNews(news) {
  const container = document.getElementById("news-container");
  container.innerHTML = news.map(n => `
    <div class="card">
      <div class="meta">${n.date} • ${n.source}</div>
      <h3>${n.url && n.url !== "#" ? `<a href="${n.url}" target="_blank" style="color:inherit; text-decoration:none;">${n.title}</a>` : n.title}</h3>
    </div>
  `).join("");
}

function renderBetting(lines) {
  const container = document.getElementById("betting-container");
  if (!lines.length) {
    container.innerHTML = "<p>No betting lines available for this week.</p>";
    return;
  }
  container.innerHTML = lines.map(g => `
    <div class="card">
      <div class="meta">${g.status}</div>
      <h3>${g.matchup}</h3>
      <p><strong>Spread:</strong> ${g.spread}</p>
      <p><strong>Total:</strong> ${g.total}</p>
      <p><strong>Moneyline:</strong> ${g.moneyline}</p>
    </div>
  `).join("");
}

function renderStandings(conference = "AFC") {
  const container = document.getElementById("standings-container");
  const teams = standings[conference];
  container.innerHTML = `
    <table class="standings-table">
      <thead>
        <tr><th>Team</th><th>W</th><th>L</th><th>T</th><th>PCT</th></tr>
      </thead>
      <tbody>
        ${teams.map(t => {
          const pct = (t.w / (t.w + t.l + t.t)).toFixed(3);
          return `<tr><td>${t.team}</td><td>${t.w}</td><td>${t.l}</td><td>${t.t}</td><td>${pct}</td></tr>`;
        }).join("")}
      </tbody>
    </table>
  `;
}

function renderStats() {
  const container = document.getElementById("stats-container");
  container.innerHTML = leaders.map(l => `
    <div class="card">
      <div class="meta">${l.category}</div>
      <h3>${l.player}</h3>
      <p>${l.team} • <strong>${l.value}</strong></p>
    </div>
  `).join("");
}

document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    renderStandings(tab.dataset.conference);
  });
});
// Fetch betting lines for current week
async function fetchBettingLines() {
  try {
    const res = await fetch("https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=17");
    const data = await res.json();

    const lines = (data.events || []).map(event => {
      const comp = event.competitions[0];
      const odds = comp.odds?.[0];
      const away = comp.competitors.find(c => c.homeAway === "away");
      const home = comp.competitors.find(c => c.homeAway === "home");

      return {
        matchup: `${away.team.displayName} @ ${home.team.displayName}`,
        status: event.status.type.shortDetail || "Scheduled",
        spread: odds?.details || "—",
        total: odds?.overUnder ? `O/U ${odds.overUnder}` : "—",
        moneyline: odds 
          ? `${away.team.abbreviation} ${odds.awayTeamOdds?.moneyLine || "—"} / ${home.team.abbreviation} ${odds.homeTeamOdds?.moneyLine || "—"}` 
          : "—"
      };
    }).filter(g => g.spread !== "—");

    renderBetting(lines);
  } catch (err) {
    console.warn("Betting lines unavailable:", err);
    document.getElementById("betting-container").innerHTML = "<p>Betting lines unavailable right now.</p>";
  }
}

function renderBetting(lines) {
  const container = document.getElementById("betting-container");
  if (!lines.length) {
    container.innerHTML = "<p>No betting lines available for this week.</p>";
    return;
  }
  container.innerHTML = lines.map(g => `
    <div class="card">
      <div class="meta">${g.status}</div>
      <h3>${g.matchup}</h3>
      <p><strong>Spread:</strong> ${g.spread}</p>
      <p><strong>Total:</strong> ${g.total}</p>
      <p><strong>Moneyline:</strong> ${g.moneyline}</p>
    </div>
  `).join("");
}

// Init
fetchScores();
fetchNews();
fetchBettingLines();
renderStandings();
renderStats();
