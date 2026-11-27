import { esc, round, hhmm, dayDate, aqiLevel, uvLevel, animateNumber } from "../core.js";
import { gauge, barChart } from "../charts.js";

// WHO 2021 guideline values (µg/m³)
const POLL = [
  { k: "pm2_5", name: "PM2.5", desc: "Мелкие частицы — проникают глубоко в лёгкие", limit: 15 },
  { k: "pm10", name: "PM10", desc: "Пыль и крупные частицы", limit: 45 },
  { k: "nitrogen_dioxide", name: "NO₂", desc: "Диоксид азота — выхлопы машин", limit: 25 },
  { k: "ozone", name: "O₃", desc: "Приземный озон — летом в жару", limit: 100 },
  { k: "sulphur_dioxide", name: "SO₂", desc: "Диоксид серы — промышленность, ТЭЦ", limit: 40 },
  { k: "carbon_monoxide", name: "CO", desc: "Угарный газ", limit: 4000 },
];

export default {
  title: "Воздух",
  render(root, st) {
    const a = st.air;
    if (!a?.current) {
      root.innerHTML = `<div class="page-head"><h1>Качество воздуха</h1></div><section class="card"><p class="muted">Данные о воздухе для этого места недоступны.</p></section>`;
      return;
    }
    const c = a.current, L = aqiLevel(c.european_aqi);
    const h = a.hourly;
    const k0 = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === c.time.slice(0, 13)));
    const idx = [...Array(Math.min(48, h.time.length - k0)).keys()].map((k) => k0 + k);
    const vals = idx.map((i) => h.european_aqi[i] ?? 0);
    const labels = idx.map((i, k) => (k === 0 ? "Сейчас" : hhmm(h.time[i]) === "00:00" ? dayDate(h.time[i]) : hhmm(h.time[i])));
    const best = idx.reduce((b, i) => ((h.european_aqi[i] ?? 999) < (h.european_aqi[b] ?? 999) ? i : b), idx[0]);
    const uv = c.uv_index ?? 0, [uvL, uvC] = uvLevel(uv);

    const tiles = POLL.map((p, n) => {
      const v = c[p.k];
      if (v == null) return "";
      const ratio = v / p.limit;
      const col = ratio < 0.5 ? "#4cd48a" : ratio < 1 ? "#ffd25a" : ratio < 2 ? "#ff9f43" : "#ff5e57";
      return `<div class="tile" style="--i:${n}">
        <span class="lbl">${p.name}</span>
        <span class="val"><span data-num="${v}">${round(v)}</span><small>мкг/м³</small></span>
        <span class="meter"><i style="--w:${Math.min(ratio * 50, 100)}%;background:${col}"></i></span>
        <span class="note">${p.desc}. Норма ВОЗ: ${p.limit}${ratio >= 1 ? ` · <b style="color:${col}">×${ratio.toFixed(1)}</b>` : ""}</span></div>`;
    }).join("");

    root.innerHTML = `
    <div class="page-head"><h1>Качество воздуха · ${esc(st.city.name)}</h1><p class="muted">Европейский индекс AQI: 0–20 отлично, 100+ опасно.</p></div>
    <div class="air-top">
      <section class="card air-gauge" style="--lvl:${L.color}">
        ${gauge({ value: c.european_aqi, max: 100, color: L.color, label: "AQI", sub: "AQI" })}
        <div class="air-level" style="color:${L.color}">${L.label}</div>
        <p class="air-advice">${esc(L.advice)}</p>
      </section>
      <section class="card air-tips">
        <h2 class="card-title">Советы</h2>
        <ul class="tips">
          <li style="--i:0"><span>🕐</span><div><b>Лучшее время для прогулки</b><br><span class="muted">${best === k0 ? "Прямо сейчас" : `${dayDate(h.time[best])}, ${hhmm(h.time[best])}`} — AQI ${round(h.european_aqi[best] ?? 0)}</span></div></li>
          <li style="--i:1"><span>🪟</span><div><b>Проветривание</b><br><span class="muted">${c.european_aqi <= 40 ? "Можно смело открывать окна" : "Проветривайте коротко, когда индекс ниже"}</span></div></li>
          <li style="--i:2"><span>😷</span><div><b>Маска</b><br><span class="muted">${c.european_aqi > 80 ? "Рекомендуется FFP2/N95 на улице" : "Не требуется"}</span></div></li>
          <li style="--i:3"><span style="color:${uvC}">☀️</span><div><b>УФ-индекс: ${uv.toFixed(0)} (${uvL})</b><br><span class="muted">${uv >= 3 ? "Нужен крем SPF 30+ и очки" : "Защита не нужна"}</span></div></li>
          ${c.dust != null && c.dust > 50 ? `<li style="--i:4"><span>🌪️</span><div><b>Пыль: ${round(c.dust)} мкг/м³</b><br><span class="muted">Возможна пыльная мгла</span></div></li>` : ""}
        </ul>
      </section>
    </div>
    <section class="card"><h2 class="card-title">Прогноз AQI на 48 часов</h2>
      <div class="scroll-x"><div style="min-width:760px">${barChart({ values: vals, labels, color: (v) => aqiLevel(v).color, height: 170, width: 960, max: Math.max(60, ...vals), labelEvery: 4 })}</div></div>
    </section>
    <h2 class="section-title">Загрязнители</h2>
    <section class="details">${tiles}</section>`;

    root.querySelectorAll("[data-num]").forEach((el) => { el.dataset.v = 0; animateNumber(el, +el.dataset.num, { dur: 900 }); });
    const b = root.querySelector(".gauge-text b");
    b.dataset.v = 0; animateNumber(b, +b.dataset.count, { dur: 1200 });
  },
};
