import { t, esc, fmtT, conv, hhmm, dayName, dayDate, wmo, icon, ICO, windDir, dayLength, nowIndex, round, severity, uvLevel, aqiLevel, animateNumber, sameCity, pressure, pressureLevel, convD } from "../core.js";
import { alerts, wear, activities } from "../insights.js";

function summary(w) {
  const h = w.hourly, d = w.daily, c = w.current;
  const i0 = nowIndex(w), i1 = Math.min(i0 + 12, h.time.length);
  const temps = h.temperature_2m.slice(i0, i1);
  const probs = h.precipitation_probability.slice(i0, i1);
  const codes = h.weather_code.slice(i0, i1);
  const worst = codes.reduce((a, b) => (severity(b) > severity(a) ? b : a), codes[0]);
  const pmax = Math.max(...probs);
  const parts = [t("sum_next12", { cond: wmo(worst)[0].toLowerCase(), a: fmtT(Math.min(...temps)), b: fmtT(Math.max(...temps)) })];
  if (pmax >= 60) parts.push(t("sum_rain_at", { time: hhmm(h.time[i0 + probs.findIndex((p) => p >= 60)]), p: pmax }));
  else if (pmax >= 30) parts.push(t("sum_rain_maybe", { p: pmax }));
  else parts.push(t("sum_dry"));
  if (c.wind_gusts_10m >= 12) parts.push(t("sum_gusts", { v: round(c.wind_gusts_10m) }));
  const uv = d.uv_index_max[0];
  if (uv >= 6) parts.push(t("sum_uv", { v: uv.toFixed(0) }));
  const diff = d.temperature_2m_max[1] - d.temperature_2m_max[0];
  if (Math.abs(diff) >= 3) parts.push(t(diff > 0 ? "sum_warmer" : "sum_colder", { v: round(Math.abs(convD(diff))) }));
  return parts.join(" ");
}

function tiles(w, air) {
  const c = w.current, d = w.daily, h = w.hourly;
  const uvNow = h.uv_index[nowIndex(w)] ?? 0;
  const [uvL, uvC] = uvLevel(uvNow);
  const vis = c.visibility != null ? (c.visibility >= 10000 ? "10+" : (c.visibility / 1000).toFixed(1)) : "—";
  const list = [
    { ico: ICO.wind, lbl: t("wind"), val: `${round(c.wind_speed_10m)}<small>${t("ms")}</small>`,
      note: `<svg class="compass" viewBox="0 0 24 24" style="--deg:${c.wind_direction_10m + 180}deg"><path d="M12 3l5 16-5-4-5 4z" fill="#fff"/></svg> ${windDir(c.wind_direction_10m)} · ${t("gusts", { v: round(c.wind_gusts_10m) })}` },
    { ico: ICO.drop, lbl: t("humidity"), val: `${c.relative_humidity_2m}<small>%</small>`, note: t("dew", { t: fmtT(c.dew_point_2m) }), meter: [c.relative_humidity_2m, "#7cc8ff"] },
    { ico: ICO.sun, lbl: t("uv"), val: `${uvNow.toFixed(0)}`, note: `${uvL} · ${t("uv_max", { v: d.uv_index_max[0].toFixed(0) })}`, meter: [Math.min((uvNow / 11) * 100, 100), uvC] },
    { ico: ICO.gauge, lbl: t("pressure"), val: `${pressure(c.pressure_msl)}<small>${t("p_unit")}</small>`, note: t(pressureLevel(c.pressure_msl)) },
    { ico: ICO.sunrise, lbl: t("sun"), val: `${hhmm(d.sunrise[0])}`, note: t("sunset_at", { t: hhmm(d.sunset[0]), d: dayLength(d.sunrise[0], d.sunset[0]) }), sun: true },
    { ico: ICO.eye, lbl: t("visibility"), val: `${vis}<small>${t("km")}</small>`, note: t(c.visibility < 1000 ? "vis_poor" : c.visibility < 5000 ? "vis_haze" : "vis_good") },
    { ico: ICO.cloud, lbl: t("clouds"), val: `${c.cloud_cover}<small>%</small>`, meter: [c.cloud_cover, "#dce6f0"], note: t(c.cloud_cover > 80 ? "cl_full" : c.cloud_cover > 40 ? "cl_part" : "cl_few") },
    { ico: ICO.umbrella, lbl: t("precip_today"), val: `${d.precipitation_sum[0].toFixed(1)}<small>${t("mm")}</small>`, note: t("prob", { p: d.precipitation_probability_max[0] ?? 0 }) },
  ];
  const aqi = air?.current?.european_aqi;
  if (aqi != null) {
    const L = aqiLevel(aqi);
    list.push({ ico: ICO.leaf, lbl: t("aq"), val: `${round(aqi)}<small>AQI</small>`, note: `${L.label} · <a href="#/air">${t("more")}</a>`, meter: [Math.min(aqi, 100), L.color] });
  }
  return list;
}

function sunArc(w) {
  const d = w.daily;
  const now = Date.parse(w.current.time), rise = Date.parse(d.sunrise[0]), set = Date.parse(d.sunset[0]);
  const f = Math.max(0, Math.min(1, (now - rise) / (set - rise)));
  const a = Math.PI * (1 - f);
  const x = 50 + 40 * Math.cos(a), y = 46 - 36 * Math.sin(a);
  return `<svg class="sunarc" viewBox="0 0 100 52"><path d="M10 46 A40 36 0 0 1 90 46" fill="none" stroke="rgba(255,255,255,.35)" stroke-dasharray="3 4"/>
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#FFD25A" class="sundot"/></svg>`;
}

const ring = (score, color) => {
  const C = 2 * Math.PI * 22;
  return `<svg class="ring" viewBox="0 0 54 54"><circle cx="27" cy="27" r="22" class="ring-bg"/>
    <circle cx="27" cy="27" r="22" class="ring-fg" stroke="${color}" style="--c:${C};--off:${C * (1 - score / 10)}" stroke-dasharray="${C}"/></svg>`;
};

export default {
  title: "tab_now",
  render(root, st, ctx) {
    const w = st.weather, c = w.current, city = st.city, d = w.daily;
    const isFav = st.favorites.some((f) => sameCity(f, city));
    const ni = nowIndex(w), h = w.hourly;

    let hourly = "";
    for (let i = ni; i < Math.min(ni + 25, h.time.length); i++) {
      const p = h.precipitation_probability[i], tm = h.time[i];
      const label = i === ni ? t("now") : hhmm(tm) === "00:00" ? dayDate(tm) : hhmm(tm);
      hourly += `<div class="hour${i === ni ? " now" : ""}" style="--i:${i - ni}">
        <span class="t">${label}</span><span class="ico">${icon(h.weather_code[i], h.is_day[i])}</span>
        <span class="v">${fmtT(h.temperature_2m[i])}</span><span class="p">${p >= 10 ? `💧${p}%` : ""}</span></div>`;
    }

    const lo = Math.min(...d.temperature_2m_min.slice(0, 7)), hi = Math.max(...d.temperature_2m_max.slice(0, 7));
    const span = Math.max(hi - lo, 1);
    const daily = d.time.slice(0, 7).map((tm, i) => {
      const a = ((d.temperature_2m_min[i] - lo) / span) * 100, b = ((d.temperature_2m_max[i] - lo) / span) * 100;
      const pp = d.precipitation_probability_max[i];
      return `<li class="day" style="--i:${i}" title="${esc(wmo(d.weather_code[i])[0])}">
        <span class="name">${dayName(tm, i)}<small>${dayDate(tm)}</small></span>
        <span class="ico">${icon(d.weather_code[i], 1)}</span>
        <span class="lo">${fmtT(d.temperature_2m_min[i])}</span>
        <span><span class="range"><i style="left:${a}%;right:${100 - b}%"></i></span>${pp >= 20 ? `<div class="pr">💧${pp}%</div>` : ""}</span>
        <span class="hi">${fmtT(d.temperature_2m_max[i])}</span></li>`;
    }).join("");

    const tl = tiles(w, st.air).map((x, i) => `<div class="tile tilt" style="--i:${i}">
      <span class="lbl">${x.ico}${x.lbl}</span><span class="val">${x.val}</span>
      ${x.meter ? `<span class="meter"><i style="--w:${x.meter[0]}%;background:${x.meter[1]}"></i></span>` : ""}
      ${x.sun ? sunArc(w) : ""}<span class="note">${x.note}</span></div>`).join("");

    const al = alerts(w);
    const alHtml = al.length ? `<div class="alerts" role="alert" aria-label="${esc(t("alerts_title"))}">${al.map((a, i) => `<span class="alert lv${a.level}" style="--i:${i}">${a.icon} ${esc(a.text)}</span>`).join("")}</div>` : "";

    const wr = wear(w, st.air);
    const acts = activities(w, st.air);

    root.innerHTML = `
    <div class="layout">
      <section class="col-main">
        <article class="card hero tilt tilt-strong">
          <div class="glare"></div>
          ${alHtml}
          <div class="hero-top">
            <div class="depth-1"><h1 class="city">${esc(city.name)}</h1>
              <p class="muted">${esc([city.admin && city.admin !== city.name ? city.admin : "", city.country, t("local_time", { t: hhmm(c.time) })].filter(Boolean).join(" · "))}</p></div>
            <div class="hero-actions depth-1">
              <button class="icon-btn small" id="voiceBtn" title="${esc(t("voice"))}" aria-label="${esc(t("voice"))}"><svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path class="wave" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg></button>
              <button class="icon-btn small" id="cardBtn" title="${esc(t("card"))}" aria-label="${esc(t("card"))}"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 8"/></svg></button>
              <button class="icon-btn small" id="shareBtn" title="${esc(t("share"))}" aria-label="${esc(t("share"))}">${ICO.share}</button>
              <button class="fav-btn" id="favBtn" aria-pressed="${isFav}" title="${esc(t(isFav ? "fav_in" : "fav_add"))}">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.3 5.8 21l1.6-7L2 9.3l7.1-.6L12 2l2.9 6.7 7.1.6-5.4 4.7 1.6 7z"/></svg>
                <span>${esc(t(isFav ? "fav_in" : "fav_add"))}</span></button>
            </div>
          </div>
          <div class="hero-body">
            <div class="hero-icon depth-3">${icon(c.weather_code, c.is_day, true)}</div>
            <div class="depth-2"><div class="temp" id="temp">${fmtT(c.temperature_2m)}</div>
              <div class="cond">${esc(wmo(c.weather_code)[0])}</div>
              <div class="muted">${esc(t("feels", { t: fmtT(c.apparent_temperature) }))} · ↑${fmtT(d.temperature_2m_max[0])} ↓${fmtT(d.temperature_2m_min[0])}</div></div>
          </div>
          <p class="summary depth-1">${esc(summary(w))}</p>
        </article>
        <section class="card"><div class="card-head"><h2 class="card-title">${t("hourly_title")}</h2><a class="more" href="#/forecast">${t("charts_link")}</a></div>
          <div class="hourly">${hourly}</div></section>
        <div class="duo">
          <section class="card wear tilt">
            <div class="glare"></div>
            <h2 class="card-title">${t("wear_title")}</h2>
            <p class="wear-head">${esc(wr.head)} <span class="muted">(${fmtT(wr.feels)})</span></p>
            <ul class="wear-list">${wr.items.map((x, i) => `<li style="--i:${i}"><span class="we">${x.emoji}</span>${esc(x.text)}</li>`).join("")}</ul>
          </section>
          <section class="card acts tilt">
            <div class="glare"></div>
            <h2 class="card-title">${t("act_title")}</h2>
            <ul class="act-list">${acts.map((a, i) => `<li style="--i:${i}">
              <span class="act-ring">${ring(a.score, a.color)}<b>${a.score.toFixed(a.score % 1 ? 1 : 0)}</b></span>
              <span class="act-txt"><span>${a.emoji} ${esc(a.name)}</span><small style="color:${a.color}">${esc(a.label)}</small></span></li>`).join("")}</ul>
          </section>
        </div>
        <section class="details">${tl}</section>
      </section>
      <aside class="col-side">
        <section class="card"><div class="card-head"><h2 class="card-title">${t("days7")}</h2><a class="more" href="#/forecast">${t("days14_link")}</a></div>
          <ul class="daily">${daily}</ul></section>
        <section class="card"><h2 class="card-title">${t("favorites")}</h2><ul class="chips" id="favorites"></ul></section>
        <section class="card"><h2 class="card-title">${t("popular")}</h2><ul class="chips" id="popular"></ul></section>
      </aside>
    </div>`;

    const tEl = root.querySelector("#temp");
    tEl.dataset.v = ctx.prevTemp ?? conv(c.temperature_2m);
    animateNumber(tEl, conv(c.temperature_2m), { suffix: "°", dur: 900 });
    ctx.prevTemp = conv(c.temperature_2m);
    root.querySelector("#favBtn").addEventListener("click", ctx.toggleFavorite);
    root.querySelector("#shareBtn").addEventListener("click", ctx.share);
    const vb = root.querySelector("#voiceBtn");
    vb.addEventListener("click", () => ctx.speak(vb));
    root.querySelector("#cardBtn").addEventListener("click", ctx.shareCard);
    ctx.renderFavorites(root.querySelector("#favorites"));
    ctx.renderPopular(root.querySelector("#popular"));
  },
};
