// NFL stadium locations and roof types. ESPN venue IDs come from the 2026 scoreboards;
// coordinates and roof descriptions were checked against Wikipedia and Wikidata.
// SoFi Stadium and Wembley are listed as outdoor because their playing areas are exposed.
(function () {
  const stadiums = [
    {"id": "3970", "name": "State Farm Stadium", "teams": ["ARI"], "lat": 33.5275, "lon": -112.2625, "timezone": "America/Phoenix", "roof": "retractable"}, // https://en.wikipedia.org/wiki/State_Farm_Stadium
    {"id": "5348", "name": "Mercedes-Benz Stadium", "teams": ["ATL"], "lat": 33.75528, "lon": -84.40083, "timezone": "America/New_York", "roof": "retractable"}, // https://en.wikipedia.org/wiki/Mercedes-Benz_Stadium
    {"id": "3814", "name": "M&T Bank Stadium", "teams": ["BAL"], "lat": 39.27806, "lon": -76.62278, "timezone": "America/New_York", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/M&T_Bank_Stadium
    {"id": "11938", "name": "Highmark Stadium", "teams": ["BUF"], "lat": 42.77297, "lon": -78.79219, "timezone": "America/New_York", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Highmark_Stadium
    {"id": "3628", "name": "Bank of America Stadium", "teams": ["CAR"], "lat": 35.22583, "lon": -80.85278, "timezone": "America/New_York", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Bank_of_America_Stadium
    {"id": "3933", "name": "Soldier Field", "teams": ["CHI"], "lat": 41.8625, "lon": -87.61667, "timezone": "America/Chicago", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Soldier_Field
    {"id": "3874", "name": "Paycor Stadium", "teams": ["CIN"], "lat": 39.09544, "lon": -84.51604, "timezone": "America/New_York", "roof": "outdoor", "aliases": ["Paul Brown Stadium"]}, // https://en.wikipedia.org/wiki/Paycor_Stadium
    {"id": "3679", "name": "Huntington Bank Field", "teams": ["CLE"], "lat": 41.50611, "lon": -81.69944, "timezone": "America/New_York", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Huntington_Bank_Field
    {"id": "3687", "name": "AT&T Stadium", "teams": ["DAL"], "lat": 32.74769, "lon": -97.09288, "timezone": "America/Chicago", "roof": "retractable"}, // https://en.wikipedia.org/wiki/AT&T_Stadium
    {"id": "3937", "name": "Empower Field at Mile High", "teams": ["DEN"], "lat": 39.74389, "lon": -105.02, "timezone": "America/Denver", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Empower_Field_at_Mile_High
    {"id": "3727", "name": "Ford Field", "teams": ["DET"], "lat": 42.34, "lon": -83.04556, "timezone": "America/Detroit", "roof": "dome"}, // https://en.wikipedia.org/wiki/Ford_Field
    {"id": "3798", "name": "Lambeau Field", "teams": ["GB"], "lat": 44.50139, "lon": -88.06222, "timezone": "America/Chicago", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Lambeau_Field
    {"id": "3891", "name": "Reliant Stadium", "teams": ["HOU"], "lat": 29.68472, "lon": -95.41083, "timezone": "America/Chicago", "roof": "retractable", "aliases": ["NRG Stadium"]}, // https://en.wikipedia.org/wiki/Reliant_Stadium
    {"id": "3812", "name": "Lucas Oil Stadium", "teams": ["IND"], "lat": 39.76006, "lon": -86.16381, "timezone": "America/Indiana/Indianapolis", "roof": "retractable"}, // https://en.wikipedia.org/wiki/Lucas_Oil_Stadium
    {"id": "3712", "name": "EverBank Stadium", "teams": ["JAX"], "lat": 30.32389, "lon": -81.6375, "timezone": "America/New_York", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/EverBank_Stadium
    {"id": "3622", "name": "Arrowhead Stadium", "teams": ["KC"], "lat": 39.04889, "lon": -94.48389, "timezone": "America/Chicago", "roof": "outdoor", "aliases": ["GEHA Field at Arrowhead Stadium"]}, // https://en.wikipedia.org/wiki/Arrowhead_Stadium
    {"id": "7065", "name": "SoFi Stadium", "teams": ["LAR", "LAC"], "lat": 33.9504, "lon": -118.338, "timezone": "America/Los_Angeles", "roof": "outdoor", "note": "SoFi Stadium has a fixed canopy with open sides, so outdoor weather can still affect play."}, // https://en.wikipedia.org/wiki/SoFi_Stadium
    {"id": "6501", "name": "Allegiant Stadium", "teams": ["LV"], "lat": 36.09078, "lon": -115.183, "timezone": "America/Los_Angeles", "roof": "dome"}, // https://en.wikipedia.org/wiki/Allegiant_Stadium
    {"id": "3948", "name": "Hard Rock Stadium", "teams": ["MIA"], "lat": 25.95806, "lon": -80.23889, "timezone": "America/New_York", "roof": "outdoor", "note": "Hard Rock Stadium has a partial canopy, but the stadium is open to outdoor weather."}, // https://en.wikipedia.org/wiki/Hard_Rock_Stadium
    {"id": "5239", "name": "U.S. Bank Stadium", "teams": ["MIN"], "lat": 44.97389, "lon": -93.25806, "timezone": "America/Chicago", "roof": "dome"}, // https://en.wikipedia.org/wiki/U.S._Bank_Stadium
    {"id": "3738", "name": "Gillette Stadium", "teams": ["NE"], "lat": 42.09094, "lon": -71.26434, "timezone": "America/New_York", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Gillette_Stadium
    {"id": "3493", "name": "Caesars Superdome", "teams": ["NO"], "lat": 29.95083, "lon": -90.08111, "timezone": "America/Chicago", "roof": "dome", "aliases": ["Mercedes-Benz Superdome"]}, // https://en.wikipedia.org/wiki/Caesars_Superdome
    {"id": "3839", "name": "MetLife Stadium", "teams": ["NYG", "NYJ"], "lat": 40.81361, "lon": -74.07444, "timezone": "America/New_York", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/MetLife_Stadium
    {"id": "3806", "name": "Lincoln Financial Field", "teams": ["PHI"], "lat": 39.90089, "lon": -75.16776, "timezone": "America/New_York", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Lincoln_Financial_Field
    {"id": "3752", "name": "Acrisure Stadium", "teams": ["PIT"], "lat": 40.44667, "lon": -80.01583, "timezone": "America/New_York", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Acrisure_Stadium
    {"id": "3673", "name": "Lumen Field", "teams": ["SEA"], "lat": 47.59528, "lon": -122.33167, "timezone": "America/Los_Angeles", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Lumen_Field
    {"id": "4738", "name": "Levi's Stadium", "teams": ["SF"], "lat": 37.4034, "lon": -121.97, "timezone": "America/Los_Angeles", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Levi%27s_Stadium
    {"id": "3886", "name": "Raymond James Stadium", "teams": ["TB"], "lat": 27.97583, "lon": -82.50333, "timezone": "America/New_York", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Raymond_James_Stadium
    {"id": "3810", "name": "Nissan Stadium", "teams": ["TEN"], "lat": 36.16639, "lon": -86.77139, "timezone": "America/Chicago", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Nissan_Stadium_%28Nashville%29
    {"id": "3719", "name": "Northwest Stadium", "teams": ["WSH"], "lat": 38.90778, "lon": -76.86444, "timezone": "America/New_York", "roof": "outdoor", "aliases": ["FedExField", "Commanders Field"]}, // https://en.wikipedia.org/wiki/Northwest_Stadium
    {"id": "1353", "name": "Santiago Bernabéu", "teams": [], "lat": 40.45306, "lon": -3.68835, "timezone": "Europe/Madrid", "roof": "retractable", "aliases": ["Bernabéu", "Estadio Santiago Bernabéu"]}, // https://en.wikipedia.org/wiki/Bernab%C3%A9u_%28stadium%29
    {"id": "11931", "name": "Maracanã Stadium", "teams": [], "lat": -22.91222, "lon": -43.23028, "timezone": "America/Sao_Paulo", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Maracan%C3%A3_Stadium
    {"id": "11930", "name": "FC Bayern Munich Stadium", "teams": [], "lat": 48.21878, "lon": 11.62475, "timezone": "Europe/Berlin", "roof": "outdoor", "aliases": ["Allianz Arena", "Munich Football Arena"]}, // https://en.wikipedia.org/wiki/Allianz_Arena
    {"id": "2455", "name": "Wembley Stadium", "teams": [], "lat": 51.55556, "lon": -0.27944, "timezone": "Europe/London", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Wembley_Stadium
    {"id": "5534", "name": "Tottenham Hotspur Stadium", "teams": [], "lat": 51.60444, "lon": -0.06639, "timezone": "Europe/London", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Tottenham_Hotspur_Stadium
    {"id": "9119", "name": "Melbourne Cricket Ground", "teams": [], "lat": -37.81994, "lon": 144.98345, "timezone": "Australia/Melbourne", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Melbourne_Cricket_Ground
    {"id": "1781", "name": "Stade de France", "teams": [], "lat": 48.92444, "lon": 2.36, "timezone": "Europe/Paris", "roof": "outdoor"}, // https://en.wikipedia.org/wiki/Stade_de_France
    {"id": "8219", "name": "Estadio Banorte", "teams": [], "lat": 19.30306, "lon": -99.15056, "timezone": "America/Mexico_City", "roof": "outdoor", "aliases": ["Estadio Azteca", "Estadio Banorte (Azteca)"]}, // https://en.wikipedia.org/wiki/Estadio_Azteca
  ];

  const normalize = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const byId = new Map(stadiums.map((s) => [s.id, s]));
  const byName = new Map();
  stadiums.forEach((s) => [s.name, ...(s.aliases || [])].forEach((n) => byName.set(normalize(n), s)));
  const byTeam = new Map();
  stadiums.forEach((s) => s.teams.forEach((t) => byTeam.set(t, s)));

  function find(venue, homeAbbr, neutral) {
    venue = venue || {};
    if (venue.id != null && byId.has(String(venue.id))) return byId.get(String(venue.id));
    const name = normalize(venue.fullName || venue.name);
    if (name && byName.has(name)) return byName.get(name);
    // Only use the home team's stadium when ESPN gives no venue at all.
    if (!neutral && !name && venue.id == null && !venue.address?.city) {
      const team = String(homeAbbr || "").toUpperCase();
      return byTeam.get(team === "WAS" ? "WSH" : team === "JAC" ? "JAX" : team === "LA" ? "LAR" : team) || null;
    }
    return null;
  }

  window.PFHStadiums = { stadiums, byId, byTeam, find };
})();
