// GigHavo — shared core: utils, API, icons, state
export const CFG = window.APP_CONFIG || {};
export const $ = (id) => document.getElementById(id);
export const DEFAULT_CITY = { name: "Ташкент", country: "Узбекистан", admin: "", lat: 41.2646, lon: 69.2163 };
export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- storage ----------
export const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
export function deviceId() {
  let id = store.get("deviceId", null);
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID()
      : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
          (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
    store.set("deviceId", id);
  }
  return id;
}

// ---------- Supabase RPC ----------
export async function rpc(fn, args) {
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

// ---------- formatting ----------
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const round = (n) => Math.round(n);
export const fmtT = (n) => `${round(n) || 0}°`;
export const hhmm = (iso) => iso.slice(11, 16);
export function dayName(dateStr, i) {
  if (i === 0) return "Сегодня";
  if (i === 1) return "Завтра";
  const s = new Date(dateStr + "T12:00:00").toLocaleDateString("ru-RU", { weekday: "short" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export const dayDate = (d) => new Date(d.slice(0, 10) + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
export const weekdayLong = (d) => {
  const s = new Date(d + "T12:00:00").toLocaleDateString("ru-RU", { weekday: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export function windDir(deg) { return ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"][Math.round(deg / 45) % 8]; }
export function dayLength(a, b) {
  const m = (Date.parse(b) - Date.parse(a)) / 60000;
  return `${Math.floor(m / 60)} ч ${round(m % 60)} мин`;
}
export function nowIndex(w) {
  const k = w.current.time.slice(0, 13);
  const i = w.hourly.time.findIndex((t) => t.slice(0, 13) === k);
  return i < 0 ? 0 : i;
}
export const sameCity = (a, b) => a && b && Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

let toastTimer;
export function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.hidden = false;
  t.classList.remove("show"); void t.offsetWidth; t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3200);
}

export function animateNumber(el, to, { suffix = "", dur = 700, decimals = 0 } = {}) {
  const from = parseFloat(el.dataset.v ?? to);
  el.dataset.v = to;
  if (reduceMotion || from === to) { el.textContent = (decimals ? to.toFixed(decimals) : (round(to) || 0)) + suffix; return; }
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min((t - t0) / dur, 1);
    const e = 1 - Math.pow(1 - p, 3);
    const v = from + (to - from) * e;
    el.textContent = (decimals ? v.toFixed(decimals) : (round(v) || 0)) + suffix;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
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
export const wmo = (c) => WMO[c] || ["—", "cloudy"];
const SEVERITY = { clear: 0, partly: 1, cloudy: 2, fog: 3, drizzle: 4, rain: 5, snow: 6, storm: 7 };
export const severity = (c) => SEVERITY[wmo(c)[1]] ?? 0;

// ---------- animated SVG icons ----------
const SUN = `<g class="i-sun"><circle cx="32" cy="32" r="11" fill="#FFD25A"/><g class="i-rays" stroke="#FFD25A" stroke-width="3.5" stroke-linecap="round">
  <path d="M32 9v6M32 49v6M9 32h6M49 32h6M15.7 15.7l4.2 4.2M44.1 44.1l4.2 4.2M15.7 48.3l4.2-4.2M44.1 19.9l4.2-4.2"/></g></g>`;
const MOON = `<g class="i-moon"><path d="M40 14a18 18 0 1 0 12 30A16 16 0 0 1 40 14z" fill="#F4E7B3"/></g>`;
const cloud = (fill = "#fff", op = 1) =>
  `<path class="i-cloud" d="M19 50h27a11 11 0 0 0 1.5-21.9A15 15 0 0 0 19.3 26 12 12 0 0 0 19 50z" fill="${fill}" opacity="${op}"/>`;
const drops = (n = 3, col = "#7CC8FF") => {
  const xs = n === 2 ? [26, 38] : [22, 32, 42];
  return `<g stroke="${col}" stroke-width="3" stroke-linecap="round">${xs.map((x, i) => `<path class="i-drop" style="animation-delay:${i * 0.25}s" d="M${x} 53l-3 7"/>`).join("")}</g>`;
};
const flakes = () => `<g fill="#fff">${[[22, 56], [32, 59], [42, 56]].map(([x, y], i) => `<circle class="i-flake" style="animation-delay:${i * 0.4}s" cx="${x}" cy="${y}" r="2.6"/>`).join("")}</g>`;
const bolt = `<path class="i-bolt" d="M34 44l-7 11h6l-3 8 10-13h-6l4-6z" fill="#FFD25A"/>`;
const fogLines = `<g stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".9"><path class="i-fog" d="M12 26h40M14 42h38"/><path class="i-fog i-fog2" d="M8 34h44M18 50h30"/></g>`;

export function icon(code, isDay = 1, anim = false) {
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
  return `<svg class="wx${anim ? " anim" : ""}" viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">${body}</svg>`;
}

export const ICO = {
  wind: `<svg viewBox="0 0 24 24"><path d="M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h8"/></svg>`,
  drop: `<svg viewBox="0 0 24 24"><path d="M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12z"/></svg>`,
  gauge: `<svg viewBox="0 0 24 24"><path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-6"/></svg>`,
  eye: `<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`,
  sun: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/></svg>`,
  sunrise: `<svg viewBox="0 0 24 24"><path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 3v6M9 6l3-3 3 3"/></svg>`,
  cloud: `<svg viewBox="0 0 24 24"><path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9a4.5 4.5 0 0 0 1 9z"/></svg>`,
  leaf: `<svg viewBox="0 0 24 24"><path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19l8-8"/></svg>`,
  umbrella: `<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 18 0zM12 12v7a2 2 0 0 0 4 0"/></svg>`,
  thermo: `<svg viewBox="0 0 24 24"><path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"/></svg>`,
};

// ---------- theme + sky particles ----------
export function setTheme(code, isDay) {
  const kind = wmo(code)[1];
  let theme;
  if (kind === "storm") theme = "storm";
  else if (kind === "rain" || kind === "drizzle") theme = "rain";
  else if (kind === "snow") theme = "snow";
  else if (kind === "fog") theme = "fog";
  else if (kind === "cloudy") theme = isDay ? "cloudy-day" : "cloudy-night";
  else theme = isDay ? "clear-day" : "clear-night";
  if (document.body.dataset.theme === theme && $("particles").childElementCount) return;
  document.body.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(document.body).getPropertyValue("--bg1").trim() || "#1e3c72";

  const rnd = (a, b) => a + Math.random() * (b - a);
  let html = "";
  if (theme === "rain" || theme === "storm") {
    const n = code >= 63 ? 90 : 45;
    for (let i = 0; i < n; i++)
      html += `<span class="drop" style="left:${rnd(0, 100)}%;animation-duration:${rnd(0.5, 0.9)}s;animation-delay:-${rnd(0, 1)}s;opacity:${rnd(0.3, 0.8)}"></span>`;
    if (theme === "storm") html += `<span class="flash"></span>`;
  } else if (theme === "snow") {
    for (let i = 0; i < 70; i++) {
      const s = rnd(2, 6);
      html += `<span class="flake" style="left:${rnd(-5, 100)}%;width:${s}px;height:${s}px;animation-duration:${rnd(6, 14)}s;animation-delay:-${rnd(0, 14)}s"></span>`;
    }
  } else if (theme.endsWith("night")) {
    for (let i = 0; i < 70; i++)
      html += `<span class="star" style="left:${rnd(0, 100)}%;top:${rnd(0, 65)}%;animation-delay:-${rnd(0, 3)}s;opacity:${rnd(0.3, 1)}"></span>`;
    html += `<span class="shooting"></span>`;
  } else if (theme === "clear-day") {
    html += `<span class="sunglow"></span>`;
  }
  if (theme.startsWith("cloudy") || theme === "rain" || theme === "storm" || theme === "fog") {
    for (let i = 0; i < 4; i++)
      html += `<span class="sky-cloud" style="top:${rnd(2, 40)}%;animation-duration:${rnd(60, 110)}s;animation-delay:-${rnd(0, 100)}s;transform:scale(${rnd(0.7, 1.4)})"></span>`;
  }
  $("particles").innerHTML = html;
}

// ---------- API (with 10-min cache) ----------
const cache = new Map();
const TTL = 10 * 60 * 1000;
async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL) return hit.p;
  const p = fn().catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { t: Date.now(), p });
  return p;
}
const k = (lat, lon) => `${(+lat).toFixed(3)},${(+lon).toFixed(3)}`;

export function fetchWeather(lat, lon) {
  return cached("w" + k(lat, lon), async () => {
    const u = new URL("https://api.open-meteo.com/v1/forecast");
    u.search = new URLSearchParams({
      latitude: lat, longitude: lon, timezone: "auto", forecast_days: "14", wind_speed_unit: "ms",
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,dew_point_2m",
      hourly: "temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,is_day,uv_index,wind_speed_10m,wind_gusts_10m,relative_humidity_2m",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,uv_index_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant",
    });
    const r = await fetch(u);
    if (!r.ok) throw new Error("weather " + r.status);
    return r.json();
  });
}
export function fetchAir(lat, lon) {
  return cached("a" + k(lat, lon), async () => {
    const vars = "european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,dust,uv_index";
    const u = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=${vars}&hourly=${vars}&forecast_days=3&timezone=auto`;
    const r = await fetch(u);
    if (!r.ok) throw new Error("air " + r.status);
    return r.json();
  }).catch(() => null);
}
export async function geocode(q) {
  const u = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=7&language=ru&format=json`;
  const r = await fetch(u);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.results || []).map((x) => ({ name: x.name, country: x.country || "", admin: x.admin1 || "", lat: x.latitude, lon: x.longitude }));
}
export async function reverseGeocode(lat, lon) {
  try {
    const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=ru`);
    const j = await r.json();
    return { name: j.city || j.locality || j.principalSubdivision || "Точка на карте", country: j.countryName || "", admin: j.principalSubdivision || "" };
  } catch { return { name: "Точка на карте", country: "", admin: "" }; }
}

// ---------- AQI helpers ----------
export function aqiLevel(a) {
  if (a == null) return { label: "Нет данных", color: "#9aa7b8", advice: "" };
  if (a <= 20) return { label: "Отличное", color: "#4cd48a", advice: "Идеально для прогулок и спорта на улице." };
  if (a <= 40) return { label: "Хорошее", color: "#a8e05f", advice: "Можно спокойно гулять и проветривать помещения." };
  if (a <= 60) return { label: "Умеренное", color: "#ffd25a", advice: "Чувствительным людям стоит сократить долгие нагрузки на улице." };
  if (a <= 80) return { label: "Плохое", color: "#ff9f43", advice: "Ограничьте активность на улице, особенно детям и пожилым." };
  if (a <= 100) return { label: "Очень плохое", color: "#ff5e57", advice: "Лучше оставаться в помещении, закройте окна, используйте очиститель воздуха." };
  return { label: "Опасное", color: "#b36bff", advice: "Избегайте выхода на улицу. При необходимости — маска FFP2/N95." };
}
export function uvLevel(u) {
  if (u < 3) return ["Низкий", "#6fdc8c"];
  if (u < 6) return ["Умеренный", "#ffd25a"];
  if (u < 8) return ["Высокий", "#ff9f43"];
  if (u < 11) return ["Очень высокий", "#ff5e57"];
  return ["Экстремальный", "#b36bff"];
}

// ---------- app state (tiny event bus) ----------
export const state = { city: null, weather: null, air: null, favorites: [], loading: false };
const listeners = new Set();
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export const emit = () => listeners.forEach((fn) => fn(state));
