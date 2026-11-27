import { t, esc, round, hhmm, dayDate, aqiLevel, uvLevel, animateNumber } from "../core.js";
import { gauge, barChart } from "../charts.js";

// WHO 2021 guideline values (µg/m³)
const POLL = [
  { k: "pm2_5", name: "PM2.5", limit: 15 },
  { k: "pm10", name: "PM10", limit: 45 },
  { k: "nitrogen_dioxide", name: "NO₂", limit: 25 },
  { k: "ozone", name: "O₃", limit: 100 },
  { k: "sulphur_dioxide", name: "SO₂", limit: 40 },
  { k: "carbon_monoxide", name: "CO", limit: 4000 },
];

export default {
  title: "tab_air",
  render(root, st) {
    const a = st.air;
    if (!a?.current) {
      root.innerHTML = `<div class="page-head"><h1>${esc(t("air_title", { city: st.city.name }))}</h1></div><section class="card"><p class="muted">${t("air_na")}</p></section>`;
      return;
    }
    const c = a.current, L = aqiLevel(c.european_aqi), h = a.hourly;
    const k0 = Math.max(0, h.time.findIndex((x) => x.slice(0, 13) === c.time.slice(0, 13)));
    const idx = [...Array(Math.min(48, h.time.length - k0)).keys()].map((k) => k0 + k);
    const vals = idx.map((i) => h.european_aqi[i] ?? 0);
    const labels = idx.map((i, k) => (k === 0 ? t("now") : hhmm(h.time[i]) === "00:00" ? dayDate(h.time[i]) : hhmm(h.time[i])));
    const best = idx.reduce((b, i) => ((h.european_aqi[i] ?? 999) < (h.european_aqi[b] ?? 999) ? i : b), idx[0]);
    const uv = c.uv_index ?? 0, [uvL, uvC] = uvLevel(uv);

    const tiles = POLL.map((p, n) => {
      const v = c[p.k];
      if (v == null) return "";
      const ratio = v / p.limit;
      const col = ratio < 0.5 ? "#4cd48a" : ratio < 1 ? "#ffd25a" : ratio < 2 ? "#ff9f43" : "#ff5e57";
      return `<div class="tile tilt" style="--i:${n}">
        <span class="lbl">${p.name}</span>
        <span class="val"><span data-num="${v}">${round(v)}</span><small>${t("ugm3")}</small></span>
        <span class="meter"><i style="--w:${Math.min(ratio * 50, 100)}%;background:${col}"></i></span>
        <span class="note">${esc(t("pd_" + p.k))}. ${esc(t("who", { v: p.limit }))}${ratio >= 1 ? ` · <b style="color:${col}">×${ratio.toFixed(1)}</b>` : ""}</span></div>`;
    }).join("");

    root.innerHTML = `
    <div class="page-head"><h1>${esc(t("air_title", { city: st.city.name }))}</h1><p class="muted">${t("air_sub")}</p></div>
    <div class="air-top">
      <section class="card air-gauge tilt" style="--lvl:${L.color}">
        <div class="glare"></div>
        <div class="depth-2">${gauge({ value: c.european_aqi, max: 100, color: L.color, label: "AQI", sub: "AQI" })}</div>
        <div class="air-level depth-1" style="color:${L.color}">${esc(L.label)}</div>
        <p class="air-advice">${esc(L.advice)}</p>
      </section>
      <section class="card air-tips">
        <h2 class="card-title">${t("tips")}</h2>
        <ul class="tips">
          <li style="--i:0"><span>🕐</span><div><b>${t("best_time")}</b><br><span class="muted">${best === k0 ? t("right_now") : `${dayDate(h.time[best])}, ${hhmm(h.time[best])}`} — AQI ${round(h.european_aqi[best] ?? 0)}</span></div></li>
          <li style="--i:1"><span>🪟</span><div><b>${t("airing")}</b><br><span class="muted">${t(c.european_aqi <= 40 ? "airing_ok" : "airing_short")}</span></div></li>
          <li style="--i:2"><span>😷</span><div><b>${t("mask")}</b><br><span class="muted">${t(c.european_aqi > 80 ? "mask_yes" : "mask_no")}</span></div></li>
          <li style="--i:3"><span style="color:${uvC}">☀️</span><div><b>${esc(t("uv_tip", { v: uv.toFixed(0), l: uvL }))}</b><br><span class="muted">${t(uv >= 3 ? "uv_need" : "uv_noneed")}</span></div></li>
          ${c.dust != null && c.dust > 50 ? `<li style="--i:4"><span>🌪️</span><div><b>${esc(t("dust", { v: round(c.dust) }))}</b><br><span class="muted">${t("dust_haze")}</span></div></li>` : ""}
        </ul>
      </section>
    </div>
    <section class="card"><h2 class="card-title">${t("aqi48")}</h2>
      <div class="scroll-x"><div style="min-width:760px">${barChart({ values: vals, labels, color: (v) => aqiLevel(v).color, height: 170, width: 960, max: Math.max(60, ...vals), labelEvery: 4 })}</div></div>
    </section>
    <h2 class="section-title">${t("pollutants")}</h2>
    <section class="details">${tiles}</section>`;

    root.querySelectorAll("[data-num]").forEach((el) => { el.dataset.v = 0; animateNumber(el, +el.dataset.num, { dur: 900 }); });
    const b = root.querySelector(".gauge-text b");
    b.dataset.v = 0; animateNumber(b, +b.dataset.count, { dur: 1200 });
  },
};
