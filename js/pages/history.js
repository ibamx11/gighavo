// Weather history: climate normal, this day in history (trend + records), last 30 days, monthly climate, any day since 1940
import { t, esc, fmtT, conv, convD, round, icon, wmo, dayDate } from "../core.js";
import { lang, locale } from "../i18n.js";
import { lineChart, barChart } from "../charts.js";

const cache = new Map();
const UZ_M = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];
const monthName = (m) => (lang === "uz" ? UZ_M[m] : new Date(2001, m, 15).toLocaleDateString(locale(), { month: "short" }).replace(".", ""));
const isoDaysAgo = (base, n) => { const d = new Date(base + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** 1991..(today-6) daily archive + 31 recent days, computed into a reusable model */
function loadModel(lat, lon, today) {
  const key = `${(+lat).toFixed(2)},${(+lon).toFixed(2)},${today}`;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const end = isoDaysAgo(today, 6);
    const [arch, recent] = await Promise.all([
      getJSON(`https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=1991-01-01&end_date=${end}&timezone=auto&daily=temperature_2m_max,temperature_2m_min,precipitation_sum`),
      getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=auto&past_days=31&forecast_days=1&daily=temperature_2m_max,temperature_2m_min`),
    ]);
    const d = arch.daily;
    const rows = d.time.map((tm, i) => ({ date: tm, y: +tm.slice(0, 4), m: +tm.slice(5, 7) - 1, md: tm.slice(5), tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i], pr: d.precipitation_sum[i] }))
      .filter((r) => r.tmax != null && r.tmin != null);
    // normals by MM-DD from 1991-2020, smoothed with a ±3-day window
    const byMd = new Map();
    for (const r of rows) if (r.y <= 2020) { if (!byMd.has(r.md)) byMd.set(r.md, []); byMd.get(r.md).push(r); }
    const mdAt = (md, off) => { const dd = new Date(`2001-${md === "02-29" ? "02-28" : md}T12:00:00Z`); dd.setUTCDate(dd.getUTCDate() + off); return dd.toISOString().slice(5, 10); };
    const normalCache = new Map();
    const normal = (md) => {
      if (normalCache.has(md)) return normalCache.get(md);
      const pool = [];
      for (let o = -3; o <= 3; o++) pool.push(...(byMd.get(mdAt(md, o)) || []));
      const v = { tmax: avg(pool.map((r) => r.tmax)), tmin: avg(pool.map((r) => r.tmin)), pool };
      normalCache.set(md, v);
      return v;
    };
    return { rows, normal, recent: recent.daily, mdAt };
  })();
  p.catch(() => cache.delete(key));
  cache.set(key, p);
  return p;
}

function regression(xs, ys) {
  const n = xs.length, mx = avg(xs), my = avg(ys);
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const slope = den ? num / den : 0;
  return { slope, at: (x) => my + slope * (x - mx) };
}

export default {
  title: "tab_history",
  async render(root, st) {
    const w = st.weather, today = w.current.time.slice(0, 10), md = today.slice(5);
    const fcMax = w.daily.temperature_2m_max[0], fcMin = w.daily.temperature_2m_min[0];
    root.innerHTML = `
      <div class="page-head"><h1>${esc(t("hist_title", { city: st.city.name }))}</h1><p class="muted">${t("hist_sub")}</p></div>
      <div id="histBody"><section class="card hist-loading"><div class="spinner3d"><i></i><i></i><i></i></div><p>${t("hist_loading")}</p></section></div>
      <section class="card anyday">
        <h2 class="card-title">${t("any_day")}</h2>
        <form class="anyday-form" id="anyForm">
          <input type="date" id="anyDate" min="1940-01-01" max="${isoDaysAgo(today, 6)}" value="${isoDaysAgo(today, 365 * 10 + 2)}" required />
          <button class="pop-btn" type="submit">${t("show")}</button>
          <span class="muted small">${t("any_day_hint")}</span>
        </form>
        <div id="anyOut"></div>
      </section>`;

    // ---- any day since 1940 ----
    const out = root.querySelector("#anyOut");
    root.querySelector("#anyForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const dt = root.querySelector("#anyDate").value;
      if (!dt) return;
      out.innerHTML = `<p class="muted">${t("loading")}</p>`;
      try {
        const j = await getJSON(`https://archive-api.open-meteo.com/v1/archive?latitude=${st.city.lat}&longitude=${st.city.lon}&start_date=${dt}&end_date=${dt}&timezone=auto&wind_speed_unit=ms&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,wind_speed_10m_max`);
        const d = j.daily;
        if (d?.temperature_2m_max?.[0] == null) { out.innerHTML = `<p class="muted">${t("no_archive")}</p>`; return; }
        const label = new Date(dt + "T12:00:00").toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
        out.innerHTML = `<div class="anyday-card tilt"><div class="glare"></div>
          <span class="anyday-ico depth-3">${icon(d.weather_code[0], 1, true)}</span>
          <div class="depth-1"><b class="anyday-date">${esc(lang === "uz" ? `${+dt.slice(8)} ${UZ_M[+dt.slice(5, 7) - 1]} ${dt.slice(0, 4)}` : label)}</b>
            <div class="anyday-t">${fmtT(d.temperature_2m_max[0])} <span class="muted">/ ${fmtT(d.temperature_2m_min[0])}</span></div>
            <div>${esc(wmo(d.weather_code[0])[0])}</div>
            <div class="muted small">💧 ${(d.precipitation_sum[0] ?? 0).toFixed(1)} ${t("mm")}${d.snowfall_sum[0] ? ` · ❄️ ${d.snowfall_sum[0].toFixed(1)} cm` : ""} · 💨 ${round(d.wind_speed_10m_max[0] ?? 0)} ${t("ms")}</div></div></div>`;
      } catch { out.innerHTML = `<p class="muted">${t("load_fail")}</p>`; }
    });

    let M;
    try { M = await loadModel(st.city.lat, st.city.lon, today); }
    catch { if (root.isConnected) root.querySelector("#histBody").innerHTML = `<section class="card"><p class="muted">${t("hist_fail")}</p></section>`; return; }
    if (!root.isConnected || !root.querySelector("#histBody")) return;

    // ---- today vs normal ----
    const N = M.normal(md);
    const diff = fcMax - N.tmax;
    const pct = round((N.pool.filter((r) => r.tmax < fcMax).length / Math.max(N.pool.length, 1)) * 100);
    const diffTxt = Math.abs(diff) < 1 ? t("as_norm") : t(diff > 0 ? "warmer_norm" : "colder_norm", { v: round(Math.abs(convD(diff))) });
    const diffCls = Math.abs(diff) < 1 ? "eq" : diff > 0 ? "hot" : "cold";

    // ---- this day by year ----
    const years = M.rows.filter((r) => r.md === md);
    const reg = regression(years.map((r) => r.y), years.map((r) => r.tmax));
    const hot = years.reduce((a, b) => (b.tmax > a.tmax ? b : a), years[0]);
    const cold = years.reduce((a, b) => (b.tmax < a.tmax ? b : a), years[0]);
    const wet = years.reduce((a, b) => ((b.pr ?? 0) > (a.pr ?? 0) ? b : a), years[0]);
    const lastYear = years.find((r) => r.y === +today.slice(0, 4) - 1);
    const slope10 = convD(reg.slope * 10);

    // ---- last 30 days vs normal ----
    const rc = M.recent;
    const idx = rc.time.map((tm, i) => i).filter((i) => rc.time[i] < today).slice(-30);
    const actual = idx.map((i) => rc.temperature_2m_max[i]);
    const norm30 = idx.map((i) => M.normal(rc.time[i].slice(5)).tmax);
    const above = actual.filter((v, k) => v != null && v > norm30[k]).length;

    // ---- monthly climate ----
    const mon = [...Array(12)].map((_, m) => {
      const rs = M.rows.filter((r) => r.m === m && r.y <= 2020);
      const yearsN = new Set(rs.map((r) => r.y)).size || 1;
      return { tmax: avg(rs.map((r) => r.tmax)), tmin: avg(rs.map((r) => r.tmin)), pr: rs.reduce((s, r) => s + (r.pr || 0), 0) / yearsN };
    });

    const stat = (cls, lbl, val, sub) => `<div class="hstat ${cls}"><span>${lbl}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;

    root.querySelector("#histBody").innerHTML = `
      <div class="hist-top">
        <section class="card vsnorm tilt"><div class="glare"></div>
          <h2 class="card-title">${t("vs_normal")}</h2>
          <div class="vs-row depth-1">
            <div><span class="muted small">${t("today_fc")}</span><b class="vs-big">${fmtT(fcMax)}</b><span class="muted">/ ${fmtT(fcMin)}</span></div>
            <div class="vs-arrow ${diffCls}">${diff > 0 ? "▲" : diff < 0 ? "▼" : "●"}</div>
            <div><span class="muted small">${esc(t("normal_for", { d: dayDate(today) }))}</span><b class="vs-big">${fmtT(N.tmax)}</b><span class="muted">/ ${fmtT(N.tmin)}</span></div>
          </div>
          <p class="vs-verdict ${diffCls} depth-2">${esc(diffTxt)}</p>
          <div class="pct"><div class="pct-bar"><i style="--w:${pct}%"></i></div><span class="muted small">${esc(t("pctile", { p: pct }))}</span></div>
        </section>
        <section class="card hstats">
          ${stat("hot", "🔥 " + t("record_hot"), fmtT(hot.tmax), hot.y)}
          ${stat("cold", "🧊 " + t("record_cold"), fmtT(cold.tmax), cold.y)}
          ${stat("wet", "🌧️ " + t("record_wet"), `${(wet.pr ?? 0).toFixed(1)} ${t("mm")}`, wet.y)}
          ${lastYear ? stat("", "📅 " + t("last_year"), `${fmtT(lastYear.tmax)} / ${fmtT(lastYear.tmin)}`, lastYear.y) : ""}
          ${stat(slope10 > 0 ? "hot" : "cold", "📈 " + t("trend"), `${slope10 > 0 ? "+" : ""}${slope10.toFixed(1)}°`, esc(t("trend_txt", { v: (slope10 > 0 ? "+" : "") + slope10.toFixed(1) })))}
        </section>
      </div>
      <section class="card"><h2 class="card-title">${esc(t("this_day", { d: dayDate(today) }))}</h2>
        ${lineChart({ series: [{ name: t("day_max_t"), color: "#ffb14a", values: years.map((r) => conv(r.tmax)) }, { name: t("trend"), color: "#ff5e57", values: years.map((r) => conv(reg.at(r.y))) }],
          labels: years.map((r) => (r.y % 5 === 0 ? String(r.y) : "")), height: 230 })}
        <div class="legend"><span><i style="background:#ffb14a"></i>${t("day_max_t")}</span><span><i style="background:#ff5e57"></i>${t("trend")}: ${esc(t("trend_txt", { v: (slope10 > 0 ? "+" : "") + slope10.toFixed(1) }))}</span></div>
      </section>
      <section class="card"><h2 class="card-title">${t("last30")} <span class="badge">${above}/${actual.length} ▲</span></h2>
        ${lineChart({ series: [{ name: t("actual"), color: "#ffd25a", values: actual.map((v) => conv(v ?? 0)) }, { name: t("normal"), color: "#7cc8ff", values: norm30.map(conv) }],
          labels: idx.map((i, k) => (k % 5 === 0 ? dayDate(rc.time[i]) : "")), height: 220 })}
        <div class="legend"><span><i style="background:#ffd25a"></i>${t("actual")}</span><span><i style="background:#7cc8ff"></i>${t("normal")}</span></div>
      </section>
      <section class="card"><h2 class="card-title">${t("climate")}</h2>
        ${lineChart({ series: [{ name: t("avg_max"), color: "#ffb14a", values: mon.map((m) => conv(m.tmax)) }, { name: t("avg_min"), color: "#7cc8ff", values: mon.map((m) => conv(m.tmin)) }], labels: mon.map((_, i) => monthName(i)), height: 220 })}
        <div class="legend"><span><i style="background:#ffb14a"></i>${t("avg_max")}</span><span><i style="background:#7cc8ff"></i>${t("avg_min")}</span></div>
        <h2 class="card-title" style="margin-top:16px">${t("precip_month")}</h2>
        ${barChart({ values: mon.map((m) => m.pr), labels: mon.map((_, i) => monthName(i)), color: () => "#4aa3ff", height: 150, valueEvery: 1, unit: " " + t("mm") })}
      </section>`;
  },
};
