// GigHavo — shared core: utils, units, API, icons, state
import { t, lang, locale, dirs } from "./i18n.js";
export { t };

export const CFG = window.APP_CONFIG || {};
export const $ = (id) => document.getElementById(id);
export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const defaultCity = () => ({ name: { ru: "Ташкент", en: "Tashkent", uz: "Toshkent" }[lang], country: { ru: "Узбекистан", en: "Uzbekistan", uz: "O‘zbekiston" }[lang], admin: "", lat: 41.2646, lon: 69.2163 });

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
  const txt = await r.text();
  return txt ? JSON.parse(txt) : null;
}

// ---------- units ----------
let unit = new URLSearchParams(location.search).get("unit") === "F" ? "F" : store.get("unit", "C");
export const getUnit = () => unit;
export const setUnit = (u) => { unit = u === "F" ? "F" : "C"; store.set("unit", unit); };
/** convert a Celsius value to the selected unit */
export const conv = (c) => (unit === "F" ? c * 9 / 5 + 32 : c);
/** convert a Celsius *difference* */
export const convD = (d) => (unit === "F" ? d * 9 / 5 : d);
export const round = (n) => Math.round(n);
export const fmtT = (c) => `${round(conv(c)) || 0}°`;
export const pressure = (hpa) => (lang === "en" ? round(hpa) : round(hpa * 0.750062));
export const pressureLevel = (hpa) => (hpa > 1020 ? "p_high" : hpa < 1000 ? "p_low" : "p_norm");

// ---------- formatting ----------
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const hhmm = (iso) => iso.slice(11, 16);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Uzbek (Latin) names — many browsers lack full Intl data for "uz"
const UZ_W = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
const UZ_WS = ["Yak", "Du", "Se", "Chor", "Pay", "Ju", "Sha"];
const UZ_M = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];
const dt = (s) => new Date(s.slice(0, 10) + "T12:00:00");
export function dayName(dateStr, i, short = false) {
  if (i === 0) return t(short ? "today_s" : "today");
  if (i === 1) return t(short ? "tomorrow_s" : "tomorrow");
  if (lang === "uz") return UZ_WS[dt(dateStr).getDay()];
  return cap(dt(dateStr).toLocaleDateString(locale(), { weekday: "short" }).replace(".", ""));
}
export const dayDate = (d) => (lang === "uz" ? `${dt(d).getDate()} ${UZ_M[dt(d).getMonth()]}` : dt(d).toLocaleDateString(locale(), { day: "numeric", month: "short" }));
export const weekdayLong = (d) => (lang === "uz" ? UZ_W[dt(d).getDay()] : cap(dt(d).toLocaleDateString(locale(), { weekday: "long" })));
export const windDir = (deg) => dirs()[Math.round(deg / 45) % 8];
export function dayLength(a, b) {
  const m = (Date.parse(b) - Date.parse(a)) / 60000;
  return t("daylen", { h: Math.floor(m / 60), m: round(m % 60) });
}
export function nowIndex(w) {
  const k = w.current.time.slice(0, 13);
  const i = w.hourly.time.findIndex((x) => x.slice(0, 13) === k);
  return i < 0 ? 0 : i;
}
export const sameCity = (a, b) => a && b && Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

let toastTimer;
export function toast(msg) {
  const el = $("toast");
  el.textContent = msg; el.hidden = false;
  el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3200);
}

export function animateNumber(el, to, { suffix = "", dur = 700, decimals = 0 } = {}) {
  const from = parseFloat(el.dataset.v ?? to);
  el.dataset.v = to;
  const fmt = (v) => (decimals ? v.toFixed(decimals) : (round(v) || 0)) + suffix;
  if (reduceMotion || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min((now - t0) / dur, 1);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** temperature (°C) → color for maps/globe */
export function tempColor(c) {
  const stops = [[-35, [94, 96, 206]], [-15, [78, 168, 222]], [0, [142, 202, 230]], [10, [149, 213, 178]], [20, [255, 210, 90]], [30, [255, 140, 66]], [42, [230, 57, 70]]];
  if (c <= stops[0][0]) return `rgb(${stops[0][1]})`;
  for (let i = 1; i < stops.length; i++) {
    if (c <= stops[i][0]) {
      const [a, ca] = stops[i - 1], [b, cb] = stops[i], f = (c - a) / (b - a);
      return `rgb(${ca.map((v, k) => round(v + (cb[k] - v) * f)).join(",")})`;
    }
  }
  return `rgb(${stops.at(-1)[1]})`;
}

// ---------- weather codes ----------
const KIND = { 0: "clear", 1: "clear", 2: "partly", 3: "cloudy", 45: "fog", 48: "fog", 51: "drizzle", 53: "drizzle", 55: "drizzle", 56: "drizzle", 57: "drizzle",
  61: "rain", 63: "rain", 65: "rain", 66: "rain", 67: "rain", 71: "snow", 73: "snow", 75: "snow", 77: "snow", 80: "rain", 81: "rain", 82: "rain", 85: "snow", 86: "snow", 95: "storm", 96: "storm", 99: "storm" };
export const wmo = (c) => (KIND[c] ? [t("wmo_" + c), KIND[c]] : ["—", "cloudy"]);
const SEVERITY = { clear: 0, partly: 1, cloudy: 2, fog: 3, drizzle: 4, rain: 5, snow: 6, storm: 7 };
export const severity = (c) => SEVERITY[KIND[c] || "cloudy"];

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
  const kind = KIND[code] || "cloudy";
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
  share: `<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>`,
};

// ---------- theme + layered (parallax) sky ----------
export function setTheme(code, isDay) {
  const kind = KIND[code] || "cloudy";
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
  const L = ["", "", ""]; // far, mid, near
  const pick = () => (Math.random() < 0.45 ? 0 : Math.random() < 0.6 ? 1 : 2);
  if (theme === "rain" || theme === "storm") {
    const n = code >= 63 ? 90 : 45;
    for (let i = 0; i < n; i++) { const d = pick(); L[d] += `<span class="drop d${d}" style="left:${rnd(0, 100)}%;animation-duration:${rnd(0.5, 0.9) / (1 + d * 0.25)}s;animation-delay:-${rnd(0, 1)}s;opacity:${0.25 + d * 0.22}"></span>`; }
    if (theme === "storm") L[0] += `<span class="flash"></span>`;
  } else if (theme === "snow") {
    for (let i = 0; i < 80; i++) { const d = pick(); const s = 2 + d * 2 + rnd(0, 2); L[d] += `<span class="flake" style="left:${rnd(-5, 100)}%;width:${s}px;height:${s}px;animation-duration:${rnd(9, 15) / (1 + d * 0.4)}s;animation-delay:-${rnd(0, 14)}s;filter:blur(${d === 2 ? 1 : 0}px)"></span>`; }
  } else if (theme.endsWith("night")) {
    for (let i = 0; i < 80; i++) { const d = pick(); L[d] += `<span class="star" style="left:${rnd(0, 100)}%;top:${rnd(0, 70)}%;width:${1 + d}px;height:${1 + d}px;animation-delay:-${rnd(0, 3)}s;opacity:${rnd(0.3, 1)}"></span>`; }
    L[0] += `<span class="shooting"></span>`;
  } else if (theme === "clear-day") {
    L[0] += `<span class="sunglow"></span>`;
    for (let i = 0; i < 3; i++) L[2] += `<span class="bokeh" style="left:${rnd(10, 90)}%;top:${rnd(5, 70)}%;width:${rnd(60, 160)}px;height:${rnd(60, 160)}px;animation-delay:-${rnd(0, 8)}s"></span>`;
  }
  if (theme.startsWith("cloudy") || theme === "rain" || theme === "storm" || theme === "fog") {
    for (let i = 0; i < 6; i++) { const d = i % 3; L[d] += `<span class="sky-cloud c${d}" style="top:${rnd(2, 45)}%;animation-duration:${rnd(70, 120) / (1 + d * 0.5)}s;animation-delay:-${rnd(0, 100)}s"></span>`; }
  }
  $("particles").innerHTML = L.map((h, i) => `<div class="layer l${i}">${h}</div>`).join("");
}

// ---------- API (with 10-min cache) ----------
const cache = new Map();
const TTL = 10 * 60 * 1000;
function cached(key, fn) {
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
      hourly: "temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,is_day,uv_index,wind_speed_10m,wind_gusts_10m,relative_humidity_2m,snowfall,visibility",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,uv_index_max,precipitation_probability_max,precipitation_sum,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant",
    });
    const r = await fetch(u);
    if (!r.ok) throw new Error("weather " + r.status);
    return r.json();
  });
}
/** current conditions for many points in one request */
export function fetchMany(points) {
  return cached("m" + points.map((p) => k(p.lat, p.lon)).join("|"), async () => {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${points.map((p) => p.lat).join(",")}&longitude=${points.map((p) => p.lon).join(",")}&current=temperature_2m,weather_code,is_day&timezone=auto`;
    const r = await fetch(u);
    if (!r.ok) throw new Error("many " + r.status);
    const j = await r.json();
    return Array.isArray(j) ? j : [j];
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
  const u = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=7&language=${lang}&format=json`;
  const r = await fetch(u);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.results || []).map((x) => ({ name: x.name, country: x.country || "", admin: x.admin1 || "", lat: x.latitude, lon: x.longitude, gid: x.id, lang }));
}

// ---------- city names in the current language ----------
const locCache = new Map();
/** Returns a copy of `city` whose name/country are in the current UI language (uses the GeoNames id when known). */
export function localizeCity(city) {
  if (!city || !city.name || city.lang === lang) return Promise.resolve(city);
  const key = `${lang}|${city.gid || ""}|${(+city.lat).toFixed(2)},${(+city.lon).toFixed(2)}|${city.name}`;
  if (!locCache.has(key)) locCache.set(key, (async () => {
    try {
      let id = city.gid;
      if (!id) {
        const src = /[Ѐ-ӿ]/.test(city.name) ? "ru" : city.lang || "en";
        const s = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city.name)}&count=10&language=${src}&format=json`)).json();
        const best = (s.results || []).map((x) => ({ x, d: Math.hypot(x.latitude - city.lat, x.longitude - city.lon) })).sort((a, b) => a.d - b.d)[0];
        if (best && best.d < 0.35) id = best.x.id;
      }
      if (!id) return { ...city, lang };
      const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/get?id=${id}&language=${lang}`)).json();
      return g?.name ? { ...city, gid: id, name: g.name, country: g.country || city.country, admin: g.admin1 || "", lang } : { ...city, gid: id, lang };
    } catch { return city; }
  })());
  return locCache.get(key);
}
/** Replace text of elements marked data-loc-i with the localized name of items[i] (async, non-blocking). */
export function localizeNames(root, items) {
  items.forEach((c, i) => localizeCity(c).then((lc) => {
    root.querySelectorAll(`[data-loc-i="${i}"]`).forEach((el) => { if (lc?.name) el.textContent = lc.name; });
  }));
}
export async function reverseGeocode(lat, lon) {
  try {
    const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=${lang}`);
    const j = await r.json();
    return { name: j.city || j.locality || j.principalSubdivision || t("map_point"), country: j.countryName || "", admin: j.principalSubdivision || "" };
  } catch { return { name: t("map_point"), country: "", admin: "" }; }
}

// ---------- AQI / UV helpers ----------
const AQ_COLORS = ["#4cd48a", "#a8e05f", "#ffd25a", "#ff9f43", "#ff5e57", "#b36bff"];
export function aqiLevel(a) {
  if (a == null) return { label: t("no_data"), color: "#9aa7b8", advice: "" };
  const i = a <= 20 ? 1 : a <= 40 ? 2 : a <= 60 ? 3 : a <= 80 ? 4 : a <= 100 ? 5 : 6;
  return { label: t("aq_" + i), color: AQ_COLORS[i - 1], advice: t("aqa_" + i) };
}
export function uvLevel(u) {
  if (u < 3) return [t("uv_low"), "#6fdc8c"];
  if (u < 6) return [t("uv_mod"), "#ffd25a"];
  if (u < 8) return [t("uv_high"), "#ff9f43"];
  if (u < 11) return [t("uv_vhigh"), "#ff5e57"];
  return [t("uv_ext"), "#b36bff"];
}

// ---------- app state (tiny event bus) ----------
export const state = { city: null, weather: null, air: null, favorites: [] };
const listeners = new Set();
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export const emit = () => listeners.forEach((fn) => fn(state));
