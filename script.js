// Fallback data
const fallbackScores = [
  { away: "Packers", home: "Bears", awayScore: 28, homeScore: 21, status: "Final" },
  { away: "Chiefs", home: "Raiders", awayScore: 24, homeScore: 17, status: "Final" },
  { away: "Eagles", home: "Cowboys", awayScore: 31, homeScore: 27, status: "Final" },
  { away: "Bills", home: "Jets", awayScore: 35, homeScore: 20, status: "Final" },
];

// Latest News: curated from NFL stories trending on X, Sunday morning Dec 27, 2026 (Week 16).
// Each item links to a verified article, with a different outlet for each story.
const fallbackNews = [
  { title: "Report: Kyle Monangai has an MCL sprain, Bears hope for playoff return", date: "Dec 27, 2026", source: "NBC Sports", url: "https://www.nbcsports.com/nfl/profootballtalk/rumor-mill/news/report-kyle-monangai-has-an-mcl-sprain-bears-hope-for-playoff-return", image: "https://nbcsports.brightspotcdn.com/dims4/default/410263d/2147483647/strip/true/crop/4870x2739+0+0/resize/1440x810!/quality/90/?url=https%3A%2F%2Fnbc-sports-production-nbc-sports.s3.us-east-1.amazonaws.com%2Fbrightspot%2Fab%2Fbf%2F6be824c04272a2387f8dd141f991%2F2311705905.jpg" },
  { title: "Bucky Irving says he will not play for Buccaneers again: 'Nobody in this world can change how I feel'", date: "Dec 27, 2026", source: "CBS Sports", url: "https://www.cbssports.com/nfl/news/bucky-irving-says-he-will-not-play-for-buccaneers-again/" },
  { title: "Chiefs-49ers: 5 Things to Watch in Super Bowl rematch", date: "Dec 27, 2026", source: "Yahoo Sports", url: "https://sports.yahoo.com/nfl/articles/chiefs-49ers-5-things-watch-150000685.html" },
  { title: "Will Howard set to start for Steelers after Mason Rudolph's hamstring injury", date: "Dec 27, 2026", source: "FOX Sports", url: "https://www.foxsports.com/stories/nfl/will-howard-set-start-steelers-after-mason-rudolph-hamstring-injury" },
  { title: "Week 16 Saturday doubleheader: What We Learned from Bengals-Colts, Commanders-Vikings", date: "Dec 26, 2026", source: "NFL.com", url: "https://www.nfl.com/news/week-16-saturday-doubleheader-what-we-learned-from-bengals-colts-commanders-vikings" },
  { title: "NFL playoff picture: Updated AFC, NFC standings and clinching scenarios for Week 16", date: "Dec 27, 2026", source: "Sporting News", url: "https://www.sportingnews.com/us/nfl/news/nfl-playoff-picture-updated-afc-nfc-standings-clinching-scenarios/6f0619e60ea8a7776bfce7fc" },
];

// Recent NFL posts on X, verified from X on Sunday morning, Dec 27, 2026 (CST).
// Refresh this array in daily updates. Each url is the post's exact status link.
// @Tonymarkettips was not found on X; the closest live NFL account is @Tonysmarkettips (Tony Farmer).
// @Tonysmarkettips had no new original NFL posts Sunday morning; his latest relevant NFL post (Saturday night) is kept.
const recentXPosts = [
  { author: "Breiden Fehoko", handle: "BreidenFehoko", date: "Dec 27, 2026", text: "Yeah I’m sorry man but this dude is a drama queen bro. Had the whole world thinking he was going through a mental health crisis. When he just pulled an Antonio Brown. Performative.", url: "https://x.com/BreidenFehoko/status/2137198545513967744" },
  { author: "Tony Farmer", handle: "Tonysmarkettips", date: "Dec 26, 2026", text: "While others were optimistic Jalen Hurts would return this year, I predicted his season was over. My next prediction is that we will learn the Eagles knew or should have known about a Jalen Hurts blood clot in his calf BEFORE the initial trip to London.", url: "https://x.com/Tonysmarkettips/status/2137053827606208514" },
  { author: "Ian Rapoport", handle: "RapSheet", date: "Dec 27, 2026", text: "Sources: #Bears RB Kyle Monangai’s ACL is intact and there is no meniscus damage. The MRI and additional opinions revealed an MCL sprain. Best-case scenario for Chicago. The injury was a result of #Packers LB Zaire Franklin grabbing his ankle after the play.", url: "https://x.com/RapSheet/status/2137192583315206317" },
  { author: "Adam Schefter", handle: "AdamSchefter", date: "Dec 27, 2026", text: "Steelers QB Will Howard will make not only his first NFL start today, but he also will play his first NFL regular-season snap. The Steelers are hoping that Howard will be hoping to upgrade an offense that, since Week 12, has only three offensive touchdowns, the fewest in the NFL", url: "https://x.com/AdamSchefter/status/2137189930266661364" },
  { author: "Adam Schefter", handle: "AdamSchefter", date: "Dec 27, 2026", text: "The latest message from Bucky Irving came Sunday morning, when he posted to Instagram that he “will not be playing for Tampa Bay again” and that “nobody in this world can change how I feel.”", url: "https://x.com/AdamSchefter/status/2137164639897342312" },
  { author: "Adam Schefter", handle: "AdamSchefter", date: "Dec 27, 2026", text: "With three games remaining and Baltimore eliminated from the playoffs, sources around the league do not expect the Ravens to play Lamar Jackson again this season.", url: "https://x.com/AdamSchefter/status/2137169603881206023" },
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
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const get = (type) => parts.find((p) => p.type === type).value;
    return get("year") + get("month") + get("day");
  } catch (err) {
    // Local calendar date if the runtime cannot format America/New_York.
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return String(y) + m + d;
  }
}

function scoreboardEventStatus(event) {
  if (event?.status?.type) return event.status;
  return event?.competitions?.[0]?.status || event?.status || {};
}

function scoreboardEventState(event) {
  return scoreboardEventStatus(event).type?.state;
}

// Higher means further along: live beats final beats scheduled. Within the same
// state, a later period, then less time left on the clock, is fresher.
function scoreboardFreshness(event) {
  const state = scoreboardEventState(event);
  const rank = state === "in" ? 3 : state === "post" ? 2 : state === "pre" ? 1 : 0;
  const status = scoreboardEventStatus(event);
  const period = Number(status.period) || 0;
  const clock = Number(status.clock);
  return { rank, period, clockLeft: Number.isFinite(clock) ? clock : Number.POSITIVE_INFINITY };
}

function isFresherScoreboardEvent(candidate, existing) {
  const a = scoreboardFreshness(candidate);
  const b = scoreboardFreshness(existing);
  if (a.rank !== b.rank) return a.rank > b.rank;
  if (a.period !== b.period) return a.period > b.period;
  if (a.clockLeft !== b.clockLeft) return a.clockLeft < b.clockLeft;
  return false;
}

// Merge scoreboard payloads by event.id. If the same game appears more than once,
// keep the live / further-along copy so a stale "pre" entry cannot hide a live game.
function mergeScoreboardEvents(payloads) {
  const byId = new Map();
  for (const data of payloads) {
    for (const event of data?.events || []) {
      if (!event || event.id == null) continue;
      const prev = byId.get(event.id);
      if (!prev || isFresherScoreboardEvent(event, prev)) byId.set(event.id, event);
    }
  }
  return [...byId.values()];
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
    const base = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";
    // Always request the default scoreboard and today's Eastern date, then the
    // previous few Eastern dates so a late game from two calendar days ago is
    // still available if it finished inside the last 24 hours.
    const today = espnEasternDate(now);
    const urls = [base, base + "?dates=" + today];
    for (const daysAgo of [1, 2, 3]) {
      const stamp = espnEasternDate(new Date(now.getTime() - daysAgo * dayMs));
      const url = base + "?dates=" + stamp;
      if (!urls.includes(url)) urls.push(url);
    }

    const responses = await Promise.allSettled(urls.map((url) => fetchScoreboardJson(url)));
    const payloads = responses.filter((r) => r.status === "fulfilled").map((r) => r.value);
    // If either the default scoreboard or today's dated scoreboard fails, the
    // other successful responses are still used.
    if (!payloads.length) throw new Error("No scoreboard responses");

    const scores = mergeScoreboardEvents(payloads)
      .filter((event) => isLiveOrRecentlyFinished(event, now.getTime()))
      .map((event) => {
        const comp = event.competitions[0];
        const away = comp.competitors.find((c) => c.homeAway === "away");
        const home = comp.competitors.find((c) => c.homeAway === "home");
        const status = scoreboardEventStatus(event);
        const live = scoreboardEventState(event) === "in";
        const kickoff = Date.parse(event.date || comp.startDate || comp.date);
        return {
          away: away.team.displayName,
          home: home.team.displayName,
          awayAbbr: away.team.abbreviation || "",
          homeAbbr: home.team.abbreviation || "",
          awayShort: away.team.shortDisplayName || away.team.name || away.team.displayName,
          homeShort: home.team.shortDisplayName || home.team.name || home.team.displayName,
          awayWinner: !live && away.winner === true,
          homeWinner: !live && home.winner === true,
          awayScore: away.score,
          homeScore: home.score,
          status: status.type?.shortDetail || status.type?.description,
          live,
          period: Number(status.period) || 0,
          clock: Number(status.clock),
          kickoff: Number.isFinite(kickoff) ? kickoff : 0,
          finished: live ? now.getTime() : estimatedFinishMs(event),
        };
      })
      .sort((a, b) => {
        // All in-progress games first. Among live games, furthest along (later
        // period, then less clock remaining), then earlier kickoff.
        if (a.live !== b.live) return Number(b.live) - Number(a.live);
        if (a.live && b.live) {
          const aClock = Number.isFinite(a.clock) ? a.clock : Number.POSITIVE_INFINITY;
          const bClock = Number.isFinite(b.clock) ? b.clock : Number.POSITIVE_INFINITY;
          return b.period - a.period || aClock - bClock || a.kickoff - b.kickoff;
        }
        // Finished games: most recently finished first.
        return b.finished - a.finished;
      });

    // Do not use fallbackScores here: those sample finals have no timestamps and
    // may be older than 24 hours or otherwise not live/recent.
    renderScores(scores);
  } catch (err) {
    console.warn("Scores unavailable:", err);
    renderScores([]);
  }
}


function cssUrl(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\"').replace(/\n/g, "");
}

// Hero: feature the first story in fallbackNews. The cover photo comes from
// story.image (the article's og:image). If that image is missing or fails to
// load, the original red gradient stays in place.
function renderHero(story) {
  const hero = document.getElementById("hero") || document.querySelector(".hero");
  if (!hero || !story) return;

  const link = hero.querySelector(".hero-link") || hero;
  const titleEl = hero.querySelector("#hero-title") || hero.querySelector("h2");
  const metaEl = hero.querySelector("#hero-meta") || hero.querySelector(".hero-meta");

  if (titleEl) titleEl.textContent = story.title || "Week in the NFL";

  const meta = [story.source, story.date].filter(Boolean).join(" • ");
  if (metaEl) metaEl.textContent = meta || "Latest scores, standings, and top stories — updated regularly.";

  const url = story.url && story.url !== "#" ? story.url : "";
  if (link.tagName === "A") {
    if (url) {
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label", (story.title || "Top story") + " (opens in a new tab)");
    } else {
      link.removeAttribute("href");
      link.removeAttribute("target");
      link.removeAttribute("rel");
      link.removeAttribute("aria-label");
    }
  }

  hero.classList.remove("has-image");
  hero.style.backgroundImage = "";

  const image = typeof story.image === "string" ? story.image.trim() : "";
  if (!image) return;

  const probe = new Image();
  probe.onload = () => {
    if (!probe.naturalWidth) {
      hero.classList.remove("has-image");
      hero.style.backgroundImage = "";
      return;
    }
    hero.style.backgroundImage = 'url("' + cssUrl(image) + '")';
    hero.classList.add("has-image");
  };
  probe.onerror = () => {
    hero.classList.remove("has-image");
    hero.style.backgroundImage = "";
  };
  probe.referrerPolicy = "no-referrer-when-downgrade";
  probe.src = image;
}

// Latest News: show the curated trending stories above.
// (The live ESPN feed is intentionally not used here so these hand-picked stories stay on the page.)
async function fetchNews() {
  renderHero(fallbackNews[0]);
  renderNews(fallbackNews);
  renderXPosts(recentXPosts);
}

// What's Up: recent NFL opinion, analysis, and column pieces, verified Sunday morning Dec 27, 2026.
// One reputable outlet per piece.
const whatsUpStories = [
  { title: "The Steelers' effort to explain last week's overtime debacle is too little, too late", author: "Mike Florio", source: "NBC Sports", date: "Dec 27, 2026", label: "Column", url: "https://www.nbcsports.com/nfl/profootballtalk/rumor-mill/news/the-steelers-effort-to-explain-last-weeks-overtime-debacle-is-too-little-too-late" },
  { title: "Breaking down wild play design to Antonio Williams that helped Commanders beat Vikings", author: "Scott Bair", source: "Yahoo Sports", date: "Dec 27, 2026", label: "Analysis", url: "https://sports.yahoo.com/nfl/articles/breaking-down-wild-play-design-145206177.html" },
  { title: "Bears Put Matt LaFleur's Packers Tenure Under a Microscope", author: "Andrew Hughes", source: "Sports Illustrated", date: "Dec 27, 2026", label: "Analysis", url: "https://www.si.com/nfl/bears/onsi/bears-put-matt-lafleur-s-packers-tenure-under-a-microscope" },
  { title: "Prisco's Week 16 NFL picks: Chargers edge Dolphins, Browns over Ravens", author: "Pete Prisco", source: "CBS Sports", date: "Dec 26, 2026", label: "Picks", url: "https://www.cbssports.com/nfl/news/priscos-week-16-nfl-picks-odds-predictions/" },
  { title: "49ers wrestling with immediate needs, injuries and NFC’s top seed not yet earned", author: "Eric Branch", source: "San Francisco Chronicle", date: "Dec 25, 2026", label: "Column", url: "https://www.sfchronicle.com/sports/49ers/article/nfc-s-top-seed-not-earned-49ers-can-t-22596864.php" },
  { title: "The failure to notice Pat Bryant II was down could resonate to the Super Bowl", author: "Mike Florio", source: "NBC Sports", date: "Dec 26, 2026", label: "Column", url: "https://www.nbcsports.com/nfl/profootballtalk/rumor-mill/news/the-failure-to-notice-pat-bryant-ii-was-down-could-resonate-to-the-super-bowl" },
];

function renderWhatsUp(stories) {
  const container = document.getElementById("whats-up-container");
  if (!container) return;
  if (!stories.length) {
    container.innerHTML = '<p class="meta">No opinion pieces right now.</p>';
    return;
  }
  container.innerHTML = stories.map((s) => {
    // Same stacked item as Top Stories: date • source metadata, then the linked headline.
    const meta = [s.date, s.source, s.author].filter(Boolean).map(escapeHtml).join(" • ");
    const title = escapeHtml(s.title);
    const linked = s.url && s.url !== "#";
    const heading = linked
      ? `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${title}</a>`
      : title;
    return `
    <article class="news-item">
      <div class="meta">${meta}</div>
      <h3>${heading}</h3>
    </article>`;
  }).join("");
}

// Betting Lines: upcoming (scheduled) games with a line, soonest kickoff first.
// Completed games and games already in progress are excluded.
// The limit comes from #betting-container data-limit: "4" on index.html (preview),
// "all" on betting.html (every upcoming game of the upcoming week).
// index.html: the current ESPN scoreboard is used first; if it has fewer than 4
// upcoming games with a line, the next regular-season weeks (then the postseason)
// are checked as well.
// betting.html: every upcoming game on the current scoreboard is shown. If the
// current scoreboard has no upcoming games left, later weeks are checked one at a
// time and the first week that has upcoming games is shown in full.
const BETTING_LIMIT = 4;
// Swap this placeholder for the real affiliate link when it is ready.
const BETTING_AFFILIATE_URL = "https://example.com/affiliate";
const NFL_SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";

function bettingEventState(event) {
  return (event.status?.type || event.competitions?.[0]?.status?.type || {}).state;
}

function bettingKickoffMs(event) {
  const comp = event.competitions?.[0] || {};
  return Date.parse(event.date || comp.startDate || comp.date);
}

function bettingOdds(event) {
  return event.competitions?.[0]?.odds?.[0] || null;
}

function hasBettingLine(event) {
  const odds = bettingOdds(event);
  if (!odds) return false;
  return Boolean(odds.details) || odds.overUnder != null || odds.spread != null;
}

function isUpcomingScheduled(event, now) {
  if (bettingEventState(event) !== "pre") return false;
  const kickoff = bettingKickoffMs(event);
  return Number.isFinite(kickoff) && kickoff > now;
}

function moneylineLabel(odds, away, home) {
  if (!odds) return "—";
  const awayMl = odds.awayTeamOdds?.moneyLine ?? odds.moneyline?.away?.close?.odds ?? odds.moneyline?.away?.open?.odds;
  const homeMl = odds.homeTeamOdds?.moneyLine ?? odds.moneyline?.home?.close?.odds ?? odds.moneyline?.home?.open?.odds;
  if (awayMl == null && homeMl == null) return "—";
  return away.team.abbreviation + " " + (awayMl ?? "—") + " / " + home.team.abbreviation + " " + (homeMl ?? "—");
}

// Share one in-flight (or completed) request per scoreboard URL so index.html
// does not download the base ESPN scoreboard twice (scores + betting lines).
const scoreboardJsonCache = new Map();

function fetchScoreboardJson(url) {
  if (!scoreboardJsonCache.has(url)) {
    const pending = fetch(url).then((res) => {
      if (!res.ok) throw new Error("Scoreboard request failed: " + res.status);
      return res.json();
    }).catch((err) => {
      scoreboardJsonCache.delete(url);
      throw err;
    });
    scoreboardJsonCache.set(url, pending);
  }
  return scoreboardJsonCache.get(url);
}

function upcomingBettingEvents(events, now) {
  const seen = new Set();
  return events
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => {
      if (!event || seen.has(event.id)) return false;
      seen.add(event.id);
      return isUpcomingScheduled(event, now) && hasBettingLine(event);
    })
    .sort((a, b) => bettingKickoffMs(a.event) - bettingKickoffMs(b.event) || a.index - b.index)
    .map(({ event }) => event);
}

function laterScoreboardUrls(data) {
  const seasonType = data?.season?.type;
  const week = data?.week?.number;
  const urls = [];
  if (!Number.isFinite(seasonType) || !Number.isFinite(week)) return urls;
  const lastWeek = seasonType === 2 ? 18 : seasonType === 3 ? 5 : week;
  for (let w = week + 1; w <= Math.min(week + 3, lastWeek); w++) {
    urls.push(NFL_SCOREBOARD + "?seasontype=" + seasonType + "&week=" + w);
  }
  if (seasonType === 2) {
    urls.push(NFL_SCOREBOARD + "?seasontype=3&week=1");
    urls.push(NFL_SCOREBOARD + "?seasontype=3&week=2");
  }
  return urls;
}

// Returns a positive number, or Infinity when the container asks for every game.
function bettingLimitFor(container) {
  const raw = String(container?.dataset?.limit ?? "").trim().toLowerCase();
  if (raw === "all") return Infinity;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : BETTING_LIMIT;
}

async function fetchBettingLines() {
  const container = document.getElementById("betting-container");
  if (!container) return;
  const limit = bettingLimitFor(container);
  const showAll = !Number.isFinite(limit);
  try {
    const now = Date.now();
    const current = await fetchScoreboardJson(NFL_SCOREBOARD);
    const events = [...(current.events || [])];
    let upcoming = upcomingBettingEvents(events, now);

    if (showAll) {
      // Keep the current week when it still has upcoming games; otherwise roll
      // forward to the next week that does, without mixing weeks together.
      if (upcoming.length === 0) {
        for (const url of laterScoreboardUrls(current)) {
          try {
            const data = await fetchScoreboardJson(url);
            const weekUpcoming = upcomingBettingEvents(data.events || [], now);
            if (weekUpcoming.length) {
              upcoming = weekUpcoming;
              break;
            }
          } catch (err) {
            console.warn("Later scoreboard unavailable:", err);
          }
        }
      }
    } else if (upcoming.length < limit) {
      for (const url of laterScoreboardUrls(current)) {
        if (upcoming.length >= limit) break;
        try {
          const data = await fetchScoreboardJson(url);
          events.push(...(data.events || []));
          upcoming = upcomingBettingEvents(events, now);
        } catch (err) {
          console.warn("Later scoreboard unavailable:", err);
        }
      }
    }

    const chosen = showAll ? upcoming : upcoming.slice(0, limit);
    const lines = chosen.map((event) => {
      const comp = event.competitions[0];
      const odds = bettingOdds(event);
      const away = comp.competitors.find((c) => c.homeAway === "away");
      const home = comp.competitors.find((c) => c.homeAway === "home");
      return {
        matchup: away.team.displayName + " @ " + home.team.displayName,
        status: event.status?.type?.shortDetail || "Scheduled",
        spread: odds?.details || "—",
        total: odds?.overUnder != null ? "O/U " + odds.overUnder : "—",
        moneyline: moneylineLabel(odds, away, home),
      };
    });

    renderBetting(lines);
  } catch (err) {
    console.warn("Betting lines unavailable:", err);
    renderBetting([]);
  }
}
function renderScores(scores) {
  const container = document.getElementById("scores-container");
  if (!container) return;
  if (!scores.length) {
    container.innerHTML = '<p class="meta">No live games or final scores from the past 24 hours.</p>';
    return;
  }
  container.innerHTML = scores.map(g => `
    <article class="card score-card${g.live ? " score-live" : ""}">
      <div class="meta score-status">${escapeHtml(g.status)}</div>
      <div class="score-lines">
        <div class="score-line${g.awayWinner ? " score-winner" : ""}">
          <span class="score-team" title="${escapeHtml(g.away)}"><span class="score-abbr">${escapeHtml(g.awayAbbr)}</span><span class="score-name">${escapeHtml(g.awayShort)}</span></span>
          <span class="score-points">${escapeHtml(g.awayScore)}</span>
        </div>
        <div class="score-line${g.homeWinner ? " score-winner" : ""}">
          <span class="score-team" title="${escapeHtml(g.home)}"><span class="score-abbr">${escapeHtml(g.homeAbbr)}</span><span class="score-name">${escapeHtml(g.homeShort)}</span></span>
          <span class="score-points">${escapeHtml(g.homeScore)}</span>
        </div>
      </div>
    </article>
  `).join("");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderNews(news) {
  const container = document.getElementById("news-container");
  if (!container) return;
  if (!news.length) {
    container.innerHTML = '<p class="meta">No top stories right now.</p>';
    return;
  }
  container.innerHTML = news.map((n) => {
    const meta = [n.date, n.source].filter(Boolean).map(escapeHtml).join(" • ");
    const title = escapeHtml(n.title);
    const linked = n.url && n.url !== "#";
    const heading = linked
      ? `<a href="${escapeHtml(n.url)}" target="_blank" rel="noopener noreferrer">${title}</a>`
      : title;
    return `
    <article class="news-item">
      <div class="meta">${meta}</div>
      <h3>${heading}</h3>
    </article>`;
  }).join("");
}

function renderXPosts(posts) {
  const container = document.getElementById("x-posts-container");
  if (!container) return;
  if (!posts.length) {
    container.innerHTML = '<p class="meta">No recent posts on X right now.</p>';
    return;
  }
  container.innerHTML = posts.map((p) => {
    const handle = String(p.handle || "").replace(/^@/, "");
    return `
    <a class="x-post" href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer">
      <div class="x-post-author">
        <span class="x-post-name">${escapeHtml(p.author)}</span>
        <span class="x-post-handle">@${escapeHtml(handle)}</span>
      </div>
      <p class="x-post-text">${escapeHtml(p.text)}</p>
      <div class="meta">${escapeHtml(p.date)} • View on X</div>
    </a>`;
  }).join("");
}

function renderBetting(lines) {
  const container = document.getElementById("betting-container");
  if (!container) return;
  if (!lines.length) {
    container.innerHTML = '<p class="meta">No upcoming betting lines available right now.</p>';
    return;
  }
  const affiliate = escapeHtml(BETTING_AFFILIATE_URL);
  const limit = bettingLimitFor(container);
  const shown = Number.isFinite(limit) ? lines.slice(0, limit) : lines;
  container.innerHTML = shown.map(g => {
    const total = String(g.total || "—").replace(/^O\/U\s+/i, "");
    return `
    <article class="card betting-card">
      <div class="meta betting-kickoff">${escapeHtml(g.status)}</div>
      <h3 class="betting-matchup">${escapeHtml(g.matchup)}</h3>
      <dl class="betting-odds">
        <div class="betting-odds-row">
          <dt>Spread</dt>
          <dd>${escapeHtml(g.spread)}</dd>
        </div>
        <div class="betting-odds-row">
          <dt>Over/Under</dt>
          <dd>${escapeHtml(total)}</dd>
        </div>
        <div class="betting-odds-row">
          <dt>Moneyline</dt>
          <dd>${escapeHtml(g.moneyline)}</dd>
        </div>
      </dl>
      <a class="betting-cta" href="${affiliate}" target="_blank" rel="noopener noreferrer sponsored">Get the Odds</a>
    </article>`;
  }).join("");
}
const STANDINGS_URL = "https://site.api.espn.com/apis/v2/sports/football/nfl/standings?level=2";
const LEADERS_URL = "https://site.api.espn.com/apis/site/v3/sports/football/nfl/leaders";

const LEADER_CATEGORIES = [
  { name: "passingYards", label: "Passing Yards" },
  { name: "rushingYards", label: "Rushing Yards" },
  { name: "receivingYards", label: "Receiving Yards" },
  { name: "passingTouchdowns", label: "Passing Touchdowns" },
  { name: "sacks", label: "Sacks" },
  { name: "interceptions", label: "Interceptions" },
];

function statLookup(entry) {
  const map = {};
  for (const stat of entry.stats || []) {
    if (stat && stat.name) map[stat.name] = stat;
  }
  return map;
}

function statDisplay(map, name, fallback = "") {
  const stat = map[name];
  if (!stat) return fallback;
  if (stat.displayValue != null && stat.displayValue !== "") return String(stat.displayValue);
  if (stat.value != null) return String(stat.value);
  return fallback;
}

function teamRecord(map) {
  const overall = statDisplay(map, "overall");
  if (overall) return overall;
  const wins = statDisplay(map, "wins", "0");
  const losses = statDisplay(map, "losses", "0");
  const ties = Number((map.ties && map.ties.value) || 0);
  return ties ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`;
}

function clincherCode(map) {
  const stat = map.clincher;
  if (!stat || stat.displayValue == null || stat.displayValue === "") return "";
  return String(stat.displayValue).trim().toLowerCase();
}

function clincherLabel(code, description) {
  if (code === "z") return "Division";
  if (code === "y") return "Bye";
  if (code === "x") return "Clinched";
  if (code === "e") return "Eliminated";
  return description || "";
}

function parseConference(conf) {
  const entries = (conf.standings && conf.standings.entries) || [];
  const teams = entries.map((entry) => {
    const map = statLookup(entry);
    const seed = Number((map.playoffSeed && map.playoffSeed.value) || statDisplay(map, "playoffSeed", "99"));
    const team = entry.team || {};
    const code = clincherCode(map);
    const description = (map.clincher && map.clincher.description) || "";
    return {
      seed: Number.isFinite(seed) ? seed : 99,
      name: team.shortDisplayName || team.name || team.displayName || "Team",
      abbr: team.abbreviation || "",
      record: teamRecord(map),
      pct: statDisplay(map, "winPercent", "—"),
      diff: statDisplay(map, "differential", statDisplay(map, "pointDifferential", "—")),
      streak: statDisplay(map, "streak", "—"),
      clincher: code,
      clincherText: clincherLabel(code, description),
      clincherTitle: description,
    };
  });
  teams.sort((a, b) => a.seed - b.seed || a.name.localeCompare(b.name));
  return {
    abbr: conf.abbreviation || conf.shortName || "",
    name: conf.name || conf.abbreviation || "Conference",
    teams,
  };
}

function seedKind(seed) {
  if (seed === 1) return { cls: "seed-bye", label: "Bye" };
  if (seed >= 2 && seed <= 4) return { cls: "seed-div", label: "Division" };
  if (seed >= 5 && seed <= 7) return { cls: "seed-wc", label: "Wild card" };
  return { cls: "seed-hunt", label: "Hunt" };
}

function playoffRow(team, hunt) {
  const kind = seedKind(team.seed);
  const tag = team.clincher && team.clincher !== "e"
    ? `<span class="clinch-tag clinch-${escapeHtml(team.clincher)}" title="${escapeHtml(team.clincherTitle || team.clincherText)}">${escapeHtml(team.clincherText)}</span>`
    : "";
  const role = !hunt && team.seed === 1 ? `<span class="seed-role">Bye</span>` : "";
  return `<tr class="${hunt ? "hunt-row" : ""}">
    <td class="seed-cell"><span class="seed-badge ${kind.cls}" aria-label="Seed ${team.seed}">${escapeHtml(String(team.seed))}</span></td>
    <td class="team-cell">
      <span class="team-name">${escapeHtml(team.name)}</span>
      <span class="team-abbr">${escapeHtml(team.abbr)}</span>
      ${role}
      ${tag}
    </td>
    <td>${escapeHtml(team.record)}</td>
    <td>${escapeHtml(team.pct)}</td>
    <td>${escapeHtml(team.diff)}</td>
    <td class="streak-cell">${escapeHtml(team.streak)}</td>
  </tr>`;
}

function playoffTable(teams, hunt, caption) {
  if (!teams.length) {
    return `<p class="hunt-empty">${hunt ? "No teams outside the top 7 are still alive." : "No seeded teams returned."}</p>`;
  }
  return `<div class="playoff-table-wrap">
    <table class="standings-table playoff-table">
      <caption class="visually-hidden">${escapeHtml(caption)}</caption>
      <thead>
        <tr>
          <th scope="col">Seed</th>
          <th scope="col">Team</th>
          <th scope="col">Record</th>
          <th scope="col">PCT</th>
          <th scope="col">Diff</th>
          <th scope="col" class="streak-cell">Strk</th>
        </tr>
      </thead>
      <tbody>
        ${teams.map((team) => playoffRow(team, hunt)).join("")}
      </tbody>
    </table>
  </div>`;
}

function conferenceCard(conf) {
  const inPlayoffs = conf.teams.filter((team) => team.seed >= 1 && team.seed <= 7);
  const hunt = conf.teams.filter((team) => team.seed >= 8 && team.clincher !== "e");
  const eliminated = conf.teams.filter((team) => team.clincher === "e").length;
  const huntNote = hunt.length
    ? `${hunt.length} team${hunt.length === 1 ? "" : "s"} still alive outside the top 7`
    : "No teams outside the top 7 are still alive";
  return `<article class="playoff-card playoff-${escapeHtml((conf.abbr || "").toLowerCase())}">
    <header class="playoff-card-head">
      <h3>${escapeHtml(conf.abbr || conf.name)}</h3>
      <p>${escapeHtml(conf.name)}</p>
    </header>
    <h4 class="playoff-subhead">In the Playoffs <span>Seeds 1–7</span></h4>
    ${playoffTable(inPlayoffs, false, `${conf.abbr} seeds 1 through 7`)}
    <h4 class="playoff-subhead hunt-head">In the Hunt <span>Still alive, outside the top 7</span></h4>
    <p class="hunt-note">${escapeHtml(huntNote)}</p>
    ${playoffTable(hunt, true, `${conf.abbr} teams still in the hunt`)}
    ${eliminated ? `<p class="elim-note">${eliminated} ${escapeHtml(conf.abbr)} team${eliminated === 1 ? " is" : "s are"} eliminated from playoff contention.</p>` : ""}
  </article>`;
}

function renderPlayoffPicture(data) {
  const container = document.getElementById("standings-container");
  if (!container) return;
  const conferences = (data.children || [])
    .filter((conf) => conf && (conf.standings || conf.abbreviation))
    .map(parseConference)
    .filter((conf) => conf.teams.length);
  if (!conferences.length) throw new Error("No conference standings");
  const order = { AFC: 0, NFC: 1 };
  conferences.sort((a, b) => (order[a.abbr] ?? 9) - (order[b.abbr] ?? 9));
  const codes = new Set();
  conferences.forEach((conf) => conf.teams.forEach((team) => {
    if (team.clincher && team.clincher !== "e") codes.add(team.clincher);
  }));
  const legendBits = [];
  if (codes.has("z")) legendBits.push("<strong>Division</strong> = clinched division");
  if (codes.has("x")) legendBits.push("<strong>Clinched</strong> = clinched a playoff berth");
  if (codes.has("y")) legendBits.push("<strong>Bye</strong> = clinched first-round bye");
  legendBits.push("Seeds 1–4 are division leaders; seeds 5–7 are wild cards; the No. 1 seed earns the bye");
  container.innerHTML = `
    <div class="playoff-grid">
      ${conferences.map(conferenceCard).join("")}
    </div>
    <p class="playoff-legend">${legendBits.join(" · ")}. Source: ESPN.</p>
  `;
}

async function fetchStandings() {
  const container = document.getElementById("standings-container");
  if (!container) return;
  try {
    const res = await fetch(STANDINGS_URL);
    if (!res.ok) throw new Error(`Standings ${res.status}`);
    const data = await res.json();
    renderPlayoffPicture(data);
  } catch (err) {
    container.innerHTML = `<p class="data-status data-error">Playoff picture is unavailable right now. Please refresh to try again.</p>`;
  }
}

function formatLeaderValue(value) {
  if (value == null || value === "") return "—";
  const text = String(value);
  if (text.includes(",")) return text;
  const num = Number(text);
  if (!Number.isFinite(num)) return text;
  if (Math.abs(num) >= 1000 && Number.isInteger(num)) return num.toLocaleString("en-US");
  return text;
}

function renderLeagueLeaders(data) {
  const container = document.getElementById("stats-container");
  if (!container) return;
  const categories = (((data.leaders || {}).categories) || []);
  const byName = new Map(categories.map((cat) => [cat.name, cat]));
  const cards = LEADER_CATEGORIES.map((wanted) => {
    const cat = byName.get(wanted.name);
    const leaders = ((cat && cat.leaders) || []).slice(0, 5);
    if (!leaders.length) return "";
    const rows = leaders.map((leader, index) => {
      const athlete = leader.athlete || {};
      const team = leader.team || {};
      const name = athlete.displayName || athlete.fullName || athlete.shortName || "Player";
      const abbr = team.abbreviation || "";
      const pos = (athlete.position && athlete.position.abbreviation) || "";
      return `<li>
        <span class="leader-rank">${index + 1}</span>
        <span class="leader-player">${escapeHtml(name)}${pos ? `<span class="leader-pos">${escapeHtml(pos)}</span>` : ""}</span>
        <span class="leader-team">${escapeHtml(abbr)}</span>
        <strong class="leader-value">${escapeHtml(formatLeaderValue(leader.displayValue ?? leader.value))}</strong>
      </li>`;
    }).join("");
    return `<article class="card leader-card">
      <h3 class="leader-cat">${escapeHtml(wanted.label)}</h3>
      <ol class="leader-list">${rows}</ol>
    </article>`;
  }).filter(Boolean);
  if (!cards.length) throw new Error("No leader categories");
  container.innerHTML = cards.join("");
}

async function fetchStats() {
  const container = document.getElementById("stats-container");
  if (!container) return;
  try {
    const res = await fetch(LEADERS_URL);
    if (!res.ok) throw new Error(`Leaders ${res.status}`);
    const data = await res.json();
    renderLeagueLeaders(data);
  } catch (err) {
    container.innerHTML = `<p class="data-status data-error">League leaders are unavailable right now. Please refresh to try again.</p>`;
  }
}

// Home-page-only pieces are skipped on betting.html, which has no scores,
// news, standings, or stats containers.


// Previous NFL week scores page (scores.html).
// Uses the current scoreboard's season type and week, then requests week - 1.
// Week 1 of the regular season falls back to the last preseason week.
// Week 1 of the postseason falls back to regular-season week 18.
function previousWeekTarget(seasonType, week) {
  if (!Number.isFinite(seasonType) || !Number.isFinite(week)) return null;
  if (week > 1) return { seasontype: seasonType, week: week - 1 };
  if (seasonType === 2) return { seasontype: 1, week: 4 };
  if (seasonType === 3) return { seasontype: 2, week: 18 };
  return null;
}

function scoreboardWeekLabel(data, fallbackWeek) {
  const week = data?.week?.number ?? fallbackWeek;
  const type = data?.season?.type;
  const seasonName = type === 1 ? "Preseason" : type === 3 ? "Postseason" : "Week";
  if (!Number.isFinite(week)) return "Previous NFL week";
  if (type === 1 || type === 3) return seasonName + " Week " + week;
  return "Week " + week;
}

function formatScoreDate(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(ms));
}

function renderPreviousWeekScores(games) {
  const container = document.getElementById("previous-scores-container");
  if (!container) return;
  if (!games.length) {
    container.innerHTML = '<p class="meta">No scores from the previous NFL week are available right now.</p>';
    return;
  }
  container.innerHTML = games.map((g) => `
    <article class="card score-card">
      <div class="meta score-status">${escapeHtml(g.status)}${g.date ? " • " + escapeHtml(g.date) : ""}</div>
      <div class="score-lines">
        <div class="score-line${g.awayWinner ? " score-winner" : ""}">
          <span class="score-team" title="${escapeHtml(g.away)}"><span class="score-abbr">${escapeHtml(g.awayAbbr)}</span><span class="score-name">${escapeHtml(g.awayShort)}</span></span>
          <span class="score-points">${escapeHtml(g.awayScore)}</span>
        </div>
        <div class="score-line${g.homeWinner ? " score-winner" : ""}">
          <span class="score-team" title="${escapeHtml(g.home)}"><span class="score-abbr">${escapeHtml(g.homeAbbr)}</span><span class="score-name">${escapeHtml(g.homeShort)}</span></span>
          <span class="score-points">${escapeHtml(g.homeScore)}</span>
        </div>
      </div>
    </article>`).join("");
}

async function fetchPreviousWeekScores() {
  const container = document.getElementById("previous-scores-container");
  if (!container) return;
  const label = document.getElementById("previous-week-label");
  try {
    const current = await fetchScoreboardJson(NFL_SCOREBOARD);
    const seasonType = Number(current?.season?.type);
    const week = Number(current?.week?.number);
    const target = previousWeekTarget(seasonType, week);
    if (!target) {
      if (label) label.textContent = "No previous NFL week is available yet.";
      renderPreviousWeekScores([]);
      return;
    }
    const url = NFL_SCOREBOARD + "?seasontype=" + target.seasontype + "&week=" + target.week;
    const data = await fetchScoreboardJson(url);
    if (label) label.textContent = scoreboardWeekLabel(data, target.week) + " final scores.";
    const games = [...(data.events || [])]
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
      .map((event) => {
        const comp = event.competitions?.[0] || {};
        const away = (comp.competitors || []).find((c) => c.homeAway === "away") || {};
        const home = (comp.competitors || []).find((c) => c.homeAway === "home") || {};
        const state = (event.status?.type || comp.status?.type || {}).state;
        const detail = event.status?.type?.shortDetail || event.status?.type?.description || "Scheduled";
        return {
          away: away.team?.displayName || "Away",
          home: home.team?.displayName || "Home",
          awayAbbr: away.team?.abbreviation || "",
          homeAbbr: home.team?.abbreviation || "",
          awayShort: away.team?.shortDisplayName || away.team?.name || away.team?.displayName || "Away",
          homeShort: home.team?.shortDisplayName || home.team?.name || home.team?.displayName || "Home",
          awayWinner: state === "post" && away.winner === true,
          homeWinner: state === "post" && home.winner === true,
          awayScore: state === "pre" ? "—" : (away.score ?? "—"),
          homeScore: state === "pre" ? "—" : (home.score ?? "—"),
          status: detail,
          date: formatScoreDate(event.date || comp.date),
        };
      });
    renderPreviousWeekScores(games);
  } catch (err) {
    console.warn("Previous week scores unavailable:", err);
    renderPreviousWeekScores([]);
  }
}


const highlightVideos = [
  {
    id: "2137206549374517260",
    handle: "ChicagoBears",
    date: "December 27, 2026",
    tag: "Bears vs. Packers",
    title: "D. Jack saves Christmas",
    caption: "D. Jack saves Christmas."
  },
  {
    id: "2137030396873408645",
    handle: "NFL",
    date: "December 26, 2026",
    tag: "Commanders vs. Vikings",
    title: "Antonio Williams scores from 12 yards behind the line",
    caption: "Antonio Williams lined up 12 yards behind the line of scrimmage... and scored. Commanders lead."
  },
  {
    id: "2137038543654629863",
    handle: "NFL",
    date: "December 26, 2026",
    tag: "Commanders vs. Vikings",
    title: "K'Lavon Chaisson's game-ending INT",
    caption: "K'Lavon Chaisson's game-ending INT."
  },
  {
    id: "2136965100938617127",
    handle: "NFL",
    date: "December 26, 2026",
    tag: "Bengals vs. Colts",
    title: "Burrow to Chase. Like clockwork.",
    caption: "Burrow to Chase. Like clockwork."
  }
];

const pressVideos = [
  {
    id: "2137199852945567948",
    handle: "RapSheet",
    date: "December 27, 2026",
    tag: "NFL GameDay Morning",
    title: "Burrow's ribs and Bucky Irving's last down in Tampa",
    caption: "From NFL GameDay Morning: Joe Burrow needs to play through his ribs injury, plus Bucky Irving has played his last down in Tampa."
  },
  {
    id: "2137205255431491753",
    handle: "NFLonCBS",
    date: "December 27, 2026",
    tag: "Bears vs. Packers",
    title: "Russell Wilson on the Zaire Franklin play",
    caption: "Russell Wilson on the play involving Zaire Franklin and Kyle Monangai: \"The reality of that play is unacceptable.\""
  },
  {
    id: "2137042555221020876",
    handle: "nflnetwork",
    date: "December 26, 2026",
    tag: "Commanders vs. Vikings",
    title: "Jayden Daniels on the Commanders defense",
    caption: "Jayden Daniels on the Commanders defense after beating the Vikings."
  },
  {
    id: "2137045024919433687",
    handle: "Vikings",
    date: "December 26, 2026",
    tag: "Commanders vs. Vikings",
    title: "Kevin O'Connell on the Vikings' Week 16 loss",
    caption: "Kevin O'Connell on the Vikings' Week 16 loss to the Commanders."
  }
];

function videoCardHtml(video) {
  const title = escapeHtml(video.title);
  const caption = escapeHtml(video.caption);
  const handle = escapeHtml(video.handle);
  const date = escapeHtml(video.date);
  const tag = escapeHtml(video.tag);
  const id = escapeHtml(video.id);
  const href = "https://x.com/" + handle + "/status/" + id;
  return [
    '<article class="video-card x-video-card">',
    '  <div class="video-body">',
    '    <span class="video-tag">' + tag + '</span>',
    '    <h4 class="video-title">' + title + '</h4>',
    '    <p class="video-caption">' + caption + '</p>',
    '    <p class="video-meta">@' + handle + ' • ' + date + '</p>',
    '  </div>',
    '  <div class="x-embed">',
    '    <blockquote class="twitter-video" data-dnt="true">',
    '      <p lang="en" dir="ltr">' + caption + '</p>',
    '      <a href="' + href + '">Watch on X</a>',
    '    </blockquote>',
    '  </div>',
    '  <a class="video-watch" href="' + href + '" target="_blank" rel="noopener noreferrer">Watch on X ↗</a>',
    '</article>'
  ].join("");
}

function renderVideos() {
  const highlightsEl = document.getElementById("highlights-container");
  const pressEl = document.getElementById("press-container");
  if (!highlightsEl && !pressEl) return;
  if (highlightsEl) highlightsEl.innerHTML = highlightVideos.map(videoCardHtml).join("");
  if (pressEl) pressEl.innerHTML = pressVideos.map(videoCardHtml).join("");
  observeVideosSection();
}

let xWidgetsRequested = false;

function loadXWidgets() {
  if (xWidgetsRequested) return;
  xWidgetsRequested = true;
  const section = document.getElementById("videos");
  const existing = document.querySelector('script[src="https://platform.twitter.com/widgets.js"]');
  if (existing) {
    if (window.twttr && window.twttr.widgets) window.twttr.widgets.load(section);
    return;
  }
  const script = document.createElement("script");
  script.src = "https://platform.twitter.com/widgets.js";
  script.async = true;
  script.charset = "utf-8";
  script.onload = () => {
    if (window.twttr && window.twttr.widgets) {
      window.twttr.widgets.load(section);
    }
  };
  document.body.appendChild(script);
}

function observeVideosSection() {
  const section = document.getElementById("videos");
  if (!section) return;
  if (!("IntersectionObserver" in window)) {
    loadXWidgets();
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      observer.disconnect();
      loadXWidgets();
    }
  }, { rootMargin: "300px 0px" });
  observer.observe(section);
}

// Init
if (document.getElementById("scores-container")) fetchScores();
if (document.getElementById("previous-scores-container")) fetchPreviousWeekScores();
if (document.getElementById("news-container") || document.getElementById("hero")) fetchNews();
if (document.getElementById("betting-container")) fetchBettingLines();
if (document.getElementById("standings-container")) fetchStandings();
if (document.getElementById("stats-container")) fetchStats();
if (document.getElementById("whats-up-container")) renderWhatsUp(whatsUpStories);
if (document.getElementById("highlights-container") || document.getElementById("press-container")) renderVideos();
