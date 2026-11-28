import { t, esc, fmtT, conv, wmo, icon, round, fetchWeather, geocode, store, sameCity, dayName, toast, localizeCity, localizeNames } from "../core.js";
import { lang } from "../i18n.js";
import { lineChart } from "../charts.js";

const COLORS = ["#ffd25a", "#7cc8ff", "#ff8fb1", "#8be3a7"];
const MAX = 4;
const L3 = (ru, en, uz) => ({ ru, en, uz }[lang]);

function getList(st) {
  let list = store.get("compare", null);
  if (!list || !list.length) {
    list = [st.city, ...st.favorites.filter((f) => !sameCity(f, st.city))].slice(0, 3)
      .map(({ name, country, lat, lon }) => ({ name, country, lat, lon }));
    const fallback = [
      { name: L3("Ташкент", "Tashkent", "Toshkent"), country: L3("Узбекистан", "Uzbekistan", "O‘zbekiston"), lat: 41.2646, lon: 69.2163 },
      { name: L3("Москва", "Moscow", "Moskva"), country: L3("Россия", "Russia", "Rossiya"), lat: 55.7558, lon: 37.6173 },
      { name: L3("Дубай", "Dubai", "Dubay"), country: L3("ОАЭ", "UAE", "BAA"), lat: 25.2048, lon: 55.2708 },
    ];
    for (const f of fallback) if (list.length < 3 && !list.some((c) => sameCity(c, f))) list.push(f);
  }
  return list.slice(0, MAX);
}

export default {
  title: "tab_compare",
  async render(root, st, ctx) {
    let list = getList(st);
    const save = () => store.set("compare", list);

    root.innerHTML = `
    <div class="page-head"><h1>${t("cmp_title")}</h1><p class="muted">${t("cmp_sub", { n: MAX })}</p></div>
    <div class="cmp-add card">
      <div class="search inline"><svg class="search-ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="cmpInput" type="search" placeholder="${esc(t("cmp_add_ph"))}" autocomplete="off" />
        <ul class="suggest" id="cmpSuggest" hidden></ul></div>
    </div>
    <div class="cmp-grid" id="cmpGrid"></div>
    <section class="card"><h2 class="card-title">${t("cmp_week")}</h2><div id="cmpChart"><div class="skeleton"></div></div><div class="legend" id="cmpLegend"></div></section>
    <section class="card"><h2 class="card-title">${t("cmp_results")}</h2><ul class="verdicts" id="cmpVerdict"></ul></section>`;

    const grid = root.querySelector("#cmpGrid");

    async function draw() {
      grid.innerHTML = list.map((_, i) => `<div class="card cmp-card skeleton" style="--i:${i}"></div>`).join("");
      const data = await Promise.all(list.map((c) => fetchWeather(c.lat, c.lon).catch(() => null)));
      if (!root.isConnected) return;
      grid.innerHTML = list.map((c, i) => {
        const w = data[i];
        if (!w) return `<div class="card cmp-card"><b>${esc(c.name)}</b><p class="muted">${t("no_data")}</p></div>`;
        const cur = w.current;
        return `<article class="card cmp-card tilt" style="--i:${i};--c:${COLORS[i]}">
          <div class="glare"></div>
          <button class="x" data-del="${i}" aria-label="${esc(t("remove"))} ${esc(c.name)}">×</button>
          <div class="cmp-name depth-1"><i></i><span data-loc-i="${i}">${esc(c.name)}</span><small>${esc(c.country || "")}</small></div>
          <div class="cmp-main depth-2"><span class="cmp-ico depth-3">${icon(cur.weather_code, cur.is_day, true)}</span><span class="cmp-t">${fmtT(cur.temperature_2m)}</span></div>
          <div class="muted">${esc(wmo(cur.weather_code)[0])}</div>
          <dl class="cmp-facts">
            <div><dt>${t("feels_short")}</dt><dd>${fmtT(cur.apparent_temperature)}</dd></div>
            <div><dt>${t("humidity")}</dt><dd>${cur.relative_humidity_2m}%</dd></div>
            <div><dt>${t("wind")}</dt><dd>${round(cur.wind_speed_10m)} ${t("ms")}</dd></div>
            <div><dt>${t("precip_today")}</dt><dd>${w.daily.precipitation_probability_max[0] ?? 0}%</dd></div>
          </dl>
          <button class="pop-btn" data-open="${i}">${t("open_forecast")}</button>
        </article>`;
      }).join("") + (list.length < MAX ? `<button class="card cmp-card cmp-empty" id="cmpPlus"><span>＋</span>${t("add_city")}</button>` : "");

      localizeNames(grid, list);
      const ok = data.map((w, i) => [w, i]).filter(([w]) => w);
      const labels = ok.length ? ok[0][0].daily.time.slice(0, 7).map((tm, i) => dayName(tm, i, true)) : [];
      root.querySelector("#cmpChart").innerHTML = ok.length ? lineChart({
        series: ok.map(([w, i]) => ({ name: list[i].name, color: COLORS[i], values: w.daily.temperature_2m_max.slice(0, 7).map(conv) })),
        labels, height: 240,
      }) : "";
      root.querySelector("#cmpLegend").innerHTML = ok.map(([, i]) => `<span><i style="background:${COLORS[i]}"></i>${esc(list[i].name)}</span>`).join("");

      const v = [];
      if (ok.length >= 2) {
        const by = (f) => ok.reduce((a, b) => (f(b[0]) > f(a[0]) ? b : a));
        const warm = by((w) => w.current.temperature_2m), cold = by((w) => -w.current.temperature_2m);
        const dry = by((w) => -(w.daily.precipitation_probability_max[0] ?? 0));
        const calm = by((w) => -w.current.wind_speed_10m);
        const weekWarm = by((w) => w.daily.temperature_2m_max.slice(0, 7).reduce((a, b) => a + b, 0));
        const n = (x) => esc(list[x[1]].name);
        v.push(t("v_warm", { c: n(warm), t: fmtT(warm[0].current.temperature_2m) }));
        v.push(t("v_cold", { c: n(cold), t: fmtT(cold[0].current.temperature_2m) }));
        v.push(t("v_dry", { c: n(dry) }));
        v.push(t("v_calm", { c: n(calm), v: round(calm[0].current.wind_speed_10m) }));
        v.push(t("v_week", { c: n(weekWarm) }));
      } else v.push(esc(t("v_need2")));
      root.querySelector("#cmpVerdict").innerHTML = v.map((x, i) => `<li style="--i:${i}">${x}</li>`).join("");
    }

    grid.addEventListener("click", (e) => {
      const del = e.target.closest("[data-del]"), open = e.target.closest("[data-open]");
      if (del) { list.splice(+del.dataset.del, 1); save(); draw(); }
      else if (open) { const c = list[+open.dataset.open]; ctx.loadCity({ ...c, admin: "" }); location.hash = "#/"; }
      else if (e.target.closest("#cmpPlus")) root.querySelector("#cmpInput").focus();
    });

    const input = root.querySelector("#cmpInput"), sug = root.querySelector("#cmpSuggest");
    let results = [], deb, tok = 0;
    input.addEventListener("input", () => {
      clearTimeout(deb);
      const q = input.value.trim();
      if (q.length < 2) { sug.hidden = true; return; }
      deb = setTimeout(async () => {
        const k = ++tok;
        results = await geocode(q).catch(() => []);
        if (k !== tok) return;
        sug.innerHTML = results.length ? results.map((r, i) => `<li data-i="${i}"><span>${esc(r.name)}</span><span class="sub">${esc([r.admin, r.country].filter(Boolean).join(", "))}</span></li>`).join("") : `<li class="muted">${t("no_results")}</li>`;
        sug.hidden = false;
      }, 250);
    });
    const add = (r) => {
      if (!r) return;
      if (list.some((c) => sameCity(c, r))) { toast(t("already", { name: r.name })); return; }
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
