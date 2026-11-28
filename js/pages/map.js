import { t, esc, fmtT, wmo, icon, fetchWeather, reverseGeocode, toast } from "../core.js";
import { locale } from "../i18n.js";
import { store } from "../core.js";
import { createWindLayer, windLegend } from "../wind.js";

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
    s.onload = res; s.onerror = (e) => { leafletReady = null; rej(e); };
    document.head.appendChild(s);
  });
  return leafletReady;
}

let wind = null, mode = "radar";
let map, cityMarker, frames = [], layers = [], pos = 0, timer = null, ui = {};

const fmtFrame = (ts) => new Date(ts * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
function show(i) {
  if (!frames.length) return;
  pos = (i + frames.length) % frames.length;
  layers.forEach((l, k) => l.setOpacity(k === pos ? 0.75 : 0));
  ui.time.textContent = fmtFrame(frames[pos].time) + (frames[pos].nowcast ? " · " + t("nowcast") : "");
  ui.range.value = pos;
}
function play(on) {
  clearInterval(timer); timer = null;
  ui.play.classList.toggle("playing", on);
  ui.play.setAttribute("aria-label", t(on ? "pause" : "play"));
  if (on) timer = setInterval(() => show(pos + 1), 700);
}

async function loadRadar() {
  try {
    const r = await fetch("https://api.rainviewer.com/public/weather-maps.json");
    const j = await r.json();
    if (!map) return;
    frames = [...(j.radar?.past || []), ...(j.radar?.nowcast || []).map((f) => ({ ...f, nowcast: true }))];
    layers.forEach((l) => map.removeLayer(l));
    layers = frames.map((f) => L.tileLayer(`${j.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
      opacity: 0, maxNativeZoom: 7, maxZoom: 12, zIndex: 5, attribution: '<a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>',
    }).addTo(map));
    ui.range.max = frames.length - 1;
    show((j.radar?.past || []).length - 1);
    if (mode === "radar") play(true); else layers.forEach((l) => l.setOpacity(0));
  } catch {
    ui.time.textContent = t("radar_na");
  }
}

export default {
  title: "tab_map",
  async render(root, st, ctx) {
    root.innerHTML = `
    <div class="page-head"><h1 id="mapTitle">${t("map_title")}</h1>
      <div class="seg" role="tablist" id="mapSeg">
        <button role="tab" data-mode="radar">🌧️ ${t("mode_radar")}</button>
        <button role="tab" data-mode="wind">💨 ${t("mode_wind")}</button>
      </div>
      <p class="muted" id="mapSub">${t("map_sub")}</p></div>
    <section class="card map-card">
      <div id="map" class="map"><div class="map-loading">${t("map_loading")}</div><div class="wind-status" id="windStatus" hidden></div></div>
      <div id="radarUi"><div class="radar-bar">
        <button class="icon-btn small" id="rPlay" aria-label="${esc(t("pause"))}"><svg viewBox="0 0 24 24"><path class="pl" d="M8 5v14l11-7z"/><path class="pa" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
        <input type="range" id="rRange" min="0" max="0" value="0" aria-label="${esc(t("radar_time"))}" />
        <span class="r-time" id="rTime">—</span>
      </div>
      <div class="legend radar-legend"><span>${t("light")}</span><i class="grad"></i><span>${t("heavy")}</span></div></div>
      <div id="windUi" hidden><div class="legend wind-legend"><span>${t("calm")}</span>${windLegend().map(([c, v]) => `<i style="background:${c}" title="≤ ${v} ${t("ms")}"></i>`).join("")}<span>${t("strong")}</span><span class="muted small">${t("ms")}: 1 · 3 · 5 · 8 · 11 · 15 · 20+</span></div></div>
    </section>`;
    ui = { play: root.querySelector("#rPlay"), range: root.querySelector("#rRange"), time: root.querySelector("#rTime") };
    ui.play.addEventListener("click", () => play(!timer));
    ui.range.addEventListener("input", () => { play(false); show(+ui.range.value); });

    try { await loadLeaflet(); } catch { root.querySelector(".map-loading").textContent = t("map_fail"); return; }
    if (!root.isConnected || !root.querySelector("#map")) return;
    const el = root.querySelector("#map");
    el.querySelector(".map-loading")?.remove();
    map = L.map(el, { zoomControl: true, worldCopyJump: true }).setView([st.city.lat, st.city.lon], 6);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 12, className: "base-tiles",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    this.update(st);
    const status = root.querySelector("#windStatus");
    wind = createWindLayer(map, { onStatus: (s) => { status.hidden = s === "ready"; status.textContent = s === "error" ? t("load_fail") : t("wind_loading"); } });
    const setMode = (m) => {
      mode = m; store.set("mapMode", m);
      root.querySelectorAll("#mapSeg button").forEach((b) => b.setAttribute("aria-selected", b.dataset.mode === m));
      root.querySelector("#radarUi").hidden = m !== "radar";
      root.querySelector("#windUi").hidden = m !== "wind";
      root.querySelector("#mapTitle").textContent = t(m === "wind" ? "wind_title" : "map_title");
      root.querySelector("#mapSub").textContent = t(m === "wind" ? "wind_sub" : "map_sub");
      if (m === "wind") { play(false); layers.forEach((l) => l.setOpacity(0)); wind.start(); }
      else { wind.stop(); status.hidden = true; if (frames.length) { show(pos); play(true); } }
    };
    root.querySelectorAll("#mapSeg button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
    mode = store.get("mapMode", "radar");
    loadRadar().then(() => setMode(mode));

    map.on("click", async (e) => {
      const { lat, lng } = e.latlng;
      const pop = L.popup({ className: "wx-pop" }).setLatLng(e.latlng).setContent(`<div class="pop">${t("loading")}</div>`).openOn(map);
      try {
        const lon = ((lng + 540) % 360) - 180;
        const [w, place] = await Promise.all([fetchWeather(lat.toFixed(3), lon.toFixed(3)), reverseGeocode(lat, lon)]);
        const c = w.current;
        pop.setContent(`<div class="pop"><div class="pop-ico">${icon(c.weather_code, c.is_day, true)}</div>
          <div><b>${esc(place.name)}</b><div class="pop-t">${fmtT(c.temperature_2m)}</div><div>${esc(wmo(c.weather_code)[0])}</div>
          <button class="pop-btn" id="popGo">${t("open_fc")}</button></div></div>`);
        setTimeout(() => document.getElementById("popGo")?.addEventListener("click", () => {
          ctx.loadCity({ ...place, lat: +lat.toFixed(4), lon: +lon.toFixed(4) }, { log: true });
          location.hash = "#/";
        }));
      } catch { pop.setContent(`<div class="pop">${t("load_fail")}</div>`); toast(t("err_weather")); }
    });
  },
  update(st) {
    if (!map || !window.L) return;
    const c = st.weather.current;
    if (cityMarker) map.removeLayer(cityMarker);
    cityMarker = L.marker([st.city.lat, st.city.lon], { icon: L.divIcon({ className: "", html: `<div class="city-pin"><span>${fmtT(c.temperature_2m)}</span></div>`, iconSize: [56, 34], iconAnchor: [28, 34] }) }).addTo(map);
    cityMarker.bindTooltip(esc(st.city.name), { direction: "top", offset: [0, -34] });
    map.flyTo([st.city.lat, st.city.lon], Math.max(map.getZoom(), 6), { duration: 1.2 });
  },
  destroy() {
    if (ui.play) play(false);
    if (wind) { wind.destroy(); wind = null; }
    if (map) { map.remove(); map = null; }
    cityMarker = null; layers = []; frames = [];
  },
};
