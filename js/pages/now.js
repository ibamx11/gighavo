import { esc, fmtT, hhmm, dayName, dayDate, wmo, icon, ICO, windDir, dayLength, nowIndex, round, severity, uvLevel, aqiLevel, animateNumber, sameCity } from "../core.js";

function summary(w) {
  const h = w.hourly, d = w.daily, c = w.current;
  const i0 = nowIndex(w), i1 = Math.min(i0 + 12, h.time.length);
  const temps = h.temperature_2m.slice(i0, i1);
  const probs = h.precipitation_probability.slice(i0, i1);
  const codes = h.weather_code.slice(i0, i1);
  const worst = codes.reduce((a, b) => (severity(b) > severity(a) ? b : a), codes[0]);
  const pmax = Math.max(...probs);
  const parts = [`Ближайшие 12 часов: ${wmo(worst)[0].toLowerCase()}, от ${fmtT(Math.min(...temps))} до ${fmtT(Math.max(...temps))}.`];
  if (pmax >= 60) {
    const at = probs.findIndex((p) => p >= 60);
    parts.push(`Осадки около ${hhmm(h.time[i0 + at])} (${pmax}%) — возьмите зонт ☂️`);
  } else if (pmax >= 30) parts.push(`Возможны осадки (до ${pmax}%).`);
  else parts.push("Осадков не ожидается.");
  if (c.wind_gusts_10m >= 12) parts.push(`Порывы ветра до ${round(c.wind_gusts_10m)} м/с.`);
  const uv = d.uv_index_max[0];
  if (uv >= 6) parts.push(`Высокий УФ-индекс (${uv.toFixed(0)}) — нужна защита от солнца.`);
  const diff = d.temperature_2m_max[1] - d.temperature_2m_max[0];
  if (Math.abs(diff) >= 3) parts.push(`Завтра ${diff > 0 ? "теплее" : "холоднее"} на ${round(Math.abs(diff))}°.`);
  return parts.join(" ");
}

function tiles(w, air) {
  const c = w.current, d = w.daily, h = w.hourly;
  const ni = nowIndex(w);
  const uvNow = h.uv_index[ni] ?? 0;
  const [uvL, uvC] = uvLevel(uvNow);
  const mm = round(c.pressure_msl * 0.750062);
  const vis = c.visibility != null ? (c.visibility >= 10000 ? "10+" : (c.visibility / 1000).toFixed(1)) : "—";
  const list = [
    { ico: ICO.wind, lbl: "Ветер", val: `${round(c.wind_speed_10m)}<small>м/с</small>`,
      note: `<svg class="compass" viewBox="0 0 24 24" style="--deg:${c.wind_direction_10m + 180}deg"><path d="M12 3l5 16-5-4-5 4z" fill="#fff"/></svg> ${windDir(c.wind_direction_10m)} · порывы ${round(c.wind_gusts_10m)} м/с` },
    { ico: ICO.drop, lbl: "Влажность", val: `${c.relative_humidity_2m}<small>%</small>`, note: `Точка росы ${fmtT(c.dew_point_2m)}`, meter: [c.relative_humidity_2m, "#7cc8ff"] },
    { ico: ICO.sun, lbl: "УФ-индекс", val: `${uvNow.toFixed(0)}`, note: `${uvL} · макс. ${d.uv_index_max[0].toFixed(0)}`, meter: [Math.min((uvNow / 11) * 100, 100), uvC] },
    { ico: ICO.gauge, lbl: "Давление", val: `${mm}<small>мм рт. ст.</small>`, note: mm > 765 ? "Повышенное" : mm < 750 ? "Пониженное" : "Нормальное" },
    { ico: ICO.sunrise, lbl: "Восход / закат", val: `${hhmm(d.sunrise[0])}`, note: `Закат в ${hhmm(d.sunset[0])} · день ${dayLength(d.sunrise[0], d.sunset[0])}`, sun: true },
    { ico: ICO.eye, lbl: "Видимость", val: `${vis}<small>км</small>`, note: c.visibility < 1000 ? "Плохая видимость" : c.visibility < 5000 ? "Дымка" : "Хорошая" },
    { ico: ICO.cloud, lbl: "Облачность", val: `${c.cloud_cover}<small>%</small>`, meter: [c.cloud_cover, "#dce6f0"], note: c.cloud_cover > 80 ? "Сплошная" : c.cloud_cover > 40 ? "Переменная" : "Небольшая" },
    { ico: ICO.umbrella, lbl: "Осадки сегодня", val: `${d.precipitation_sum[0].toFixed(1)}<small>мм</small>`, note: `Вероятность ${d.precipitation_probability_max[0]}%` },
  ];
  const aqi = air?.current?.european_aqi;
  if (aqi != null) {
    const L = aqiLevel(aqi);
    list.push({ ico: ICO.leaf, lbl: "Качество воздуха", val: `${round(aqi)}<small>AQI</small>`, note: `${L.label} · <a href="#/air">подробнее →</a>`, meter: [Math.min(aqi, 100), L.color] });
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

export default {
  title: "Сейчас",
  render(root, st, ctx) {
    const w = st.weather, c = w.current, city = st.city, d = w.daily;
    const isFav = st.favorites.some((f) => sameCity(f, city));
    const ni = nowIndex(w), h = w.hourly;

    let hourly = "";
    for (let i = ni; i < Math.min(ni + 25, h.time.length); i++) {
      const p = h.precipitation_probability[i], t = h.time[i];
      const label = i === ni ? "Сейчас" : hhmm(t) === "00:00" ? dayDate(t) : hhmm(t);
      hourly += `<div class="hour${i === ni ? " now" : ""}" style="--i:${i - ni}">
        <span class="t">${label}</span><span class="ico">${icon(h.weather_code[i], h.is_day[i])}</span>
        <span class="v">${fmtT(h.temperature_2m[i])}</span><span class="p">${p >= 10 ? `💧${p}%` : ""}</span></div>`;
    }

    const lo = Math.min(...d.temperature_2m_min.slice(0, 7)), hi = Math.max(...d.temperature_2m_max.slice(0, 7));
    const span = Math.max(hi - lo, 1);
    const daily = d.time.slice(0, 7).map((t, i) => {
      const a = ((d.temperature_2m_min[i] - lo) / span) * 100, b = ((d.temperature_2m_max[i] - lo) / span) * 100;
      const pp = d.precipitation_probability_max[i];
      return `<li class="day" style="--i:${i}" title="${esc(wmo(d.weather_code[i])[0])}">
        <span class="name">${dayName(t, i)}<small>${dayDate(t)}</small></span>
        <span class="ico">${icon(d.weather_code[i], 1)}</span>
        <span class="lo">${fmtT(d.temperature_2m_min[i])}</span>
        <span><span class="range"><i style="left:${a}%;right:${100 - b}%"></i></span>${pp >= 20 ? `<div class="pr">💧${pp}%</div>` : ""}</span>
        <span class="hi">${fmtT(d.temperature_2m_max[i])}</span></li>`;
    }).join("");

    const tl = tiles(w, st.air).map((t, i) => `<div class="tile" style="--i:${i}">
      <span class="lbl">${t.ico}${t.lbl}</span><span class="val">${t.val}</span>
      ${t.meter ? `<span class="meter"><i style="--w:${t.meter[0]}%;background:${t.meter[1]}"></i></span>` : ""}
      ${t.sun ? sunArc(w) : ""}<span class="note">${t.note}</span></div>`).join("");

    root.innerHTML = `
    <div class="layout">
      <section class="col-main">
        <article class="card hero">
          <div class="hero-top">
            <div><h1 class="city">${esc(city.name)}</h1>
              <p class="muted">${esc([city.admin && city.admin !== city.name ? city.admin : "", city.country, "местное время " + hhmm(c.time)].filter(Boolean).join(" · "))}</p></div>
            <button class="fav-btn" id="favBtn" aria-pressed="${isFav}" title="${isFav ? "Убрать из избранного" : "Добавить в избранное"}">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.3 5.8 21l1.6-7L2 9.3l7.1-.6L12 2l2.9 6.7 7.1.6-5.4 4.7 1.6 7z"/></svg>
              <span>${isFav ? "В избранном" : "В избранное"}</span></button>
          </div>
          <div class="hero-body">
            <div class="hero-icon">${icon(c.weather_code, c.is_day, true)}</div>
            <div><div class="temp" id="temp">${fmtT(c.temperature_2m)}</div>
              <div class="cond">${wmo(c.weather_code)[0]}</div>
              <div class="muted">Ощущается как ${fmtT(c.apparent_temperature)} · ↑${fmtT(d.temperature_2m_max[0])} ↓${fmtT(d.temperature_2m_min[0])}</div></div>
          </div>
          <p class="summary">${esc(summary(w))}</p>
        </article>
        <section class="card"><div class="card-head"><h2 class="card-title">Почасовой прогноз</h2><a class="more" href="#/forecast">Графики →</a></div>
          <div class="hourly">${hourly}</div></section>
        <section class="details">${tl}</section>
      </section>
      <aside class="col-side">
        <section class="card"><div class="card-head"><h2 class="card-title">Прогноз на 7 дней</h2><a class="more" href="#/forecast">14 дней →</a></div>
          <ul class="daily">${daily}</ul></section>
        <section class="card"><h2 class="card-title">Избранные города</h2><ul class="chips" id="favorites"></ul></section>
        <section class="card"><h2 class="card-title">Популярно сейчас</h2><ul class="chips" id="popular"></ul></section>
      </aside>
    </div>`;

    const tEl = root.querySelector("#temp");
    tEl.dataset.v = ctx.prevTemp ?? c.temperature_2m;
    animateNumber(tEl, c.temperature_2m, { suffix: "°", dur: 900 });
    ctx.prevTemp = c.temperature_2m;
    root.querySelector("#favBtn").addEventListener("click", ctx.toggleFavorite);
    ctx.renderFavorites(root.querySelector("#favorites"));
    ctx.renderPopular(root.querySelector("#popular"));
  },
};
