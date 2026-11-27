// 3D weather globe (globe.gl / three.js), lazy-loaded
import { t, esc, fmtT, conv, round, icon, wmo, fetchMany, tempColor } from "../core.js";
import { lang } from "../i18n.js";

const LIB = "https://cdn.jsdelivr.net/npm/globe.gl@2.46.2/dist/globe.gl.min.js";
const IMG = "https://cdn.jsdelivr.net/npm/three-globe@2.45.6/example/img/";

// [ru, en, uz, lat, lon]
const CITIES = [
  ["Ташкент", "Tashkent", "Toshkent", 41.31, 69.28], ["Самарканд", "Samarkand", "Samarqand", 39.65, 66.96], ["Бухара", "Bukhara", "Buxoro", 39.77, 64.42],
  ["Нукус", "Nukus", "Nukus", 42.46, 59.6], ["Фергана", "Fergana", "Farg‘ona", 40.39, 71.78],
  ["Москва", "Moscow", "Moskva", 55.76, 37.62], ["Лондон", "London", "London", 51.51, -0.13], ["Париж", "Paris", "Parij", 48.86, 2.35],
  ["Берлин", "Berlin", "Berlin", 52.52, 13.4], ["Стамбул", "Istanbul", "Istanbul", 41.01, 28.98], ["Дубай", "Dubai", "Dubay", 25.2, 55.27],
  ["Каир", "Cairo", "Qohira", 30.04, 31.24], ["Лагос", "Lagos", "Lagos", 6.52, 3.38], ["Найроби", "Nairobi", "Nayrobi", -1.29, 36.82],
  ["Кейптаун", "Cape Town", "Keyptaun", -33.92, 18.42], ["Нью-Дели", "New Delhi", "Dehli", 28.61, 77.21], ["Мумбаи", "Mumbai", "Mumbay", 19.08, 72.88],
  ["Пекин", "Beijing", "Pekin", 39.9, 116.4], ["Шанхай", "Shanghai", "Shanxay", 31.23, 121.47], ["Токио", "Tokyo", "Tokio", 35.68, 139.69],
  ["Сеул", "Seoul", "Seul", 37.57, 126.98], ["Бангкок", "Bangkok", "Bangkok", 13.76, 100.5], ["Сингапур", "Singapore", "Singapur", 1.35, 103.82],
  ["Джакарта", "Jakarta", "Jakarta", -6.21, 106.85], ["Сидней", "Sydney", "Sidney", -33.87, 151.21], ["Окленд", "Auckland", "Oklend", -36.85, 174.76],
  ["Лос-Анджелес", "Los Angeles", "Los-Anjeles", 34.05, -118.24], ["Нью-Йорк", "New York", "Nyu-York", 40.71, -74.01], ["Чикаго", "Chicago", "Chikago", 41.88, -87.63],
  ["Мехико", "Mexico City", "Mexiko", 19.43, -99.13], ["Сан-Паулу", "São Paulo", "San-Paulu", -23.55, -46.63], ["Буэнос-Айрес", "Buenos Aires", "Buenos-Ayres", -34.6, -58.38],
  ["Лима", "Lima", "Lima", -12.05, -77.04], ["Торонто", "Toronto", "Toronto", 43.65, -79.38], ["Рейкьявик", "Reykjavík", "Reykyavik", 64.15, -21.94],
  ["Анкоридж", "Anchorage", "Ankorij", 61.22, -149.9], ["Якутск", "Yakutsk", "Yakutsk", 62.03, 129.73], ["Алматы", "Almaty", "Olmaota", 43.24, 76.89],
  ["Астана", "Astana", "Astana", 51.17, 71.45], ["Бишкек", "Bishkek", "Bishkek", 42.87, 74.59], ["Душанбе", "Dushanbe", "Dushanbe", 38.56, 68.79],
  ["Эр-Рияд", "Riyadh", "Ar-Riyod", 24.71, 46.68], ["Тегеран", "Tehran", "Tehron", 35.69, 51.39], ["Гонолулу", "Honolulu", "Gonolulu", 21.31, -157.86],
  ["Мак-Мердо", "McMurdo", "Mak-Merdo", -77.85, 166.67],
];
const LI = { ru: 0, en: 1, uz: 2 };

let libPromise;
const loadLib = () => {
  if (window.Globe) return Promise.resolve();
  if (!libPromise) libPromise = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = LIB; s.onload = res; s.onerror = (e) => { libPromise = null; rej(e); };
    document.head.appendChild(s);
  });
  return libPromise;
};

let globe = null, ro = null;

export default {
  title: "tab_globe",
  async render(root, st, ctx) {
    root.innerHTML = `
    <div class="page-head"><h1>${t("globe_title")}</h1><p class="muted">${t("globe_sub")}</p></div>
    <section class="card globe-card">
      <div id="globe" class="globe"><div class="globe-loading"><div class="spinner3d"><i></i><i></i><i></i></div>${t("globe_loading")}</div></div>
      <div class="globe-hud">
        <div class="globe-stats" id="gStats"></div>
        <div class="globe-ctrl">
          <label class="switch"><input type="checkbox" id="gSpin" checked><span></span>${t("spin")}</label>
          <button class="pop-btn" id="gHome">📍 ${t("to_my_city")}</button>
        </div>
      </div>
      <div class="legend temp-legend"><span>${round(conv(-30))}°</span><i class="tgrad"></i><span>${round(conv(40))}°</span></div>
    </section>`;

    const el = root.querySelector("#globe");
    try {
      await loadLib();
      const wgl = document.createElement("canvas").getContext("webgl");
      if (!wgl) throw new Error("no webgl");
    } catch {
      el.innerHTML = `<div class="globe-loading">${t("globe_fail")}</div>`;
      return;
    }
    if (!root.isConnected || !root.querySelector("#globe")) return;

    const pts = CITIES.map((c) => ({ name: c[LI[lang]], lat: c[3], lon: c[4] }));
    let data = [];
    try {
      const res = await fetchMany(pts);
      data = pts.map((p, i) => ({ ...p, temp: res[i]?.current?.temperature_2m, code: res[i]?.current?.weather_code, day: res[i]?.current?.is_day })).filter((d) => d.temp != null);
    } catch { data = []; }
    if (!root.isConnected) return;

    el.innerHTML = "";
    const size = () => [el.clientWidth, el.clientHeight];
    globe = Globe({ animateIn: true })(el)
      .globeImageUrl(IMG + "earth-blue-marble.jpg")
      .bumpImageUrl(IMG + "earth-topology.png")
      .backgroundImageUrl(IMG + "night-sky.png")
      .atmosphereColor("#7cc8ff").atmosphereAltitude(0.22)
      .width(size()[0]).height(size()[1])
      .htmlElementsData(data)
      .htmlLat("lat").htmlLng("lon").htmlAltitude(0.015)
      .htmlElement((d) => {
        const b = document.createElement("button");
        b.className = "gpin";
        b.style.setProperty("--c", tempColor(d.temp));
        b.innerHTML = `<span class="gpin-ico">${icon(d.code, d.day)}</span><b>${fmtT(d.temp)}</b><small>${esc(d.name)}</small>`;
        b.title = `${d.name}: ${fmtT(d.temp)}, ${wmo(d.code)[0]}`;
        b.onclick = () => { ctx.loadCity({ name: d.name, country: "", admin: "", lat: d.lat, lon: d.lon }, { log: true }); location.hash = "#/"; };
        return b;
      })
      .ringsData([{ lat: st.city.lat, lng: st.city.lon }])
      .ringColor(() => (k) => `rgba(255,210,90,${1 - k})`)
      .ringMaxRadius(5).ringPropagationSpeed(2.5).ringRepeatPeriod(1100)
      .pointsData([{ lat: st.city.lat, lng: st.city.lon }])
      .pointColor(() => "#ffd25a").pointAltitude(0.06).pointRadius(0.45);

    const ctr = globe.controls();
    ctr.autoRotate = true; ctr.autoRotateSpeed = 0.55; ctr.enableDamping = true;
    globe.pointOfView({ lat: st.city.lat, lng: st.city.lon, altitude: 2.3 }, 0);
    setTimeout(() => globe && globe.pointOfView({ lat: st.city.lat - 8, lng: st.city.lon, altitude: 1.9 }, 2200), 300);

    root.querySelector("#gSpin").addEventListener("change", (e) => (ctr.autoRotate = e.target.checked));
    root.querySelector("#gHome").addEventListener("click", () => globe.pointOfView({ lat: st.city.lat, lng: st.city.lon, altitude: 1.6 }, 1600));
    el.addEventListener("pointerdown", () => { ctr.autoRotate = false; root.querySelector("#gSpin").checked = false; }, { once: true });

    ro = new ResizeObserver(() => { if (globe) { const [w, h] = size(); globe.width(w).height(h); } });
    ro.observe(el);

    if (data.length) {
      const hot = data.reduce((a, b) => (b.temp > a.temp ? b : a)), cold = data.reduce((a, b) => (b.temp < a.temp ? b : a));
      const avg = data.reduce((s, d) => s + d.temp, 0) / data.length;
      const stat = (lbl, d, v) => `<button class="gstat" data-lat="${d ? d.lat : ""}" data-lon="${d ? d.lon : ""}"><span>${lbl}</span><b>${v}</b>${d ? `<small>${esc(d.name)}</small>` : ""}</button>`;
      const gs = root.querySelector("#gStats");
      gs.innerHTML = stat("🔥 " + t("hottest"), hot, fmtT(hot.temp)) + stat("🧊 " + t("coldest"), cold, fmtT(cold.temp)) + stat("🌍 " + t("world_avg"), null, fmtT(avg));
      gs.addEventListener("click", (e) => {
        const b = e.target.closest(".gstat");
        if (b?.dataset.lat) { ctr.autoRotate = false; root.querySelector("#gSpin").checked = false; globe.pointOfView({ lat: +b.dataset.lat, lng: +b.dataset.lon, altitude: 1.4 }, 1500); }
      });
    }
  },
  update(st) {
    if (!globe) return;
    globe.ringsData([{ lat: st.city.lat, lng: st.city.lon }]).pointsData([{ lat: st.city.lat, lng: st.city.lon }]);
    globe.pointOfView({ lat: st.city.lat, lng: st.city.lon, altitude: 1.8 }, 1500);
  },
  destroy() {
    if (ro) { ro.disconnect(); ro = null; }
    if (globe) {
      try { globe.pauseAnimation(); globe._destructor?.(); } catch {}
      globe = null;
    }
  },
};
