import { esc, fmtT, wmo, icon, round, fetchWeather, geocode, store, sameCity, dayName, toast } from "../core.js";
import { lineChart } from "../charts.js";

const COLORS = ["#ffd25a", "#7cc8ff", "#ff8fb1", "#8be3a7"];
const MAX = 4;

function getList(st) {
  let list = store.get("compare", null);
  if (!list || !list.length) {
    list = [st.city, ...st.favorites.filter((f) => !sameCity(f, st.city))].slice(0, 3)
      .map(({ name, country, lat, lon }) => ({ name, country, lat, lon }));
    const fallback = [
      { name: "Ташкент", country: "Узбекистан", lat: 41.2646, lon: 69.2163 },
      { name: "Москва", country: "Россия", lat: 55.7558, lon: 37.6173 },
      { name: "Дубай", country: "ОАЭ", lat: 25.2048, lon: 55.2708 },
    ];
    for (const f of fallback) if (list.length < 3 && !list.some((c) => sameCity(c, f))) list.push(f);
  }
  return list.slice(0, MAX);
}

export default {
  title: "Сравнить",
  async render(root, st, ctx) {
    let list = getList(st);
    const save = () => store.set("compare", list);

    root.innerHTML = `
    <div class="page-head"><h1>Сравнение городов</h1><p class="muted">До ${MAX} городов рядом: где сейчас теплее, суше и тише.</p></div>
    <div class="cmp-add card">
      <div class="search inline"><svg class="search-ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="cmpInput" type="search" placeholder="Добавить город для сравнения…" autocomplete="off" />
        <ul class="suggest" id="cmpSuggest" hidden></ul></div>
    </div>
    <div class="cmp-grid" id="cmpGrid"></div>
    <section class="card"><h2 class="card-title">Дневная температура на неделю</h2><div id="cmpChart"><div class="skeleton"></div></div><div class="legend" id="cmpLegend"></div></section>
    <section class="card"><h2 class="card-title">Итоги</h2><ul class="verdicts" id="cmpVerdict"></ul></section>`;

    const grid = root.querySelector("#cmpGrid");

    async function draw() {
      grid.innerHTML = list.map((_, i) => `<div class="card cmp-card skeleton" style="--i:${i}"></div>`).join("");
      const data = await Promise.all(list.map((c) => fetchWeather(c.lat, c.lon).catch(() => null)));
      if (!root.isConnected) return;
      grid.innerHTML = list.map((c, i) => {
        const w = data[i];
        if (!w) return `<div class="card cmp-card"><b>${esc(c.name)}</b><p class="muted">Нет данных</p></div>`;
        const cur = w.current;
        return `<article class="card cmp-card" style="--i:${i};--c:${COLORS[i]}">
          <button class="x" data-del="${i}" aria-label="Убрать ${esc(c.name)}">×</button>
          <div class="cmp-name"><i></i>${esc(c.name)}<small>${esc(c.country || "")}</small></div>
          <div class="cmp-main"><span class="cmp-ico">${icon(cur.weather_code, cur.is_day, true)}</span><span class="cmp-t">${fmtT(cur.temperature_2m)}</span></div>
          <div class="muted">${esc(wmo(cur.weather_code)[0])}</div>
          <dl class="cmp-facts">
            <div><dt>Ощущается</dt><dd>${fmtT(cur.apparent_temperature)}</dd></div>
            <div><dt>Влажность</dt><dd>${cur.relative_humidity_2m}%</dd></div>
            <div><dt>Ветер</dt><dd>${round(cur.wind_speed_10m)} м/с</dd></div>
            <div><dt>Осадки сегодня</dt><dd>${w.daily.precipitation_probability_max[0] ?? 0}%</dd></div>
          </dl>
          <button class="pop-btn" data-open="${i}">Открыть прогноз →</button>
        </article>`;
      }).join("") + (list.length < MAX ? `<button class="card cmp-card cmp-empty" id="cmpPlus"><span>＋</span>Добавить город</button>` : "");

      const ok = data.map((w, i) => [w, i]).filter(([w]) => w);
      const labels = ok.length ? ok[0][0].daily.time.slice(0, 7).map((t, i) => dayName(t, i)) : [];
      root.querySelector("#cmpChart").innerHTML = ok.length ? lineChart({
        series: ok.map(([w, i]) => ({ name: list[i].name, color: COLORS[i], values: w.daily.temperature_2m_max.slice(0, 7) })),
        labels: labels.map((l) => (l === "Сегодня" ? "Сег" : l === "Завтра" ? "Завт" : l)), height: 240,
      }) : "";
      root.querySelector("#cmpLegend").innerHTML = ok.map(([, i]) => `<span><i style="background:${COLORS[i]}"></i>${esc(list[i].name)}</span>`).join("");

      const v = [];
      if (ok.length >= 2) {
        const by = (f) => ok.reduce((a, b) => (f(b[0]) > f(a[0]) ? b : a));
        const warm = by((w) => w.current.temperature_2m), cold = by((w) => -w.current.temperature_2m);
        const dry = by((w) => -(w.daily.precipitation_probability_max[0] ?? 0));
        const calm = by((w) => -w.current.wind_speed_10m);
        const weekWarm = by((w) => w.daily.temperature_2m_max.slice(0, 7).reduce((a, b) => a + b, 0));
        v.push(`🔥 Теплее всего сейчас: <b>${esc(list[warm[1]].name)}</b> (${fmtT(warm[0].current.temperature_2m)})`);
        v.push(`❄️ Холоднее всего: <b>${esc(list[cold[1]].name)}</b> (${fmtT(cold[0].current.temperature_2m)})`);
        v.push(`☀️ Меньше всего шансов на осадки сегодня: <b>${esc(list[dry[1]].name)}</b>`);
        v.push(`🍃 Тише всего ветер: <b>${esc(list[calm[1]].name)}</b> (${round(calm[0].current.wind_speed_10m)} м/с)`);
        v.push(`📅 Самая тёплая неделя: <b>${esc(list[weekWarm[1]].name)}</b>`);
      } else v.push("Добавьте хотя бы два города, чтобы сравнить.");
      root.querySelector("#cmpVerdict").innerHTML = v.map((x, i) => `<li style="--i:${i}">${x}</li>`).join("");
    }

    grid.addEventListener("click", (e) => {
      const del = e.target.closest("[data-del]"), open = e.target.closest("[data-open]");
      if (del) { list.splice(+del.dataset.del, 1); save(); draw(); }
      else if (open) { const c = list[+open.dataset.open]; ctx.loadCity({ ...c, admin: "" }); location.hash = "#/"; }
      else if (e.target.closest("#cmpPlus")) root.querySelector("#cmpInput").focus();
    });

    // inline search
    const input = root.querySelector("#cmpInput"), sug = root.querySelector("#cmpSuggest");
    let results = [], deb, tok = 0;
    input.addEventListener("input", () => {
      clearTimeout(deb);
      const q = input.value.trim();
      if (q.length < 2) { sug.hidden = true; return; }
      deb = setTimeout(async () => {
        const t = ++tok;
        results = await geocode(q).catch(() => []);
        if (t !== tok) return;
        sug.innerHTML = results.length ? results.map((r, i) => `<li data-i="${i}"><span>${esc(r.name)}</span><span class="sub">${esc([r.admin, r.country].filter(Boolean).join(", "))}</span></li>`).join("") : `<li class="muted">Ничего не найдено</li>`;
        sug.hidden = false;
      }, 250);
    });
    const add = (r) => {
      if (!r) return;
      if (list.some((c) => sameCity(c, r))) { toast(`${r.name} уже в сравнении`); return; }
      if (list.length >= MAX) list.shift();
      list.push({ name: r.name, country: r.country, lat: r.lat, lon: r.lon });
      save(); input.value = ""; sug.hidden = true; draw();
    };
    sug.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); add(results[+li.dataset.i]); } });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && results[0]) { e.preventDefault(); add(results[0]); } });
    input.addEventListener("blur", () => setTimeout(() => (sug.hidden = true), 150));

    draw();
  },
};
