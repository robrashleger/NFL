// Fallback sample data
const fallbackScores = [
  { away: "Packers", home: "Bears", awayScore: 28, homeScore: 21, status: "Final" },
  { away: "Chiefs", home: "Raiders", awayScore: 24, homeScore: 17, status: "Final" },
  { away: "Eagles", home: "Cowboys", awayScore: 31, homeScore: 27, status: "Final" },
  { away: "Bills", home: "Jets", awayScore: 35, homeScore: 20, status: "Final" },
];

const news = [
  { title: "Quarterback trade rumors heat up ahead of deadline", date: "Dec 26, 2026", source: "NFL.com" },
  { title: "Injury report: Key offensive linemen questionable", date: "Dec 25, 2026", source: "ESPN" },
  { title: "Playoff picture: Who controls their destiny?", date: "Dec 25, 2026", source: "The Athletic" },
  { title: "Rookie standout continues historic season", date: "Dec 24, 2026", source: "PFF" },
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

// Fetch real scores from ESPN
async function fetchScores() {
  try {
    // Get today and yesterday in YYYYMMDD format
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const formatDate = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");
    const todayStr = formatDate(today);
    const yesterdayStr = formatDate(yesterday);

    // Fetch both days
    const [todayRes, yesterdayRes] = await Promise.all([
      fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=${todayStr}`),
      fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=${yesterdayStr}`)
    ]);

    const todayData = await todayRes.json();
    const yesterdayData = await yesterdayRes.json();

    const allEvents = [
      ...(todayData.events || []),
      ...(yesterdayData.events || [])
    ];

    // Remove duplicates and map to our format
    const seen = new Set();
    const scores = allEvents
      .filter(event => {
        if (seen.has(event.id)) return false;
        seen.add(event.id);
        return true;
      })
      .map(event => {
        const comp = event.competitions[0];
        const away = comp.competitors.find(c => c.homeAway === "away");
        const home = comp.competitors.find(c => c.homeAway === "home");
        return {
          away: away.team.displayName,
          home: home.team.displayName,
          awayScore: away.score,
          homeScore: home.score,
          status: event.status.type.shortDetail || event.status.type.description
        };
      });

    renderScores(scores.length ? scores : fallbackScores);
  } catch (err) {
    console.warn("Using fallback scores:", err);
    renderScores(fallbackScores);
  }
}

    // Remove duplicates and map to our format
    const seen = new Set();
    const scores = allEvents
      .filter(event => {
        if (seen.has(event.id)) return false;
        seen.add(event.id);
        return true;
      })
      .map(event => {
        const comp = event.competitions[0];
        const away = comp.competitors.find(c => c.homeAway === "away");
        const home = comp.competitors.find(c => c.homeAway === "home");
        return {
          away: away.team.displayName,
          home: home.team.displayName,
          awayScore: away.score,
          homeScore: home.score,
          status: event.status.type.shortDetail || event.status.type.description
        };
      });

    renderScores(scores.length ? scores : fallbackScores);
  } catch (err) {
    console.warn("Using fallback scores:", err);
    renderScores(fallbackScores);
  }
}

function renderScores(scores) {
  const container = document.getElementById("scores-container");
  container.innerHTML = scores.map(g => `
    <div class="card">
      <div class="meta">${g.status}</div>
      <h3>${g.away} @ ${g.home}</h3>
      <p style="font-size:1.25rem; font-weight:600;">${g.awayScore} - ${g.homeScore}</p>
    </div>
  `).join("");
}

function renderNews() {
  const container = document.getElementById("news-container");
  container.innerHTML = news.map(n => `
    <div class="card">
      <div class="meta">${n.date} • ${n.source}</div>
      <h3>${n.title}</h3>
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

// Init
fetchScores();
renderNews();
renderStandings();
renderStats();
