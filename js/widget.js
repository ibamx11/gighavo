// Embeddable mini widget: /widget.html?lat=..&lon=..&n=City&lang=ru|en|uz&unit=C|F
import { t, fetchWeather, icon, fmtT, wmo, dayName, esc, localizeCity } from "./core.js";

const q = new URLSearchParams(location.search);
const lat = parseFloat(q.get("lat")), lon = parseFloat(q.get("lon"));
const el = document.getElementById("w");

(async () => {
  if (!isFinite(lat) || !isFinite(lon)) { el.innerHTML = `<div class="err">GigHavo: lat/lon?</div>`; return; }
  try {
    const [w, city] = await Promise.all([fetchWeather(lat, lon), localizeCity({ name: (q.get("n") || "").slice(0, 60), lat, lon })]);
    const c = w.current, d = w.daily, kind = wmo(c.weather_code)[1];
    document.body.className = !c.is_day ? "night" : ["rain", "drizzle", "storm"].includes(kind) ? "rain" : kind === "snow" ? "snow" : ["cloudy", "fog"].includes(kind) ? "cloud" : "";
    const link = new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4), n: city?.name || "" });
    el.href = `https://gighavo.vercel.app/#/?${link}`;
    el.innerHTML = `
      <div class="top"><span class="ico">${icon(c.weather_code, c.is_day, true)}</span>
        <div style="min-width:0"><div class="city">${esc(city?.name || "")}</div><div class="t">${fmtT(c.temperature_2m)}</div><div class="c">${esc(wmo(c.weather_code)[0])}</div></div></div>
      <div class="days">${[0, 1, 2, 3].map((i) => `<div class="d"><span>${esc(dayName(d.time[i], i, true))}</span><span class="i">${icon(d.weather_code[i], 1)}</span>${fmtT(d.temperature_2m_max[i])}<small>${fmtT(d.temperature_2m_min[i])}</small></div>`).join("")}</div>
      <div class="brand"><b>Gig<span>Havo</span></b><span>${esc(t("w_more"))}</span></div>`;
  } catch { el.innerHTML = `<div class="err">${esc(t("load_fail"))}</div>`; }
})();
