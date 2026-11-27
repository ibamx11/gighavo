import { esc, fmtT, wmo, icon, fetchWeather, reverseGeocode, toast } from "../core.js";

let leafletReady;
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (leafletReady) return leafletReady;
  leafletReady = new Promise((res, rej) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(css);
    const s = document.createElement("script");
    s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    s.onload = res; s.onerror = rej;
    document.head.appendChild(s);
  });
  return leafletReady;
}

let map, cityMarker, frames = [], layers = [], pos = 0, timer = null, ui = {};

function fmtFrame(ts) {
  return new Date(ts * 1000).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}
function show(i) {
  if (!frames.length) return;
  pos = (i + frames.length) % frames.length;
  layers.forEach((l, k) => l.setOpacity(k === pos ? 0.75 : 0));
  ui.time.textContent = fmtFrame(frames[pos].time) + (frames[pos].nowcast ? " · прогноз" : "");
  ui.range.value = pos;
}
function play(on) {
  clearInterval(timer); timer = null;
  ui.play.classList.toggle("playing", on);
  ui.play.setAttribute("aria-label", on ? "Пауза" : "Воспроизвести");
  if (on) timer = setInterval(() => show(pos + 1), 700);
}

async function loadRadar() {
  try {
    const r = await fetch("https://api.rainviewer.com/public/weather-maps.json");
    const j = await r.json();
    frames = [...(j.radar?.past || []), ...(j.radar?.nowcast || []).map((f) => ({ ...f, nowcast: true }))];
    layers.forEach((l) => map.removeLayer(l));
    layers = frames.map((f) => L.tileLayer(`${j.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
      opacity: 0, maxNativeZoom: 7, maxZoom: 12, zIndex: 5, attribution: '<a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>',
    }).addTo(map));
    ui.range.max = frames.length - 1;
    const lastPast = (j.radar?.past || []).length - 1;
    show(lastPast);
    play(true);
  } catch {
    ui.time.textContent = "Радар недоступен";
  }
}

export default {
  title: "Карта",
  async render(root, st, ctx) {
    root.innerHTML = `
    <div class="page-head"><h1>Карта осадков</h1><p class="muted">Живой радар дождя и снега за последние 2 часа. Нажмите на любую точку, чтобы узнать погоду.</p></div>
    <section class="card map-card">
      <div id="map" class="map"><div class="map-loading">Загрузка карты…</div></div>
      <div class="radar-bar">
        <button class="icon-btn small" id="rPlay" aria-label="Пауза"><svg viewBox="0 0 24 24"><path class="pl" d="M8 5v14l11-7z"/><path class="pa" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
        <input type="range" id="rRange" min="0" max="0" value="0" aria-label="Время радара" />
        <span class="r-time" id="rTime">—</span>
      </div>
      <div class="legend radar-legend"><span>Слабые</span><i class="grad"></i><span>Сильные</span></div>
    </section>`;
    ui = { play: root.querySelector("#rPlay"), range: root.querySelector("#rRange"), time: root.querySelector("#rTime") };
    ui.play.addEventListener("click", () => play(!timer));
    ui.range.addEventListener("input", () => { play(false); show(+ui.range.value); });

    try { await loadLeaflet(); } catch { root.querySelector(".map-loading").textContent = "Не удалось загрузить карту"; return; }
    if (!root.isConnected) return;
    const el = root.querySelector("#map");
    el.innerHTML = "";
    map = L.map(el, { zoomControl: true, attributionControl: true, worldCopyJump: true }).setView([st.city.lat, st.city.lon], 6);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 12, className: "base-tiles",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    this.update(st);
    loadRadar();

    map.on("click", async (e) => {
      const { lat, lng } = e.latlng;
      const pop = L.popup({ className: "wx-pop" }).setLatLng(e.latlng).setContent(`<div class="pop">Загрузка…</div>`).openOn(map);
      try {
        const lon = ((lng + 540) % 360) - 180;
        const [w, place] = await Promise.all([fetchWeather(lat.toFixed(3), lon.toFixed(3)), reverseGeocode(lat, lon)]);
        const c = w.current;
        pop.setContent(`<div class="pop"><div class="pop-ico">${icon(c.weather_code, c.is_day, true)}</div>
          <div><b>${esc(place.name)}</b><div class="pop-t">${fmtT(c.temperature_2m)}</div><div>${esc(wmo(c.weather_code)[0])}</div>
          <button class="pop-btn" id="popGo">Подробный прогноз →</button></div></div>`);
        setTimeout(() => document.getElementById("popGo")?.addEventListener("click", () => {
          ctx.loadCity({ ...place, lat: +lat.toFixed(4), lon: +lon.toFixed(4) }, { log: true });
          location.hash = "#/";
        }));
      } catch { pop.setContent(`<div class="pop">Не удалось загрузить</div>`); toast("Ошибка загрузки погоды"); }
    });
  },
  update(st) {
    if (!map || !window.L) return;
    const c = st.weather.current;
    const html = `<div class="city-pin"><span>${fmtT(c.temperature_2m)}</span></div>`;
    if (cityMarker) map.removeLayer(cityMarker);
    cityMarker = L.marker([st.city.lat, st.city.lon], { icon: L.divIcon({ className: "", html, iconSize: [56, 34], iconAnchor: [28, 34] }) }).addTo(map);
    cityMarker.bindTooltip(esc(st.city.name), { direction: "top", offset: [0, -34] });
    map.flyTo([st.city.lat, st.city.lon], Math.max(map.getZoom(), 6), { duration: 1.2 });
  },
  destroy() {
    play(false);
    if (map) { map.remove(); map = null; }
    cityMarker = null; layers = []; frames = [];
  },
};
