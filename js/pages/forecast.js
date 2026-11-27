import { t, esc, fmtT, conv, hhmm, dayName, dayDate, weekdayLong, wmo, icon, windDir, nowIndex, round, uvLevel, dayLength, store } from "../core.js";
import { smoothPath, lineChart, barChart } from "../charts.js";

function hourlyBig(w, n = 48) {
  const h = w.hourly, i0 = nowIndex(w);
  const idx = [...Array(Math.min(n, h.time.length - i0)).keys()].map((k) => i0 + k);
  const step = 62, W = idx.length * step, H = 300;
  const temps = idx.map((i) => conv(h.temperature_2m[i]));
  let mn = Math.min(...temps), mx = Math.max(...temps);
  if (mx - mn < 4) { const m = (mx + mn) / 2; mn = m - 2; mx = m + 2; }
  const ty = (v) => 96 + (1 - (v - mn) / (mx - mn)) * 74;
  const pts = temps.map((v, k) => [k * step + step / 2, ty(v)]);
  const d = smoothPath(pts);
  let s = `<svg class="chart big" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <defs><linearGradient id="tg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffd25a" stop-opacity=".45"/><stop offset="1" stop-color="#ffd25a" stop-opacity="0"/></linearGradient></defs>`;
  idx.forEach((i, k) => {
    const x = k * step, tm = h.time[i];
    if (hhmm(tm) === "00:00" && k) s += `<line x1="${x}" x2="${x}" y1="6" y2="${H - 6}" class="daysep"/><text class="dayl" x="${x + 6}" y="14">${esc(dayName(tm, tm.slice(0, 10) === w.daily.time[1] ? 1 : 2))}</text>`;
    s += `<text class="lbl strong" x="${x + step / 2}" y="34" text-anchor="middle">${k === 0 ? esc(t("now")) : hhmm(tm)}</text>`;
    s += `<g transform="translate(${x + step / 2 - 16} 42)"><svg width="32" height="32" viewBox="0 0 64 64">${icon(h.weather_code[i], h.is_day[i]).replace(/^<svg[^>]*>|<\/svg>$/g, "")}</svg></g>`;
  });
  s += `<path class="area" d="${d} L${pts.at(-1)[0]},186 L${pts[0][0]},186 Z" fill="url(#tg)"/>`;
  s += `<path class="line draw slow" pathLength="1" d="${d}" stroke="#ffd25a"/>`;
  pts.forEach(([x, y], k) => { s += `<circle class="dot" cx="${x}" cy="${y}" r="3" fill="#ffd25a" style="animation-delay:${0.4 + k * 0.02}s"/><text class="val" x="${x}" y="${y - 9}" text-anchor="middle">${round(temps[k])}°</text>`; });
  idx.forEach((i, k) => {
    const p = h.precipitation_probability[i] ?? 0, mm = h.precipitation[i] ?? 0;
    const bh = (p / 100) * 50, x = k * step + step / 2;
    s += `<rect class="bar" x="${x - 10}" y="${246 - bh}" width="20" height="${Math.max(bh, 1.5)}" rx="4" fill="rgba(124,200,255,${0.35 + p / 160})" style="animation-delay:${k * 0.01}s"/>`;
    s += `<text class="lbl" x="${x}" y="262" text-anchor="middle">${p ? p + "%" : "·"}</text>`;
    if (mm >= 0.1) s += `<text class="lbl tiny" x="${x}" y="${238 - bh}" text-anchor="middle">${mm.toFixed(1)}</text>`;
    s += `<text class="lbl" x="${x}" y="290" text-anchor="middle">${round(h.wind_speed_10m[i])} ${esc(t("ms"))}</text>`;
  });
  s += `<text class="axis" x="4" y="200">${esc(t("axis_precip"))}</text><text class="axis" x="4" y="276">${esc(t("axis_wind"))}</text>`;
  return s + `</svg>`;
}

function dayDetails(w, i) {
  const d = w.daily, h = w.hourly;
  const [uvL] = uvLevel(d.uv_index_max[i] ?? 0);
  const hrs = h.time.map((tm, k) => [tm, k]).filter(([tm]) => tm.startsWith(d.time[i])).filter((_, k) => k % 3 === 0);
  const strip = hrs.map(([tm, k]) => `<div class="mini"><span>${hhmm(tm)}</span><span class="ico">${icon(h.weather_code[k], h.is_day[k])}</span><b>${fmtT(h.temperature_2m[k])}</b></div>`).join("");
  return `<div class="day-more">
    <div class="mini-strip">${strip}</div>
    <div class="facts">
      <div><span>${t("feels_short")}</span><b>${fmtT(d.apparent_temperature_min[i])} … ${fmtT(d.apparent_temperature_max[i])}</b></div>
      <div><span>${t("precip")}</span><b>${d.precipitation_sum[i].toFixed(1)} ${t("mm")} · ${d.precipitation_probability_max[i] ?? 0}%</b></div>
      <div><span>${t("wind")}</span><b>${esc(t("wind_val", { v: round(d.wind_speed_10m_max[i]), dir: windDir(d.wind_direction_10m_dominant[i]), g: round(d.wind_gusts_10m_max[i]) }))}</b></div>
      <div><span>${t("uv")}</span><b>${(d.uv_index_max[i] ?? 0).toFixed(0)} · ${uvL}</b></div>
      <div><span>${t("sun")}</span><b>${hhmm(d.sunrise[i])} / ${hhmm(d.sunset[i])}</b></div>
      <div><span>${t("daylight")}</span><b>${dayLength(d.sunrise[i], d.sunset[i])}</b></div>
    </div></div>`;
}

export default {
  title: "tab_forecast",
  render(root, st) {
    const w = st.weather, d = w.daily;
    const mode = store.get("fcMode", "48");
    const labels = d.time.map((tm, i) => dayName(tm, i, true));
    const days = d.time.map((tm, i) => `<li class="fday" style="--i:${i}">
      <button class="fday-row" aria-expanded="false" data-i="${i}">
        <span class="name">${i < 2 ? dayName(tm, i) : weekdayLong(tm)}<small>${dayDate(tm)}</small></span>
        <span class="ico">${icon(d.weather_code[i], 1)}</span>
        <span class="cond-s">${esc(wmo(d.weather_code[i])[0])}</span>
        <span class="pp">${(d.precipitation_probability_max[i] ?? 0) >= 20 ? `💧${d.precipitation_probability_max[i]}%` : ""}</span>
        <span class="temps"><b>${fmtT(d.temperature_2m_max[i])}</b> <span class="muted">${fmtT(d.temperature_2m_min[i])}</span></span>
        <svg class="chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div class="fday-body"><div>${dayDetails(w, i)}</div></div></li>`).join("");

    root.innerHTML = `
    <div class="page-head"><h1>${esc(t("fc_title", { city: st.city.name }))}</h1>
      <div class="seg" role="tablist">
        <button role="tab" data-mode="48" aria-selected="${mode === "48"}">${t("h48")}</button>
        <button role="tab" data-mode="14" aria-selected="${mode === "14"}">${t("d14")}</button>
      </div></div>
    <section class="card fc-panel" ${mode === "48" ? "" : "hidden"} id="p48">
      <h2 class="card-title">${t("fc48_title")}</h2>
      <div class="scroll-x">${hourlyBig(w)}</div>
      <p class="muted small hint">${t("swipe")}</p>
    </section>
    <section class="card fc-panel" ${mode === "14" ? "" : "hidden"} id="p14">
      <h2 class="card-title">${t("t14")}</h2>
      ${lineChart({ series: [{ name: t("day_max"), color: "#ffb14a", values: d.temperature_2m_max.map(conv) }, { name: t("night_min"), color: "#7cc8ff", values: d.temperature_2m_min.map(conv) }], labels, height: 240 })}
      <div class="legend"><span><i style="background:#ffb14a"></i>${t("day_max")}</span><span><i style="background:#7cc8ff"></i>${t("night_min")}</span></div>
      <h2 class="card-title" style="margin-top:18px">${t("precip_mm")}</h2>
      ${barChart({ values: d.precipitation_sum, labels, color: (v) => (v >= 5 ? "#4aa3ff" : "#7cc8ff"), height: 150, unit: " " + t("mm"), valueEvery: 1 })}
    </section>
    <section class="card"><h2 class="card-title">${t("by_day")}</h2><ul class="fdays">${days}</ul></section>`;

    root.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
      store.set("fcMode", b.dataset.mode);
      root.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-selected", x === b));
      root.querySelector("#p48").hidden = b.dataset.mode !== "48";
      root.querySelector("#p14").hidden = b.dataset.mode !== "14";
    }));
    root.querySelectorAll(".fday-row").forEach((b) => b.addEventListener("click", () => {
      const open = b.getAttribute("aria-expanded") === "true";
      b.setAttribute("aria-expanded", !open);
      b.parentElement.classList.toggle("open", !open);
    }));
  },
};
