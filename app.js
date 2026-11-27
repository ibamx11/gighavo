(() => {
  "use strict";

  const CFG = window.APP_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const DEFAULT_CITY = { name: "Ташкент", country: "Узбекистан", admin: "", lat: 41.2646, lon: 69.2163 };

  // ---------- storage helpers ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  function deviceId() {
    let id = store.get("deviceId", null);
    if (!id) {
      id = (crypto.randomUUID && crypto.randomUUID()) ||
        "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
          (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
      store.set("deviceId", id);
    }
    return id;
  }

  // ---------- Supabase RPC ----------
  async function rpc(fn, args) {
    if (!CFG.SUPABASE_URL) throw new Error("no supabase");
    const r = await fetch(`${CFG.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: CFG.SUPABASE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(args || {}),
    });
    if (!r.ok) throw new Error(`${fn}: ${r.status}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }

  // ---------- utils ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const round = (n) => Math.round(n);
  const fmtT = (n) => `${round(n) || 0}°`;
  const hhmm = (iso) => iso.slice(11, 16);
  const dayName = (dateStr, i) => {
    if (i === 0) return "Сегодня";
    if (i === 1) return "Завтра";
    const d = new Date(dateStr + "T12:00:00");
    const s = d.toLocaleDateString("ru-RU", { weekday: "short" });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const dayDate = (dateStr) => new Date(dateStr + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 3200);
  }

  // ---------- weather codes ----------
  const WMO = {
    0: ["Ясно", "clear"], 1: ["Преимущественно ясно", "clear"], 2: ["Переменная облачность", "partly"], 3: ["Пасмурно", "cloudy"],
    45: ["Туман", "fog"], 48: ["Изморозь, туман", "fog"],
    51: ["Слабая морось", "drizzle"], 53: ["Морось", "drizzle"], 55: ["Сильная морось", "drizzle"],
    56: ["Ледяная морось", "drizzle"], 57: ["Сильная ледяная морось", "drizzle"],
    61: ["Небольшой дождь", "rain"], 63: ["Дождь", "rain"], 65: ["Сильный дождь", "rain"],
    66: ["Ледяной дождь", "rain"], 67: ["Сильный ледяной дождь", "rain"],
    71: ["Небольшой снег", "snow"], 73: ["Снег", "snow"], 75: ["Сильный снег", "snow"], 77: ["Снежная крупа", "snow"],
    80: ["Небольшой ливень", "rain"], 81: ["Ливень", "rain"], 82: ["Сильный ливень", "rain"],
    85: ["Снегопад", "snow"], 86: ["Сильный снегопад", "snow"],
    95: ["Гроза", "storm"], 96: ["Гроза с градом", "storm"], 99: ["Сильная гроза с градом", "storm"],
  };
  const wmo = (c) => WMO[c] || ["—", "cloudy"];

  // ---------- SVG icons ----------
  const SUN = `<g><circle cx="32" cy="32" r="11" fill="#FFD25A"/><g stroke="#FFD25A" stroke-width="3.5" stroke-linecap="round">
    <path d="M32 9v6M32 49v6M9 32h6M49 32h6M15.7 15.7l4.2 4.2M44.1 44.1l4.2 4.2M15.7 48.3l4.2-4.2M44.1 19.9l4.2-4.2"/></g></g>`;
  const MOON = `<path d="M40 14a18 18 0 1 0 12 30A16 16 0 0 1 40 14z" fill="#F4E7B3"/>`;
  const cloud = (fill = "#fff", op = 1) =>
    `<path d="M19 50h27a11 11 0 0 0 1.5-21.9A15 15 0 0 0 19.3 26 12 12 0 0 0 19 50z" fill="${fill}" opacity="${op}"/>`;
  const drops = (n = 3, col = "#7CC8FF") => {
    const xs = n === 2 ? [26, 38] : [22, 32, 42];
    return `<g stroke="${col}" stroke-width="3" stroke-linecap="round">${xs.map((x) => `<path d="M${x} 53l-3 7"/>`).join("")}</g>`;
  };
  const flakes = () => `<g fill="#fff">${[[22, 56], [32, 59], [42, 56]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6"/>`).join("")}</g>`;
  const bolt = `<path d="M34 44l-7 11h6l-3 8 10-13h-6l4-6z" fill="#FFD25A"/>`;
  const fogLines = `<g stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".9"><path d="M12 26h40M8 34h44M14 42h38M18 50h30"/></g>`;

  function icon(code, isDay = 1) {
    const kind = wmo(code)[1];
    const sky = isDay ? SUN : MOON;
    let body;
    switch (kind) {
      case "clear": body = code === 1 ? `${sky}<g transform="translate(18 18) scale(.55)">${cloud("#fff", .9)}</g>` : sky; break;
      case "partly": body = `<g transform="translate(-8 -8) scale(.9)">${sky}</g><g transform="translate(4 4)">${cloud()}</g>`; break;
      case "cloudy": body = `<g transform="translate(-6 -6) scale(.8)">${cloud("#DCE6F0")}</g><g transform="translate(4 2)">${cloud()}</g>`; break;
      case "fog": body = fogLines; break;
      case "drizzle": body = `<g transform="translate(0 -6)">${cloud()}</g>${drops(2)}`; break;
      case "rain": body = `<g transform="translate(0 -6)">${cloud("#E8EEF5")}</g>${drops(3)}`; break;
      case "snow": body = `<g transform="translate(0 -6)">${cloud()}</g>${flakes()}`; break;
      case "storm": body = `<g transform="translate(0 -8)">${cloud("#C9D2DE")}</g>${bolt}`; break;
      default: body = cloud();
    }
    return `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">${body}</svg>`;
  }

  const ICO = {
    wind: `<svg viewBox="0 0 24 24"><path d="M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h8"/></svg>`,
    drop: `<svg viewBox="0 0 24 24"><path d="M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12z"/></svg>`,
    gauge: `<svg viewBox="0 0 24 24"><path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-6"/></svg>`,
    eye: `<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`,
    sun: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/></svg>`,
    sunrise: `<svg viewBox="0 0 24 24"><path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 3v6M9 6l3-3 3 3"/></svg>`,
    cloud: `<svg viewBox="0 0 24 24"><path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9a4.5 4.5 0 0 0 1 9z"/></svg>`,
    leaf: `<svg viewBox="0 0 24 24"><path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19l8-8"/></svg>`,
    umbrella: `<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 18 0zM12 12v7a2 2 0 0 0 4 0"/></svg>`,
  };

  // ---------- particles / theme ----------
  function setTheme(code, isDay) {
    const kind = wmo(code)[1];
    let theme;
    if (kind === "storm") theme = "storm";
    else if (kind === "rain" || kind === "drizzle") theme = "rain";
    else if (kind === "snow") theme = "snow";
    else if (kind === "fog") theme = "fog";
    else if (kind === "cloudy") theme = isDay ? "cloudy-day" : "cloudy-night";
    else theme = isDay ? "clear-day" : "clear-night";
    document.body.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(document.body).getPropertyValue("--bg1").trim() || "#1e3c72";

    const p = $("particles");
    p.innerHTML = "";
    const rnd = (a, b) => a + Math.random() * (b - a);
    let html = "";
    if (theme === "rain" || theme === "storm") {
      const n = code >= 63 ? 90 : 45;
      for (let i = 0; i < n; i++)
        html += `<span class="drop" style="left:${rnd(0, 100)}%;animation-duration:${rnd(0.5, 0.9)}s;animation-delay:-${rnd(0, 1)}s;opacity:${rnd(0.3, 0.8)}"></span>`;
    } else if (theme === "snow") {
      for (let i = 0; i < 70; i++) {
        const s = rnd(2, 6);
        html += `<span class="flake" style="left:${rnd(-5, 100)}%;width:${s}px;height:${s}px;animation-duration:${rnd(6, 14)}s;animation-delay:-${rnd(0, 14)}s"></span>`;
      }
    } else if (theme === "clear-night" || theme === "cloudy-night") {
      for (let i = 0; i < 60; i++)
        html += `<span class="star" style="left:${rnd(0, 100)}%;top:${rnd(0, 60)}%;animation-delay:-${rnd(0, 3)}s;opacity:${rnd(0.3, 1)}"></span>`;
    }
    p.innerHTML = html;
  }

  // ---------- API ----------
  async function fetchWeather(lat, lon) {
    const u = new URL("https://api.open-meteo.com/v1/forecast");
    u.search = new URLSearchParams({
      latitude: lat, longitude: lon, timezone: "auto", forecast_days: "7", wind_speed_unit: "ms",
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,dew_point_2m",
      hourly: "temperature_2m,precipitation_probability,weather_code,is_day,uv_index",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max",
    });
    const r = await fetch(u);
    if (!r.ok) throw new Error("weather " + r.status);
    return r.json();
  }
  async function fetchAir(lat, lon) {
    try {
      const u = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=european_aqi,pm2_5,pm10&timezone=auto`;
      const r = await fetch(u);
      if (!r.ok) return null;
      return (await r.json()).current;
    } catch { return null; }
  }
  async function geocode(q) {
    const u = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=7&language=ru&format=json`;
    const r = await fetch(u);
    if (!r.ok) return [];
    const j = await r.json();
    return (j.results || []).map((x) => ({
      name: x.name, country: x.country || "", admin: x.admin1 || "", lat: x.latitude, lon: x.longitude,
    }));
  }
  async function reverseGeocode(lat, lon) {
    try {
      const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=ru`);
      const j = await r.json();
      return { name: j.city || j.locality || j.principalSubdivision || "Моё место", country: j.countryName || "", admin: j.principalSubdivision || "" };
    } catch { return { name: "Моё место", country: "", admin: "" }; }
  }

  // ---------- state ----------
  let current = null;       // city object
  let favorites = [];       // [{id,name,country,lat,lon}]
  const DEV = deviceId();

  const sameCity = (a, b) => a && b && Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

  // ---------- render ----------
  function renderHero(city, w, air) {
    const c = w.current;
    const [label] = wmo(c.weather_code);
    $("cityName").textContent = city.name;
    const localTime = hhmm(c.time);
    $("cityMeta").textContent = [city.admin && city.admin !== city.name ? city.admin : "", city.country, `местное время ${localTime}`].filter(Boolean).join(" · ");
    $("heroIcon").innerHTML = icon(c.weather_code, c.is_day);
    $("temp").textContent = fmtT(c.temperature_2m);
    $("cond").textContent = label;
    const d0 = w.daily;
    $("feels").textContent = `Ощущается как ${fmtT(c.apparent_temperature)} · ↑${fmtT(d0.temperature_2m_max[0])} ↓${fmtT(d0.temperature_2m_min[0])}`;
    $("summary").textContent = buildSummary(w, air);
    document.title = `${fmtT(c.temperature_2m)} ${city.name} — Погода`;
    $("brandIcon").innerHTML = icon(c.weather_code, c.is_day);
    updateFavBtn();
  }

  function buildSummary(w) {
    const d = w.daily, c = w.current;
    const parts = [];
    const pp = d.precipitation_probability_max[0];
    const [label] = wmo(d.weather_code[0]);
    parts.push(`Сегодня: ${label.toLowerCase()}, от ${fmtT(d.temperature_2m_min[0])} до ${fmtT(d.temperature_2m_max[0])}.`);
    if (pp >= 60) parts.push(`Вероятность осадков ${pp}% — возьмите зонт ☂️`);
    else if (pp >= 30) parts.push(`Возможны осадки (${pp}%).`);
    if (c.wind_gusts_10m >= 12) parts.push(`Порывы ветра до ${round(c.wind_gusts_10m)} м/с.`);
    const uv = d.uv_index_max[0];
    if (uv >= 6) parts.push(`Высокий УФ-индекс (${uv.toFixed(0)}) — нужна защита от солнца.`);
    const diff = d.temperature_2m_max[1] - d.temperature_2m_max[0];
    if (Math.abs(diff) >= 3) parts.push(`Завтра ${diff > 0 ? "теплее" : "холоднее"} на ${round(Math.abs(diff))}°.`);
    return parts.join(" ");
  }

  function renderHourly(w) {
    const h = w.hourly;
    const nowKey = w.current.time.slice(0, 13);
    let start = h.time.findIndex((t) => t.slice(0, 13) === nowKey);
    if (start < 0) start = 0;
    let html = "";
    for (let i = start; i < Math.min(start + 25, h.time.length); i++) {
      const isNow = i === start;
      const p = h.precipitation_probability[i];
      const t = h.time[i];
      const label = isNow ? "Сейчас" : (hhmm(t) === "00:00" ? dayDate(t.slice(0, 10)) : hhmm(t));
      html += `<div class="hour${isNow ? " now" : ""}">
        <span class="t">${label}</span>
        <span class="ico">${icon(h.weather_code[i], h.is_day[i])}</span>
        <span class="v">${fmtT(h.temperature_2m[i])}</span>
        <span class="p">${p >= 10 ? `💧${p}%` : ""}</span>
      </div>`;
    }
    $("hourly").innerHTML = html;
    $("hourly").scrollLeft = 0;
  }

  function renderDaily(w) {
    const d = w.daily;
    const lo = Math.min(...d.temperature_2m_min), hi = Math.max(...d.temperature_2m_max);
    const span = Math.max(hi - lo, 1);
    let html = "";
    d.time.forEach((t, i) => {
      const a = ((d.temperature_2m_min[i] - lo) / span) * 100;
      const b = ((d.temperature_2m_max[i] - lo) / span) * 100;
      const pp = d.precipitation_probability_max[i];
      html += `<li class="day" title="${esc(wmo(d.weather_code[i])[0])}">
        <span class="name">${dayName(t, i)}<small>${dayDate(t)}</small></span>
        <span class="ico">${icon(d.weather_code[i], 1)}</span>
        <span class="lo">${fmtT(d.temperature_2m_min[i])}</span>
        <span><span class="range"><i style="left:${a}%;right:${100 - b}%"></i></span>${pp >= 20 ? `<div class="pr">💧${pp}%</div>` : ""}</span>
        <span class="hi">${fmtT(d.temperature_2m_max[i])}</span>
      </li>`;
    });
    $("daily").innerHTML = html;
  }

  function windDir(deg) {
    const dirs = ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"];
    return dirs[Math.round(deg / 45) % 8];
  }
  function uvText(u) {
    if (u < 3) return ["Низкий", "#6fdc8c"];
    if (u < 6) return ["Умеренный", "#ffd25a"];
    if (u < 8) return ["Высокий", "#ff9f43"];
    if (u < 11) return ["Очень высокий", "#ff5e57"];
    return ["Экстремальный", "#b36bff"];
  }
  function aqiText(a) {
    if (a <= 20) return ["Отличное", "#6fdc8c"];
    if (a <= 40) return ["Хорошее", "#b6e36b"];
    if (a <= 60) return ["Умеренное", "#ffd25a"];
    if (a <= 80) return ["Плохое", "#ff9f43"];
    if (a <= 100) return ["Очень плохое", "#ff5e57"];
    return ["Опасное", "#b36bff"];
  }

  function renderDetails(w, air) {
    const c = w.current, d = w.daily, h = w.hourly;
    const nowIdx = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === c.time.slice(0, 13)));
    const uvNow = h.uv_index[nowIdx] ?? 0;
    const [uvL, uvC] = uvText(uvNow);
    const mm = round(c.pressure_msl * 0.750062);
    const vis = c.visibility != null ? (c.visibility >= 10000 ? "10+" : (c.visibility / 1000).toFixed(1)) : "—";
    const tiles = [
      { ico: ICO.wind, lbl: "Ветер", val: `${round(c.wind_speed_10m)}<small>м/с</small>`,
        note: `<svg class="compass" viewBox="0 0 24 24" style="transform:rotate(${c.wind_direction_10m + 180}deg)"><path d="M12 3l5 16-5-4-5 4z" fill="#fff"/></svg> ${windDir(c.wind_direction_10m)} · порывы ${round(c.wind_gusts_10m)} м/с` },
      { ico: ICO.drop, lbl: "Влажность", val: `${c.relative_humidity_2m}<small>%</small>`,
        note: `Точка росы ${fmtT(c.dew_point_2m)}`, meter: [c.relative_humidity_2m, "#7cc8ff"] },
      { ico: ICO.sun, lbl: "УФ-индекс", val: `${uvNow.toFixed(0)}`, note: `${uvL} · макс. ${d.uv_index_max[0].toFixed(0)}`, meter: [Math.min(uvNow / 11 * 100, 100), uvC] },
      { ico: ICO.gauge, lbl: "Давление", val: `${mm}<small>мм рт. ст.</small>`, note: mm > 765 ? "Повышенное" : mm < 750 ? "Пониженное" : "Нормальное" },
      { ico: ICO.sunrise, lbl: "Восход / закат", val: `${hhmm(d.sunrise[0])}`, note: `Закат в ${hhmm(d.sunset[0])} · день ${dayLength(d.sunrise[0], d.sunset[0])}` },
      { ico: ICO.eye, lbl: "Видимость", val: `${vis}<small>км</small>`, note: c.visibility < 1000 ? "Плохая видимость" : c.visibility < 5000 ? "Дымка" : "Хорошая" },
      { ico: ICO.cloud, lbl: "Облачность", val: `${c.cloud_cover}<small>%</small>`, meter: [c.cloud_cover, "#dce6f0"], note: c.cloud_cover > 80 ? "Сплошная" : c.cloud_cover > 40 ? "Переменная" : "Небольшая" },
      { ico: ICO.umbrella, lbl: "Осадки сегодня", val: `${d.precipitation_sum[0].toFixed(1)}<small>мм</small>`, note: `Вероятность ${d.precipitation_probability_max[0]}%` },
    ];
    if (air && air.european_aqi != null) {
      const [aL, aC] = aqiText(air.european_aqi);
      tiles.push({ ico: ICO.leaf, lbl: "Качество воздуха", val: `${round(air.european_aqi)}<small>AQI</small>`,
        note: `${aL} · PM2.5 ${round(air.pm2_5)} мкг/м³`, meter: [Math.min(air.european_aqi, 100), aC] });
    }
    $("details").innerHTML = tiles.map((t) => `<div class="tile">
      <span class="lbl">${t.ico}${t.lbl}</span>
      <span class="val">${t.val}</span>
      ${t.meter ? `<span class="meter"><i style="width:${t.meter[0]}%;background:${t.meter[1]}"></i></span>` : ""}
      <span class="note">${t.note}</span>
    </div>`).join("");
  }
  function dayLength(a, b) {
    const m = (Date.parse(b) - Date.parse(a)) / 60000;
    return `${Math.floor(m / 60)} ч ${round(m % 60)} мин`;
  }

  // ---------- favorites ----------
  function updateFavBtn() {
    const on = favorites.some((f) => sameCity(f, current));
    const b = $("favBtn");
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.title = on ? "Убрать из избранного" : "Добавить в избранное";
    b.querySelector("span").textContent = on ? "В избранном" : "В избранное";
  }
  function renderFavorites() {
    const ul = $("favorites");
    if (!favorites.length) {
      ul.innerHTML = `<li class="muted small">Нажмите ★, чтобы сохранить город</li>`;
      return;
    }
    ul.innerHTML = favorites.map((f, i) => `<li class="chip">
      <button class="go" data-i="${i}">${esc(f.name)}</button>
      <span class="tmp" data-tmp="${i}"></span>
      <button class="x" data-del="${i}" aria-label="Удалить ${esc(f.name)}">×</button>
    </li>`).join("");
    favorites.forEach(async (f, i) => {
      try {
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${f.lat}&longitude=${f.lon}&current=temperature_2m`);
        const j = await r.json();
        const el = ul.querySelector(`[data-tmp="${i}"]`);
        if (el) el.textContent = fmtT(j.current.temperature_2m);
      } catch {}
    });
  }
  async function loadFavorites() {
    try {
      const rows = await rpc("get_favorites", { p_device: DEV });
      favorites = rows || [];
      store.set("favCache", favorites);
    } catch {
      favorites = store.get("favCache", []);
    }
    renderFavorites();
    updateFavBtn();
  }
  async function toggleFavorite() {
    if (!current) return;
    const existing = favorites.find((f) => sameCity(f, current));
    try {
      if (existing) {
        await rpc("remove_favorite", { p_device: DEV, p_id: existing.id });
        toast(`${current.name} удалён из избранного`);
      } else {
        await rpc("add_favorite", { p_device: DEV, p_name: current.name, p_country: current.country || null, p_lat: current.lat, p_lon: current.lon });
        toast(`${current.name} добавлен в избранное ★`);
      }
      await loadFavorites();
    } catch (e) {
      toast("Не удалось сохранить. Проверьте соединение.");
    }
  }

  // ---------- popular ----------
  async function loadPopular() {
    const ul = $("popular");
    try {
      const rows = (await rpc("top_cities", { p_limit: 8 })) || [];
      if (!rows.length) { ul.innerHTML = `<li class="muted small">Пока пусто — найдите свой город!</li>`; return; }
      ul.innerHTML = rows.map((r, i) => `<li class="chip plain"><button class="go" data-pop="${i}">${esc(r.name)}</button></li>`).join("");
      ul._rows = rows;
    } catch {
      ul.innerHTML = `<li class="muted small">Недоступно</li>`;
    }
  }

  // ---------- load city ----------
  let loadToken = 0;
  async function loadCity(city, { log = false } = {}) {
    const token = ++loadToken;
    current = city;
    document.getElementById("hero").classList.add("loading");
    $("cityName").textContent = city.name;
    try {
      const [w, air] = await Promise.all([fetchWeather(city.lat, city.lon), fetchAir(city.lat, city.lon)]);
      if (token !== loadToken) return;
      renderHero(city, w, air);
      renderHourly(w);
      renderDaily(w);
      renderDetails(w, air);
      setTheme(w.current.weather_code, w.current.is_day);
      $("updated").textContent = new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
      store.set("lastCity", city);
      if (log) rpc("log_search", { p_name: city.name, p_country: city.country || null, p_lat: city.lat, p_lon: city.lon })
        .then(loadPopular).catch(() => {});
    } catch (e) {
      console.error(e);
      toast("Не удалось загрузить погоду. Попробуйте ещё раз.");
    } finally {
      if (token === loadToken) document.getElementById("hero").classList.remove("loading");
    }
  }

  // ---------- search ----------
  const input = $("searchInput"), sug = $("suggest");
  let results = [], sel = -1, debounce, searchToken = 0;
  function closeSuggest() { sug.hidden = true; sel = -1; }
  function renderSuggest() {
    if (!results.length) {
      sug.innerHTML = `<li class="muted">Ничего не найдено</li>`;
    } else {
      sug.innerHTML = results.map((r, i) => `<li role="option" data-i="${i}" aria-selected="${i === sel}">
        <span>${esc(r.name)}</span><span class="sub">${esc([r.admin, r.country].filter(Boolean).join(", "))}</span></li>`).join("");
    }
    sug.hidden = false;
  }
  function pick(i) {
    const r = results[i];
    if (!r) return;
    input.value = "";
    input.blur();
    closeSuggest();
    loadCity(r, { log: true });
  }
  input.addEventListener("input", () => {
    clearTimeout(debounce);
    const q = input.value.trim();
    if (q.length < 2) { closeSuggest(); return; }
    debounce = setTimeout(async () => {
      const t = ++searchToken;
      const r = await geocode(q).catch(() => []);
      if (t !== searchToken) return;
      results = r; sel = r.length ? 0 : -1;
      renderSuggest();
    }, 250);
  });
  input.addEventListener("keydown", (e) => {
    if (sug.hidden) return;
    if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, results.length - 1); renderSuggest(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(sel - 1, 0); renderSuggest(); }
    else if (e.key === "Enter") { e.preventDefault(); pick(sel < 0 ? 0 : sel); }
    else if (e.key === "Escape") closeSuggest();
  });
  sug.addEventListener("mousedown", (e) => {
    const li = e.target.closest("li[data-i]");
    if (li) { e.preventDefault(); pick(+li.dataset.i); }
  });
  input.addEventListener("blur", () => setTimeout(closeSuggest, 120));
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== input) { e.preventDefault(); input.focus(); }
  });

  // ---------- geolocation ----------
  function locate(silent = false) {
    if (!navigator.geolocation) { if (!silent) toast("Геолокация не поддерживается"); return Promise.resolve(false); }
    const btn = $("locateBtn");
    btn.classList.add("busy");
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        const place = await reverseGeocode(lat, lon);
        btn.classList.remove("busy");
        await loadCity({ ...place, lat: +lat.toFixed(4), lon: +lon.toFixed(4) }, { log: true });
        resolve(true);
      }, () => {
        btn.classList.remove("busy");
        if (!silent) toast("Нет доступа к местоположению");
        resolve(false);
      }, { timeout: 10000, maximumAge: 600000 });
    });
  }

  // ---------- events ----------
  $("locateBtn").addEventListener("click", () => locate(false));
  $("favBtn").addEventListener("click", toggleFavorite);
  $("favorites").addEventListener("click", async (e) => {
    const go = e.target.closest("[data-i]");
    const del = e.target.closest("[data-del]");
    if (del) {
      const f = favorites[+del.dataset.del];
      try { await rpc("remove_favorite", { p_device: DEV, p_id: f.id }); await loadFavorites(); toast(`${f.name} удалён`); }
      catch { toast("Не удалось удалить"); }
    } else if (go) {
      const f = favorites[+go.dataset.i];
      loadCity({ name: f.name, country: f.country, admin: "", lat: f.lat, lon: f.lon });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
  $("popular").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pop]");
    if (!b) return;
    const r = $("popular")._rows[+b.dataset.pop];
    loadCity({ name: r.name, country: r.country, admin: "", lat: r.lat, lon: r.lon }, { log: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  // refresh every 10 minutes
  setInterval(() => { if (current && !document.hidden) loadCity(current); }, 10 * 60 * 1000);

  // ---------- init ----------
  (async function init() {
    loadFavorites();
    loadPopular();
    const last = store.get("lastCity", null);
    if (last) { loadCity(last); return; }
    loadCity(DEFAULT_CITY);
    // try to switch to the user's real location on first visit (if they allow it)
    locate(true);
  })();
})();
