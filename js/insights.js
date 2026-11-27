// Smart insights: alerts, what to wear, activity scores
import { t, fmtT, round, nowIndex } from "./core.js";

const range = (w, n) => { const i0 = nowIndex(w); return [i0, Math.min(i0 + n, w.hourly.time.length)]; };
const slice = (arr, [a, b]) => arr.slice(a, b);

/** Severe-weather alerts for the next 24 hours */
export function alerts(w) {
  const h = w.hourly, r = range(w, 24);
  const codes = slice(h.weather_code, r), temps = slice(h.temperature_2m, r), gusts = slice(h.wind_gusts_10m, r);
  const prec = slice(h.precipitation, r), snow = slice(h.snowfall || [], r), uv = slice(h.uv_index, r);
  const list = [];
  if (codes.some((c) => c >= 95)) list.push({ icon: "⛈️", text: t("al_storm"), level: 3 });
  const rainSum = prec.reduce((a, b) => a + (b || 0), 0);
  if (rainSum >= 15 && !codes.some((c) => c >= 71 && c <= 77)) list.push({ icon: "🌧️", text: t("al_rain"), level: 2 });
  if (snow.reduce((a, b) => a + (b || 0), 0) >= 5 || codes.some((c) => c === 75 || c === 86)) list.push({ icon: "🌨️", text: t("al_snow"), level: 2 });
  const gmax = Math.max(...gusts);
  if (gmax >= 15) list.push({ icon: "💨", text: t("al_wind", { v: round(gmax) }), level: gmax >= 20 ? 3 : 2 });
  const tmin = Math.min(...temps), tmax = Math.max(...temps);
  if (tmin <= -15) list.push({ icon: "🥶", text: t("al_frost", { t: fmtT(tmin) }), level: tmin <= -25 ? 3 : 2 });
  if (tmax >= 37) list.push({ icon: "🥵", text: t("al_heat", { t: fmtT(tmax) }), level: tmax >= 42 ? 3 : 2 });
  if (Math.max(...uv) >= 8) list.push({ icon: "🔆", text: t("al_uv"), level: 1 });
  if (codes.filter((c) => c === 45 || c === 48).length >= 3) list.push({ icon: "🌫️", text: t("al_fog"), level: 1 });
  const icy = temps.some((x, i) => x <= 1 && x >= -4 && (prec[i] || 0) > 0.1 && ![71, 73, 75, 77, 85, 86].includes(codes[i]));
  if (icy || codes.some((c) => c === 56 || c === 57 || c === 66 || c === 67)) list.push({ icon: "🧊", text: t("al_ice"), level: 2 });
  return list;
}

/** Clothing advice for the next ~12 hours */
export function wear(w, air) {
  const h = w.hourly, r = range(w, 12);
  const feels = slice(h.apparent_temperature, r);
  const f = (Math.min(...feels) * 2 + Math.max(...feels)) / 3; // bias toward the coldest part
  const pmax = Math.max(...slice(h.precipitation_probability, r));
  const codes = slice(h.weather_code, r);
  const snowy = codes.some((c) => [71, 73, 75, 77, 85, 86].includes(c));
  const wind = Math.max(...slice(h.wind_speed_10m, r));
  const uv = Math.max(...slice(h.uv_index, r));
  const items = [];
  let head;
  if (f <= -15) { head = "wh_frost"; items.push(["🧥", "w_puffer"], ["🧶", "w_hat"], ["🧣", "w_scarf"], ["🧤", "w_gloves"], ["🥾", "w_boots"]); }
  else if (f <= -3) { head = "wh_cold"; items.push(["🧥", "w_jacket"], ["🧶", "w_hat"], ["🧤", "w_gloves"], ["🥾", "w_boots"]); }
  else if (f <= 6) { head = "wh_cold"; items.push(["🧥", "w_jacket"], ["🧶", "w_sweater"], ["🧢", "w_hat"]); }
  else if (f <= 13) { head = "wh_cool"; items.push(["🧥", "w_coat"], ["👕", "w_sweater"], ["👖", "w_jeans"]); }
  else if (f <= 19) { head = "wh_mild"; items.push(["🧥", "w_hoodie"], ["👖", "w_jeans"]); }
  else if (f <= 25) { head = "wh_warm"; items.push(["👕", "w_tshirt"], ["👖", "w_jeans"]); }
  else if (f <= 31) { head = "wh_warm"; items.push(["👕", "w_tshirt"], ["🩳", "w_shorts"], ["🧢", "w_cap"]); }
  else { head = "wh_hot"; items.push(["👕", "w_tshirt"], ["🩳", "w_shorts"], ["🧢", "w_cap"], ["💧", "w_water"]); }
  if (pmax >= 45 && !snowy) items.push(["☂️", "w_umbrella"]);
  if (snowy || (pmax >= 60 && f < 8)) items.push(["👢", "w_waterproof"]);
  if (wind >= 9 && f > -3) items.push(["🌬️", "w_windbreaker"]);
  if (uv >= 5) items.push(["🕶️", "w_sunglasses"], ["🧴", "w_spf"]);
  if ((air?.current?.european_aqi ?? 0) > 80) items.push(["😷", "w_mask"]);
  const seen = new Set();
  return { head: t(head), feels: f, items: items.filter(([, k]) => !seen.has(k) && seen.add(k)).map(([e, k]) => ({ emoji: e, text: t(k) })) };
}

/** 0–10 scores for common outdoor activities (next 6 h, car wash: next 48 h) */
export function activities(w, air) {
  const h = w.hourly, r6 = range(w, 6), r48 = range(w, 48);
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const feels = avg(slice(h.apparent_temperature, r6));
  const p6 = Math.max(...slice(h.precipitation_probability, r6));
  const wind = avg(slice(h.wind_speed_10m, r6));
  const uv = Math.max(...slice(h.uv_index, r6));
  const aqi = air?.current?.european_aqi ?? 20;
  const isDay = h.is_day[r6[0]];
  const comfort = (ideal, spread) => Math.max(0, 10 - (Math.abs(feels - ideal) / spread) * 10);
  const pen = (x, from, to, max) => Math.max(0, Math.min(1, (x - from) / (to - from))) * max;
  const clamp = (v) => Math.max(0, Math.min(10, v));
  const common = pen(p6, 20, 80, 5) + pen(aqi, 40, 100, 4);
  const rain48 = Math.max(...slice(h.precipitation_probability, r48));
  const list = [
    { key: "act_walk", emoji: "🚶", score: clamp(comfort(19, 40) - common - pen(wind, 8, 16, 3)) },
    { key: "act_run", emoji: "🏃", score: clamp(comfort(12, 32) - common - pen(wind, 7, 14, 3) - pen(uv, 6, 10, 2) - pen(aqi, 30, 80, 3)) },
    { key: "act_bike", emoji: "🚴", score: clamp(comfort(18, 28) - common - pen(wind, 5, 12, 5)) },
    { key: "act_picnic", emoji: "🧺", score: clamp(comfort(24, 18) - common * 1.4 - pen(wind, 6, 12, 3) - (isDay ? 0 : 3)) },
    { key: "act_car", emoji: "🚗", score: clamp(10 - pen(rain48, 20, 70, 8) - (Math.min(...slice(h.temperature_2m, r48)) < -5 ? 3 : 0)) },
  ];
  return list.map((a) => {
    const s = round(a.score * 10) / 10;
    const lv = s >= 7.5 ? ["lv_great", "#4cd48a"] : s >= 5 ? ["lv_good", "#a8e05f"] : s >= 3 ? ["lv_fair", "#ffd25a"] : ["lv_poor", "#ff7a6b"];
    return { name: t(a.key), emoji: a.emoji, score: s, label: t(lv[0]), color: lv[1] };
  });
}
