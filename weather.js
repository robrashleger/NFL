// Game-day forecasts from Open-Meteo for matchup pages and betting cards.
(function () {
  if (!window.PFHStadiums) return;
  const HOUR = 3600000;
  const DAY = 24 * HOUR;
  const TTL = 30 * 60 * 1000;
  const GEO_TTL = 7 * DAY;
  const PREFIX = "pfh-weather-v1:";
  const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const n = (v) => (v == null || v === "" || !Number.isFinite(Number(v))) ? null : Number(v);
  const val = (v, suffix = "", digits = 0) => n(v) == null ? "—" : Number(v).toFixed(digits) + suffix;
  const attribution = '<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Weather data by Open-Meteo.com</a>';

  const states = {
    AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",DE:"Delaware",DC:"District of Columbia",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming"
  };

  const sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>';
  const moon = '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/>';
  const cloud = '<path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9a4.5 4.5 0 0 0 1 9Z"/>';
  const svg = {
    sun, moon, cloud,
    partly: '<path d="M8 3v1m-5 4h1m-.5-3.5 1 1m6-1-1 1M4.5 12a4 4 0 0 1 7.2-2.8"/><path d="M9 19h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6-.7A3.9 3.9 0 0 0 9 19Z"/>',
    nightcloud: '<path d="M11 8A4.5 4.5 0 0 1 7 2.8a4.5 4.5 0 1 0 1.5 8.8"/><path d="M9 19h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6-.7A3.9 3.9 0 0 0 9 19Z"/>',
    fog: '<path d="M4 9h16M6 13h13M3 17h15M8 21h10"/>',
    rain: '<path d="M7 15h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 6a4.5 4.5 0 0 0 1 9Z"/><path d="m8 18-1 3m5-3-1 3m5-3-1 3"/>',
    snow: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3"/>',
    storm: '<path d="M7 15h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 6a4.5 4.5 0 0 0 1 9Z"/><path d="m12 15-2 4h4l-2 4"/>'
  };
  const codes = {
    0:["Clear","sun"],1:["Mostly clear","partly"],2:["Partly cloudy","partly"],3:["Overcast","cloud"],
    45:["Fog","fog"],48:["Freezing fog","fog"],
    51:["Light drizzle","rain"],53:["Drizzle","rain"],55:["Heavy drizzle","rain"],
    56:["Light freezing drizzle","rain"],57:["Freezing drizzle","rain"],
    61:["Light rain","rain"],63:["Rain","rain"],65:["Heavy rain","rain"],
    66:["Light freezing rain","rain"],67:["Heavy freezing rain","rain"],
    71:["Light snow","snow"],73:["Snow","snow"],75:["Heavy snow","snow"],77:["Snow grains","snow"],
    80:["Light rain showers","rain"],81:["Rain showers","rain"],82:["Heavy rain showers","rain"],
    85:["Light snow showers","snow"],86:["Heavy snow showers","snow"],
    95:["Thunderstorm","storm"],96:["Thunderstorm with hail","storm"],99:["Severe thunderstorm with hail","storm"]
  };
  function condition(code, isDay) {
    const c = codes[code] || ["Conditions unavailable","cloud"];
    let icon = c[1];
    if (Number(isDay) === 0 && isDay != null) {
      if (icon === "sun") icon = "moon";
      else if (icon === "partly") icon = "nightcloud";
    }
    return { label: c[0], icon: '<svg class="wx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + svg[icon] + '</svg>' };
  }
  function direction(deg) {
    if (n(deg) == null) return "";
    return ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"][Math.round((Number(deg) % 360 + 360) % 360 / 22.5) % 16];
  }
  function wind(h) {
    if (n(h.wind_speed_10m) == null) return "—";
    const d = Number(h.wind_speed_10m) < 0.5 ? "" : direction(h.wind_direction_10m);
    return val(h.wind_speed_10m, " mph") + (d ? " " + d : "");
  }

  const formatters = new Map();
  function localParts(ms, tz) {
    if (!formatters.has(tz)) {
      formatters.set(tz, new Intl.DateTimeFormat("en-US", { timeZone: tz, year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", hourCycle:"h23" }));
    }
    const p = {};
    formatters.get(tz).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; });
    return { date: p.year + "-" + p.month + "-" + p.day, hour: Number(p.hour) };
  }
  const dayDiff = (a, b) => (Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY;

  async function getJson(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const r = await fetch(url, { signal: controller.signal });
      if (!r.ok) throw new Error("Weather request failed: " + r.status);
      const data = await r.json();
      if (data && data.error) throw new Error(data.reason || "Weather unavailable");
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  const cache = new Map();
  function cached(key, ttl, loader) {
    const now = Date.now();
    const mem = cache.get(key);
    if (mem && mem.expires > now) return mem.promise;
    try {
      const stored = JSON.parse(localStorage.getItem(PREFIX + key) || "null");
      if (stored && stored.expires > now) {
        const promise = Promise.resolve({ data: stored.data, saved: stored.saved });
        cache.set(key, { expires: stored.expires, promise });
        return promise;
      }
    } catch (err) { /* Storage may be unavailable. */ }
    const entry = { expires: now + 20000, promise: null };
    entry.promise = Promise.resolve().then(loader).then((data) => {
      const saved = Date.now();
      entry.expires = saved + ttl;
      try {
        localStorage.setItem(PREFIX + key, JSON.stringify({ data, saved, expires: entry.expires }));
      } catch (err) {
        try {
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.indexOf(PREFIX) === 0) {
              const item = JSON.parse(localStorage.getItem(k) || "null");
              if (!item || item.expires <= saved) localStorage.removeItem(k);
            }
          }
        } catch (ignore) { /* Keep the in-memory copy. */ }
      }
      return { data, saved };
    }).catch((err) => {
      entry.expires = Date.now() + 60000;
      throw err;
    });
    cache.set(key, entry);
    return entry.promise;
  }
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.indexOf(PREFIX) === 0) {
        let item = null;
        try { item = JSON.parse(localStorage.getItem(k) || "null"); } catch (err) { /* Remove invalid entry. */ }
        if (!item || item.expires <= Date.now()) localStorage.removeItem(k);
      }
    }
  } catch (err) { /* Storage may be unavailable. */ }

  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

  async function geocode(venue) {
    const a = venue.address || {};
    if (!a.city) throw new Error("Venue location unavailable");
    const key = "geo:" + [a.city, a.state || "", a.country || ""].map(norm).join("|");
    const result = await cached(key, GEO_TTL, async () => {
      const params = new URLSearchParams({ name: a.city, count: "20", language: "en", format: "json" });
      const data = await getJson("https://geocoding-api.open-meteo.com/v1/search?" + params);
      const country = norm(a.country);
      const uk = ["england","scotland","wales","northern ireland","united kingdom","uk"];
      const matches = (data.results || []).filter((r) => {
        if (country) {
          if (["usa","us","united states","united states of america"].includes(country)) {
            if (r.country_code !== "US") return false;
          } else if (uk.includes(country)) {
            if (r.country_code !== "GB") return false;
          } else if (country !== norm(r.country) && country !== norm(r.country_code)) return false;
        }
        if (a.state && (r.country_code === "US")) {
          const expected = states[String(a.state).toUpperCase()] || a.state;
          if (norm(r.admin1) !== norm(expected)) return false;
        }
        return n(r.latitude) != null && n(r.longitude) != null;
      });
      if (!matches.length) throw new Error("Venue location unavailable");
      const r = matches[0];
      return { lat: r.latitude, lon: r.longitude, timezone: r.timezone || "auto" };
    });
    return {
      id: "geo-" + result.data.lat + "," + result.data.lon,
      name: venue.fullName || venue.name || a.city,
      ...result.data,
      roof: venue.indoor === true ? "dome" : "outdoor",
      approximate: a.city
    };
  }

  function upcoming(game) {
    return game.state === "pre" && !["STATUS_POSTPONED","STATUS_CANCELED","STATUS_CANCELLED"].includes(game.statusName) && Number.isFinite(game.kickoff);
  }
  function inWindow(game, tz) {
    if (!upcoming(game)) return false;
    const now = Date.now();
    if (game.kickoff > now + 16 * DAY + (game.tbd ? DAY : 0)) return false;
    if (game.kickoff < now - (game.tbd ? 2 * DAY : 6 * HOUR)) return false;
    if (!tz || tz === "auto") return true;
    const target = game.tbd ? localParts(game.kickoff, "America/New_York").date : localParts(game.kickoff, tz).date;
    const diff = dayDiff(localParts(now, tz).date, target);
    return diff >= 0 && diff < 16 || (diff === -1 && !game.tbd && now - game.kickoff < 6 * HOUR);
  }

  async function resolve(game) {
    const known = window.PFHStadiums.find(game.venue, game.home, game.neutral);
    if (known) return known;
    const venue = game.venue || {};
    if (venue.indoor === true) return { name: venue.fullName || "Stadium", roof: "dome" };
    return geocode(venue);
  }

  function forecast(st) {
    const params = new URLSearchParams({
      latitude: String(st.lat),
      longitude: String(st.lon),
      hourly: "temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,is_day",
      temperature_unit: "fahrenheit",
      wind_speed_unit: "mph",
      precipitation_unit: "inch",
      timezone: st.timezone || "auto",
      timeformat: "unixtime",
      forecast_days: "16"
    });
    return cached("forecast:" + st.lat + "," + st.lon + ":" + st.timezone, TTL, async () => {
      const data = await getJson("https://api.open-meteo.com/v1/forecast?" + params);
      if (!data.hourly || !Array.isArray(data.hourly.time)) throw new Error("Forecast unavailable");
      return { hourly: data.hourly, timezone: data.timezone };
    });
  }

  const fields = ["temperature_2m","apparent_temperature","precipitation_probability","precipitation","wind_speed_10m","wind_gusts_10m","wind_direction_10m","weather_code","is_day"];
  function selectHours(game, st, data) {
    const h = data.hourly;
    const tz = st.timezone && st.timezone !== "auto" ? st.timezone : data.timezone || "UTC";
    const times = h.time.map((t) => Number(t) * 1000);
    let indexes = [];
    if (game.tbd) {
      const date = localParts(game.kickoff, "America/New_York").date;
      times.forEach((t, i) => {
        const p = localParts(t, tz);
        if (p.date === date && [12, 15, 18, 21].includes(p.hour)) indexes.push(i);
      });
    } else {
      const start = times.findIndex((t) => t <= game.kickoff && game.kickoff < t + HOUR);
      if (start >= 0) {
        for (let j = 0; j < 4; j++) {
          const i = start + j;
          if (i < times.length && times[i] === times[start] + j * HOUR) indexes.push(i);
        }
      }
    }
    const hours = indexes.map((i) => {
      const out = { time: times[i] };
      fields.forEach((f) => { out[f] = n(h[f]?.[i]); });
      // Accumulated precipitation and maximum gusts describe the preceding hour.
      // Use the next timestamp to describe the hour starting at this card's time.
      if (i + 1 < times.length && times[i + 1] === times[i] + HOUR) {
        ["precipitation_probability","precipitation","wind_gusts_10m"].forEach((f) => { out[f] = n(h[f]?.[i + 1]); });
      }
      return out;
    }).filter((x) => x.temperature_2m != null);
    return { hours, tz };
  }

  async function load(game) {
    if (!inWindow(game)) return { status: "outside" };
    const st = await resolve(game);
    if (st.roof === "dome") return { status: "dome", st };
    if (!inWindow(game, st.timezone)) return { status: "outside", st };
    const f = await forecast(st);
    const selected = selectHours(game, st, f.data);
    if (!selected.hours.length) return { status: "outside", st };
    return { status: "ok", st, ...selected, saved: f.saved };
  }

  function format(ms, tz, opts) {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, ...opts }).format(new Date(ms));
  }
  const roofNames = { outdoor: "Outdoor", dome: "Indoor", retractable: "Retractable roof" };
  const snowCodes = [71,73,75,77,85,86];

  function impact(hours) {
    const reasons = [];
    const winds = hours.filter((h) => h.wind_speed_10m != null && h.wind_speed_10m >= 15);
    if (winds.length) reasons.push("sustained wind up to " + Math.round(Math.max(...winds.map((h) => h.wind_speed_10m))) + " mph");
    const heavy = hours.filter((h) => [65,67,82].includes(h.weather_code) || (!snowCodes.includes(h.weather_code) && h.precipitation != null && h.precipitation >= 0.3));
    if (heavy.length) reasons.push("heavy rain");
    if (hours.some((h) => snowCodes.includes(h.weather_code))) reasons.push("snow");
    if (hours.some((h) => [95,96,99].includes(h.weather_code))) reasons.push("thunderstorms");
    if (!reasons.length) return "";
    return '<p class="wx-impact"><strong>Weather watch:</strong> Forecast shows ' + esc(reasons.join(", ")) + ' — conditions that can affect passing and totals.</p>';
  }

  function body(game, result) {
    if (!result || result.status === "loading") return '<p class="wx-message">Loading forecast…</p>';
    if (result.status === "error") return '<p class="wx-message">The forecast is unavailable right now. Please try again later.</p>';
    if (result.status === "outside") return '<p class="wx-message">A forecast is not available for this game yet. Forecasts cover up to 16 days.</p>';
    const st = result.st;
    const venue = game.venue?.fullName || st.name;
    const place = '<p class="wx-place"><strong>' + esc(venue) + '</strong><span class="wx-roof">' + esc(roofNames[st.roof] || "Outdoor") + '</span></p>';
    if (result.status === "dome") return place + '<p class="wx-indoor">Indoor — weather not a factor</p>';
    const hours = result.hours;
    const first = hours[0];
    const tz = result.tz;
    const c = condition(first.weather_code, first.is_day);
    const when = format(first.time, tz, { weekday: "long", month: "short", day: "numeric" });
    let html = place;
    if (game.tbd) {
      html += '<p class="wx-message">Kickoff time is TBD. Below is an outlook for ' + esc(when) + '; times are local to the stadium.</p>';
    } else {
      html += '<div class="wx-main"><div class="wx-main-condition">' + c.icon + '<div><small>Kickoff hour • ' +
        esc(format(first.time, tz, { weekday:"short", month:"short", day:"numeric", hour:"numeric" }) + tzSuffix(first.time, tz)) +
        '</small><div class="wx-temp">' + esc(val(first.temperature_2m, "°F")) + '</div><span>' + esc(c.label) + '</span></div></div>' +
        '<dl class="wx-details">' +
        detail("Feels like", val(first.apparent_temperature, "°F")) +
        detail("Wind", wind(first)) +
        detail("Wind gusts", val(first.wind_gusts_10m, " mph")) +
        detail("Precip. chance", val(first.precipitation_probability, "%")) +
        detail("Precipitation", val(first.precipitation, " in", 2)) +
        '</dl></div>';
    }
    if (st.roof === "retractable") html += '<p class="wx-roof-note">This is the outdoor forecast. The retractable roof may be closed, which would reduce the effect of weather.</p>';
    if (st.note) html += '<p class="wx-roof-note">' + esc(st.note) + '</p>';
    if (st.approximate) html += '<p class="wx-message">Approximate forecast for ' + esc(st.approximate) + ', the city where this venue is located.</p>';
    html += impact(hours);
    html += '<h3 class="wx-subhead">' + (game.tbd ? "Forecast for game day" : "Hourly forecast during the game") + '</h3><div class="wx-hours">';
    hours.forEach((h, i) => {
      const hc = condition(h.weather_code, h.is_day);
      html += '<div class="wx-hour' + (!game.tbd && i === 0 ? ' wx-hour-start' : '') + '">' +
        '<div class="wx-hour-head"><strong>' + esc(format(h.time, tz, { hour:"numeric" })) + '</strong>' +
        (!game.tbd && i === 0 ? '<span class="wx-kickoff">Kickoff</span>' : '') + '</div>' +
        '<div class="wx-hour-condition">' + hc.icon + '<div><strong>' + esc(val(h.temperature_2m,"°F")) + '</strong><span>' + esc(hc.label) + '</span></div></div>' +
        '<dl>' + detail("Feels like", val(h.apparent_temperature,"°F")) +
        detail("Wind", wind(h)) +
        detail("Gusts", val(h.wind_gusts_10m," mph")) +
        detail("Precip. chance", val(h.precipitation_probability,"%")) +
        detail("Precipitation", val(h.precipitation," in",2)) +
        '</dl></div>';
    });
    html += '</div>';
    html += '<p class="wx-source">Times are local to the stadium (' + esc(tz.replace(/_/g," ")) + '). Precipitation and gusts cover the hour beginning at the time shown. ' +
      'Wind direction indicates where the wind comes from. ' + attribution + '</p>';
    return html;
  }
  function tzSuffix(ms, tz) {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName:"short" }).formatToParts(new Date(ms)).find((x) => x.type === "timeZoneName");
    return p ? " " + p.value : "";
  }
  function detail(label, value) {
    return '<div><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>';
  }

  let matchup = null;
  function matchupSection(data) {
    const header = data.header || {};
    const comp = header.competitions?.[0] || {};
    const type = (comp.status || header.status || {}).type || {};
    const home = (comp.competitors || []).find((c) => c.homeAway === "home");
    const venue = data.gameInfo?.venue;
    const game = {
      id: String(header.id || comp.id || ""),
      state: type.completed ? "post" : type.state,
      statusName: type.name,
      kickoff: Date.parse(comp.date || comp.startDate || ""),
      tbd: comp.timeValid === false || header.timeValid === false,
      venue: venue && Object.keys(venue).length ? venue : (comp.venue || {}),
      home: home?.team?.abbreviation,
      neutral: Boolean(comp.neutralSite)
    };
    const known = window.PFHStadiums.find(game.venue, game.home, game.neutral);
    if (!inWindow(game, known?.roof === "dome" ? null : known?.timezone)) {
      matchup = null;
      return "";
    }
    const key = JSON.stringify([game.id, game.kickoff, game.tbd, game.venue.id, game.venue.fullName, game.venue.address]);
    if (!matchup || matchup.key !== key || (matchup.started && Date.now() - matchup.started > TTL)) {
      const current = { key, game, result: { status:"loading" }, started: Date.now() };
      matchup = current;
      load(game).then((result) => { current.result = result; }).catch((err) => {
        console.warn("Game-day weather unavailable:", err);
        current.result = { status:"error" };
      }).then(() => {
        if (matchup !== current) return;
        const el = document.getElementById("matchup-weather-body");
        if (el) {
          el.innerHTML = body(current.game, current.result);
          el.setAttribute("aria-busy","false");
        }
      });
    }
    return '<section class="boxscore-section matchup-section wx-section" id="matchup-weather"><h2>Game-Day Weather</h2><div id="matchup-weather-body" aria-busy="' +
      (matchup.result.status === "loading" ? "true" : "false") + '">' + body(game, matchup.result) + '</div></section>';
  }

  let cardVersion = 0;
  function renderCards(container, lines) {
    // Only betting.html loads this module.
    const version = ++cardVersion;
    const source = document.getElementById("betting-weather-source");
    if (source) source.hidden = true;
    lines.forEach((line) => {
      const event = line.weatherEvent;
      if (!event) return;
      const comp = event.competitions?.[0] || {};
      const type = event.status?.type || comp.status?.type || {};
      const home = (comp.competitors || []).find((c) => c.homeAway === "home");
      const game = {
        state: type.completed ? "post" : type.state,
        statusName: type.name,
        kickoff: Date.parse(event.date || comp.startDate || comp.date || ""),
        tbd: event.timeValid === false || comp.timeValid === false,
        venue: comp.venue || {},
        home: home?.team?.abbreviation,
        neutral: Boolean(comp.neutralSite)
      };
      const known = window.PFHStadiums.find(game.venue, game.home, game.neutral);
      if (known && known.roof !== "outdoor") return;
      if (!known && game.venue.indoor === true) return;
      if (!inWindow(game, known?.timezone)) return;
      load(game).then((r) => {
        if (version !== cardVersion || r.status !== "ok" || r.st.roof !== "outdoor") return;
        const chip = Array.from(container.querySelectorAll("[data-weather-game]")).find((el) => el.dataset.weatherGame === String(line.id));
        if (!chip) return;
        const h = r.hours[0];
        const c = condition(h.weather_code, h.is_day);
        const label = (game.tbd ? "Forecast at " + format(h.time, r.tz, { hour:"numeric" }) + " stadium time" : "Kickoff forecast") +
          ": " + val(h.temperature_2m,"°F") + ", " + c.label + ", wind " + wind(h);
        chip.innerHTML = c.icon + '<span>' + esc(val(h.temperature_2m,"°F")) + '</span><span class="wx-chip-wind">' +
          (game.tbd ? esc(format(h.time,r.tz,{hour:"numeric"})) + " • " : "") + 'Wind ' + esc(val(h.wind_speed_10m," mph")) + '</span>';
        chip.title = label;
        chip.setAttribute("aria-label", label);
        chip.hidden = false;
        if (source) source.hidden = false;
      }).catch((err) => console.warn("Betting weather unavailable:", err));
    });
  }
  function cardChip(id) {
    return '<div class="wx-chip" data-weather-game="' + esc(id) + '" hidden></div>';
  }

  window.PFHWeather = { matchupSection, renderCards, cardChip };
})();
