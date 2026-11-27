import { esc, fmtT, hhmm, dayName, dayDate, weekdayLong, wmo, icon, windDir, nowIndex, round, uvLevel, dayLength, store } from "../core.js";
import { smoothPath, lineChart, barChart } from "../charts.js";

function hourlyBig(w, n = 48) {
  const h = w.hourly, i0 = nowIndex(w);
  const idx = [...Array(Math.min(n, h.time.length - i0)).keys()].map((k) => i0 + k);
  const step = 62, W = idx.length * step, H = 300;
  const temps = idx.map((i) => h.temperature_2m[i]);
  let mn = Math.min(...temps), mx = Math.max(...temps);
  if (mx - mn < 4) { const m = (mx + mn) / 2; mn = m - 2; mx = m + 2; }
  const ty = (v) => 96 + (1 - (v - mn) / (mx - mn)) * 74;
  const pts = temps.map((v, k) => [k * step + step / 2, ty(v)]);
  const d = smoothPath(pts);
  let s = `<svg class="chart big" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <defs><linearGradient id="tg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffd25a" stop-opacity=".45"/><stop offset="1" stop-color="#ffd25a" stop-opacity="0"/></linearGradient></defs>`;
  idx.forEach((i, k) => {
    const x = k * step;
    const t = h.time[i];
    if (hhmm(t) === "00:00" && k) s += `<line x1="${x}" x2="${x}" y1="6" y2="${H - 6}" class="daysep"/><text class="dayl" x="${x + 6}" y="14">${esc(dayName(t.slice(0, 10), t.slice(0, 10) === w.daily.time[1] ? 1 : 2))}</text>`;
    s += `<text class="lbl strong" x="${x + step / 2}" y="34" text-anchor="middle">${k === 0 ? "Сейчас" : hhmm(t)}</text>`;
    s += `<g transform="translate(${x + step / 2 - 16} 42)"><svg width="32" height="32" viewBox="0 0 64 64">${icon(h.weather_code[i], h.is_day[i]).replace(/^<svg[^>]*>|<\/svg>$/g, "")}</svg></g>`;
  });
  s += `<path class="area" d="${d} L${pts.at(-1)[0]},186 L${pts[0][0]},186 Z" fill="url(#tg)"/>`;
  s += `<path class="line draw slow" pathLength="1" d="${d}" stroke="#ffd25a"/>`;
  pts.forEach(([x, y], k) => { s += `<circle class="dot" cx="${x}" cy="${y}" r="3" fill="#ffd25a" style="animation-delay:${0.4 + k * 0.02}s"/><text class="val" x="${x}" y="${y - 9}" text-anchor="middle">${round(temps[k])}°</text>`; });
  // precipitation bars
  idx.forEach((i, k) => {
    const p = h.precipitation_probability[i] ?? 0, mm = h.precipitation[i] ?? 0;
    const bh = (p / 100) * 50;
    const x = k * step + step / 2;
    s += `<rect class="bar" x="${x - 10}" y="${246 - bh}" width="20" height="${Math.max(bh, 1.5)}" rx="4" fill="rgba(124,200,255,${0.35 + p / 160})" style="animation-delay:${k * 0.01}s"/>`;
    s += `<text class="lbl" x="${x}" y="262" text-anchor="middle">${p ? p + "%" : "·"}</text>`;
    if (mm >= 0.1) s += `<text class="lbl tiny" x="${x}" y="${238 - bh}" text-anchor="middle">${mm.toFixed(1)}</text>`;
  });
  // wind row
  idx.forEach((i, k) => {
    const x = k * step + step / 2;
    s += `<text class="lbl" x="${x}" y="290" text-anchor="middle">${round(h.wind_speed_10m[i])} м/с</text>`;
  });
  s += `<text class="axis" x="4" y="200">Осадки</text><text class="axis" x="4" y="276">Ветер</text>`;
  return s + `</svg>`;
}

function dayDetails(w, i) {
  const d = w.daily;
  const [uvL] = uvLevel(d.uv_index_max[i] ?? 0);
  const h = w.hourly;
  const hrs = h.time.map((t, k) => [t, k]).filter(([t]) => t.startsWith(d.time[i])).filter((_, k) => k % 3 === 0);
  const strip = hrs.map(([t, k]) => `<div class="mini"><span>${hhmm(t)}</span><span class="ico">${icon(h.weather_code[k], h.is_day[k])}</span><b>${fmtT(h.temperature_2m[k])}</b></div>`).join("");
  return `<div class="day-more">
    <div class="mini-strip">${strip}</div>
    <div class="facts">
      <div><span>Ощущается</span><b>${fmtT(d.apparent_temperature_min[i])} … ${fmtT(d.apparent_temperature_max[i])}</b></div>
      <div><span>Осадки</span><b>${d.precipitation_sum[i].toFixed(1)} мм · ${d.precipitation_probability_max[i] ?? 0}%</b></div>
      <div><span>Ветер</span><b>${round(d.wind_speed_10m_max[i])} м/с, ${windDir(d.wind_direction_10m_dominant[i])} · порывы ${round(d.wind_gusts_10m_max[i])}</b></div>
      <div><span>УФ-индекс</span><b>${(d.uv_index_max[i] ?? 0).toFixed(0)} · ${uvL}</b></div>
      <div><span>Восход / закат</span><b>${hhmm(d.sunrise[i])} / ${hhmm(d.sunset[i])}</b></div>
      <div><span>Световой день</span><b>${dayLength(d.sunrise[i], d.sunset[i])}</b></div>
    </div></div>`;
}

export default {
  title: "Прогноз",
  render(root, st) {
    const w = st.weather, d = w.daily;
    const mode = store.get("fcMode", "48");
    const labels = d.time.map((t, i) => (i === 0 ? "Сег" : dayName(t, 2)));
    const days = d.time.map((t, i) => `<li class="fday" style="--i:${i}">
      <button class="fday-row" aria-expanded="false" data-i="${i}">
        <span class="name">${i < 2 ? dayName(t, i) : weekdayLong(t)}<small>${dayDate(t)}</small></span>
        <span class="ico">${icon(d.weather_code[i], 1)}</span>
        <span class="cond-s">${esc(wmo(d.weather_code[i])[0])}</span>
        <span class="pp">${(d.precipitation_probability_max[i] ?? 0) >= 20 ? `💧${d.precipitation_probability_max[i]}%` : ""}</span>
        <span class="temps"><b>${fmtT(d.temperature_2m_max[i])}</b> <span class="muted">${fmtT(d.temperature_2m_min[i])}</span></span>
        <svg class="chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div class="fday-body"><div>${dayDetails(w, i)}</div></div></li>`).join("");

    root.innerHTML = `
    <div class="page-head"><h1>Прогноз · ${esc(st.city.name)}</h1>
      <div class="seg" role="tablist">
        <button role="tab" data-mode="48" aria-selected="${mode === "48"}">48 часов</button>
        <button role="tab" data-mode="14" aria-selected="${mode === "14"}">14 дней</button>
      </div></div>
    <section class="card fc-panel" ${mode === "48" ? "" : "hidden"} id="p48">
      <h2 class="card-title">Температура, осадки и ветер — 48 часов</h2>
      <div class="scroll-x">${hourlyBig(w)}</div>
      <p class="muted small hint">← листайте график →</p>
    </section>
    <section class="card fc-panel" ${mode === "14" ? "" : "hidden"} id="p14">
      <h2 class="card-title">Температура на 14 дней</h2>
      ${lineChart({ series: [{ name: "Макс", color: "#ffb14a", values: d.temperature_2m_max }, { name: "Мин", color: "#7cc8ff", values: d.temperature_2m_min }], labels, height: 240 })}
      <div class="legend"><span><i style="background:#ffb14a"></i>Днём (макс.)</span><span><i style="background:#7cc8ff"></i>Ночью (мин.)</span></div>
      <h2 class="card-title" style="margin-top:18px">Осадки, мм</h2>
      ${barChart({ values: d.precipitation_sum, labels, color: (v) => (v >= 5 ? "#4aa3ff" : "#7cc8ff"), height: 150, unit: " мм", valueEvery: 1 })}
    </section>
    <section class="card"><h2 class="card-title">По дням — нажмите, чтобы раскрыть</h2><ul class="fdays">${days}</ul></section>`;

    root.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
      store.set("fcMode", b.dataset.mode);
      root.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-selected", x === b));
      root.querySelector("#p48").hidden = b.dataset.mode !== "48";
      root.querySelector("#p14").hidden = b.dataset.mode !== "14";
      const p = root.querySelector(b.dataset.mode === "48" ? "#p48" : "#p14");
      p.classList.remove("replay"); void p.offsetWidth; p.classList.add("replay");
    }));
    root.querySelectorAll(".fday-row").forEach((b) => b.addEventListener("click", () => {
      const open = b.getAttribute("aria-expanded") === "true";
      b.setAttribute("aria-expanded", !open);
      b.parentElement.classList.toggle("open", !open);
    }));
  },
};
