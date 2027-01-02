/* Pro Football Uncensored - ESPN fetch with saved-copy fallback.
   Pages call PFUEspn.fetchJson(url) instead of fetch(url). ESPN is always tried
   first (about 6 second timeout). Only when ESPN fails (network error, CORS
   failure, timeout, non-200 response, or invalid JSON) is the matching copy in
   data/espn/ used, and a small note says how old that copy is.
   File names must match backup_name() in scripts/fetch_espn_backup.py. */
(function () {
  "use strict";

  var LIVE_TIMEOUT_MS = 6000;
  var BACKUP_DIR = "data/espn/";
  var fallbackUrls = new Map(); // url -> fetched_at of the copy in use
  var listeners = [];

  function backupPath(url) {
    var u;
    try { u = new URL(url, window.location.href); } catch (err) { return null; }
    var q = u.searchParams;
    var host = u.hostname;
    var path = u.pathname;
    var m;
    if (host === "site.api.espn.com" && path === "/apis/site/v2/sports/football/nfl/scoreboard") {
      if (!q.toString()) return "scoreboard.json";
      if (q.has("dates")) return "scoreboard-dates-" + q.get("dates") + ".json";
      if (q.has("seasontype") && q.has("week")) return "scoreboard-seasontype-" + q.get("seasontype") + "-week-" + q.get("week") + ".json";
      return null;
    }
    if (host === "site.api.espn.com" && path === "/apis/v2/sports/football/nfl/standings") return "standings.json";
    if (host === "site.api.espn.com" && path === "/apis/site/v3/sports/football/nfl/leaders") return "leaders.json";
    if (host === "site.api.espn.com" && path === "/apis/site/v2/sports/football/nfl/summary") {
      return q.get("event") ? "summary-" + q.get("event") + ".json" : null;
    }
    m = path.match(/^\/apis\/site\/v2\/sports\/football\/nfl\/teams\/(\d+)\/schedule$/);
    if (host === "site.api.espn.com" && m) return q.get("season") ? "schedules-" + q.get("season") + ".json" : null;
    m = path.match(/^\/v2\/sports\/football\/leagues\/nfl\/events\/(\d+)\/competitions\/\d+\/odds$/);
    if (host === "sports.core.api.espn.com" && m) return "closing-odds.json";
    if (host === "site.web.api.espn.com" && path === "/apis/common/v3/sports/football/nfl/statistics/byathlete") {
      var cat = String(q.get("category") || "").replace(":", "-");
      return "byathlete-" + cat + "-q" + (q.get("isqualified") === "true" ? "1" : "0") + "-p" + (q.get("page") || "1") + ".json";
    }
    return null;
  }

  function httpError(status, message) {
    var error = new Error(message || ("Request failed: " + status));
    error.status = status;
    return error;
  }

  function fetchLive(url, options) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, LIVE_TIMEOUT_MS);
    var init = { signal: controller.signal };
    if (options && options.cache) init.cache = options.cache;
    return fetch(url, init).then(function (res) {
      if (!res.ok) throw httpError(res.status, options && options.errorPrefix ? options.errorPrefix + res.status : undefined);
      return res.json();
    }).finally(function () { clearTimeout(timer); });
  }

  var bundleCache = new Map();

  function loadBackupFile(name) {
    return fetch(BACKUP_DIR + name, { cache: "no-cache" }).then(function (res) {
      if (!res.ok) throw new Error("Backup missing: " + res.status);
      return res.json();
    }).then(function (saved) {
      if (!saved || typeof saved !== "object" || !("data" in saved)) throw new Error("Backup invalid");
      return saved;
    });
  }

  function fetchBackup(url, name) {
    var pathname = new URL(url, window.location.href).pathname;
    var bundled = name.indexOf("schedules-") === 0 || name === "closing-odds.json";
    if (!bundled) return loadBackupFile(name);
    if (!bundleCache.has(name)) {
      bundleCache.set(name, loadBackupFile(name).catch(function (err) {
        bundleCache.delete(name);
        throw err;
      }));
    }
    return bundleCache.get(name).then(function (saved) {
      var data;
      if (name === "closing-odds.json") {
        var odds = pathname.match(/\/events\/(\d+)\/competitions\/\d+\/odds$/);
        data = odds && saved.data.games ? saved.data.games[odds[1]] : null;
      } else {
        var team = pathname.match(/\/teams\/(\d+)\/schedule$/);
        data = team && saved.data.teams ? saved.data.teams[team[1]] : null;
      }
      if (!data) throw new Error("Backup entry missing");
      return { fetched_at: saved.fetched_at, data: data };
    });
  }

  function formatCT(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    var opts = { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" };
    var day = function (x) { return x.toLocaleDateString("en-US", { timeZone: "America/Chicago" }); };
    var text = "";
    if (day(d) !== day(new Date())) {
      text += d.toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" }) + ", ";
    }
    return text + d.toLocaleTimeString("en-US", opts) + " CT";
  }

  function noteText() {
    var oldest = null;
    fallbackUrls.forEach(function (stamp) {
      var t = Date.parse(stamp);
      if (Number.isFinite(t) && (oldest === null || t < oldest)) oldest = t;
    });
    var when = oldest === null ? "" : formatCT(new Date(oldest).toISOString());
    return "Live feed unavailable, showing data as of " + (when || "the last saved update");
  }

  function renderNote() {
    var note = document.getElementById("espn-fallback-note");
    if (!fallbackUrls.size) {
      if (note) note.remove();
      return;
    }
    if (!note) {
      note = document.createElement("p");
      note.id = "espn-fallback-note";
      note.className = "espn-fallback-note";
      note.setAttribute("role", "status");
      var main = document.querySelector("main");
      if (main) main.insertBefore(note, main.firstChild);
      else document.body.appendChild(note);
    }
    var text = noteText();
    if (note.textContent !== text) note.textContent = text;
  }

  function markFallback(url, saved) {
    fallbackUrls.set(url, saved.fetched_at || "");
    if (document.body) renderNote();
    else document.addEventListener("DOMContentLoaded", renderNote, { once: true });
    listeners.forEach(function (fn) { try { fn(saved); } catch (err) { /* ignore */ } });
  }

  function clearFallback(url) {
    if (fallbackUrls.delete(url)) renderNote();
  }

  /* options: { cache: "no-store" | "no-cache", errorPrefix: "..." } */
  function fetchJson(url, options) {
    return fetchLive(url, options).then(function (data) {
      clearFallback(url);
      return data;
    }, function (liveError) {
      var name = backupPath(url);
      // A 404 means ESPN answered and the game or page does not exist, so keep
      // the page's own "not found" handling instead of substituting a copy.
      if (!name || (liveError && liveError.status === 404)) throw liveError;
      return fetchBackup(url, name).then(function (saved) {
        console.info("ESPN unavailable (" + (liveError && liveError.message) + "); using saved copy " + name);
        markFallback(url, saved);
        return saved.data;
      }, function () {
        throw liveError;
      });
    });
  }

  window.PFUEspn = {
    fetchJson: fetchJson,
    backupPath: backupPath,
    isFallback: function () { return fallbackUrls.size > 0; },
    fallbackInfo: function (url) { return fallbackUrls.has(url) ? { fetched_at: fallbackUrls.get(url) } : null; },
    onFallback: function (fn) { listeners.push(fn); },
    noteText: noteText
  };
})();
