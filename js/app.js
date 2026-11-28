import {
  $, t, defaultCity, store, deviceId, rpc, esc, fmtT, icon, toast, sameCity, setTheme, getUnit, setUnit,
  fetchWeather, fetchAir, geocode, reverseGeocode, localizeCity, localizeNames, state, emit, onChange, reduceMotion,
} from "./core.js";
import { lang, setLang, applyStatic, LANGS } from "./i18n.js";
import { initTilt, initParallax } from "./fx.js";
import { speak, shareCard, widgetCode } from "./extras.js";
import now from "./pages/now.js";
import forecast from "./pages/forecast.js";
import mapPage from "./pages/map.js";
import globe from "./pages/globe.js";
import compare from "./pages/compare.js";
import air from "./pages/air.js";
import history from "./pages/history.js";
import { initAssistant, relabel } from "./assistant.js";

const ROUTES = { "/": now, "/forecast": forecast, "/map": mapPage, "/globe": globe, "/compare": compare, "/air": air, "/history": history };
const LIVE_UPDATE = new Set([mapPage, globe]); // pages that update in place on city change
const DEV = deviceId();
const view = $("view");
let currentPage = null;
let popularRows = [];

// ---------- favorites & popular (Supabase) ----------
async function loadFavorites() {
  try { state.favorites = (await rpc("get_favorites", { p_device: DEV })) || []; store.set("favCache", state.favorites); }
  catch { state.favorites = store.get("favCache", []); }
}
async function toggleFavorite() {
  const city = state.city;
  if (!city) return;
  const existing = state.favorites.find((f) => sameCity(f, city));
  try {
    if (existing) { await rpc("remove_favorite", { p_device: DEV, p_id: existing.id }); toast(t("fav_removed", { name: city.name })); }
    else { await rpc("add_favorite", { p_device: DEV, p_name: city.name, p_country: city.country || null, p_lat: city.lat, p_lon: city.lon }); toast(t("fav_added", { name: city.name })); }
    await loadFavorites();
    const btn = $("favBtn");
    if (btn) {
      const on = !existing;
      btn.setAttribute("aria-pressed", on);
      btn.querySelector("span").textContent = t(on ? "fav_in" : "fav_add");
      btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop");
    }
    const ul = document.getElementById("favorites");
    if (ul) renderFavorites(ul);
  } catch { toast(t("fav_err")); }
}
function renderFavorites(ul) {
  const favs = state.favorites;
  if (!favs.length) { ul.innerHTML = `<li class="muted small">${t("fav_empty")}</li>`; return; }
  ul.innerHTML = favs.map((f, i) => `<li class="chip" style="--i:${i}"><button class="go" data-i="${i}" data-loc-i="${i}">${esc(f.name)}</button>
    <span class="tmp" data-tmp="${i}"></span><button class="x" data-del="${i}" aria-label="${esc(t("remove"))} ${esc(f.name)}">×</button></li>`).join("");
  localizeNames(ul, favs);
  favs.forEach(async (f, i) => {
    try { const w = await fetchWeather(f.lat, f.lon); const el = ul.querySelector(`[data-tmp="${i}"]`); if (el) el.textContent = fmtT(w.current.temperature_2m); } catch {}
  });
  ul.onclick = async (e) => {
    const del = e.target.closest("[data-del]"), go = e.target.closest("[data-i]");
    if (del) {
      const f = favs[+del.dataset.del];
      try { await rpc("remove_favorite", { p_device: DEV, p_id: f.id }); await loadFavorites(); renderFavorites(ul); toast(t("fav_removed", { name: f.name })); if (sameCity(f, state.city)) render(); }
      catch { toast(t("del_err")); }
    } else if (go) {
      const f = favs[+go.dataset.i];
      loadCity({ name: f.name, country: f.country, admin: "", lat: f.lat, lon: f.lon });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
}
async function loadPopular() {
  try {
    const rows = (await rpc("top_cities", { p_limit: 12 })) || [];
    // merge spellings of the same place (e.g. two names for one city)
    popularRows = [];
    for (const r of rows) {
      const twin = popularRows.find((p) => Math.abs(p.lat - r.lat) < 0.3 && Math.abs(p.lon - r.lon) < 0.3);
      if (twin) twin.cnt += r.cnt; else popularRows.push({ ...r });
    }
    popularRows = popularRows.sort((a, b) => b.cnt - a.cnt).slice(0, 8);
  } catch { popularRows = null; }
  const ul = document.getElementById("popular");
  if (ul) renderPopular(ul);
}
function renderPopular(ul) {
  if (popularRows === null) { ul.innerHTML = `<li class="muted small">${t("unavailable")}</li>`; return; }
  if (!popularRows.length) { ul.innerHTML = `<li class="muted small">${t("popular_empty")}</li>`; return; }
  ul.innerHTML = popularRows.map((r, i) => `<li class="chip plain" style="--i:${i}"><button class="go" data-pop="${i}" data-loc-i="${i}">${esc(r.name)}</button></li>`).join("");
  localizeNames(ul, popularRows);
  ul.onclick = (e) => {
    const b = e.target.closest("[data-pop]");
    if (!b) return;
    const r = popularRows[+b.dataset.pop];
    loadCity({ name: r.name, country: r.country, admin: "", lat: r.lat, lon: r.lon }, { log: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
}

// ---------- share / deep links ----------
function cityLink(city = state.city, r = route()) {
  const q = new URLSearchParams({ lat: (+city.lat).toFixed(4), lon: (+city.lon).toFixed(4), n: city.name });
  if (city.country) q.set("c", city.country);
  return `${location.origin}${location.pathname}#${r}?${q}`;
}
async function share() {
  const url = cityLink();
  const text = `${state.city.name}: ${fmtT(state.weather.current.temperature_2m)} — GigHavo`;
  try {
    if (navigator.share) { await navigator.share({ title: "GigHavo", text, url }); return; }
  } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(url); toast(t("link_copied")); } catch { prompt(t("share"), url); }
}
function cityFromHash() {
  const q = location.hash.split("?")[1];
  if (!q) return null;
  const p = new URLSearchParams(q);
  const lat = parseFloat(p.get("lat")), lon = parseFloat(p.get("lon"));
  if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { name: (p.get("n") || t("map_point")).slice(0, 80), country: (p.get("c") || "").slice(0, 80), admin: "", lat, lon };
}

const ctx = { toggleFavorite, renderFavorites, renderPopular, share, speak, shareCard: () => shareCard().catch(() => toast(t("load_fail"))), loadCity: (...a) => loadCity(...a), prevTemp: null };

// ---------- router ----------
function route() { const p = location.hash.replace(/^#/, "").split("?")[0] || "/"; return ROUTES[p] ? p : "/"; }

function updateNav() {
  const r = route();
  document.querySelectorAll(".tabs a").forEach((a) => {
    const on = a.getAttribute("href") === "#" + r;
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  moveIndicator();
}
function moveIndicator() {
  const act = document.querySelector(".tabs.top-tabs a.active"), ind = document.querySelector(".tabs.top-tabs .indicator");
  if (!act || !ind) return;
  ind.style.width = act.offsetWidth + "px";
  ind.style.transform = `translateX(${act.offsetLeft - 4}px)`;
}

function render({ transition = false, force = false } = {}) {
  if (!state.weather) return;
  const page = ROUTES[route()];
  const doRender = () => {
    if (currentPage && currentPage !== page) currentPage.destroy?.();
    const same = currentPage === page;
    if (same && !force && LIVE_UPDATE.has(page)) { page.update(state); return; }
    if (same && force) page.destroy?.();
    currentPage = page;
    view.innerHTML = "";
    view.classList.remove("enter"); void view.offsetWidth; view.classList.add("enter");
    page.render(view, state, ctx);
    document.title = `${fmtT(state.weather.current.temperature_2m)} ${state.city.name} · ${t(page.title)} — GigHavo`;
  };
  if (transition && document.startViewTransition && !reduceMotion && !document.hidden) {
    const vt = document.startViewTransition(doRender);
    [vt.ready, vt.finished, vt.updateCallbackDone].forEach((p) => p?.catch(() => {}));
  } else doRender();
}

window.addEventListener("hashchange", () => {
  const c = cityFromHash();
  if (c && !sameCity(c, state.city)) loadCity(c);
  updateNav(); render({ transition: true }); window.scrollTo({ top: 0 });
});
window.addEventListener("resize", moveIndicator);

// ---------- load city ----------
let loadToken = 0;
async function loadCity(city, { log = false } = {}) {
  const token = ++loadToken;
  document.body.classList.add("is-loading");
  try {
    const [w, a, lc] = await Promise.all([fetchWeather(city.lat, city.lon), fetchAir(city.lat, city.lon), localizeCity(city)]);
    if (token !== loadToken) return;
    city = lc || city;
    state.city = city; state.weather = w; state.air = a;
    store.set("lastCity", city);
    setTheme(w.current.weather_code, w.current.is_day);
    $("brandIcon").innerHTML = icon(w.current.weather_code, w.current.is_day, true);
    stampUpdated();
    emit();
    if (log) rpc("log_search", { p_name: city.name, p_country: city.country || null, p_lat: city.lat, p_lon: city.lon }).then(loadPopular).catch(() => {});
  } catch (e) {
    console.error(e);
    toast(t("err_weather"));
  } finally {
    if (token === loadToken) document.body.classList.remove("is-loading");
  }
}
function stampUpdated() { $("updated").textContent = new Date().toLocaleTimeString(document.documentElement.lang === "en" ? "en-GB" : document.documentElement.lang, { hour: "2-digit", minute: "2-digit" }); }
onChange(() => render());

// ---------- header search ----------
const input = $("searchInput"), sug = $("suggest");
let results = [], sel = -1, debounce, searchToken = 0;
function closeSuggest() { sug.hidden = true; sel = -1; }
function renderSuggest() {
  sug.innerHTML = results.length
    ? results.map((r, i) => `<li role="option" data-i="${i}" aria-selected="${i === sel}"><span>${esc(r.name)}</span><span class="sub">${esc([r.admin, r.country].filter(Boolean).join(", "))}</span></li>`).join("")
    : `<li class="muted">${t("no_results")}</li>`;
  sug.hidden = false;
}
function pick(i) {
  const r = results[i];
  if (!r) return;
  input.value = ""; input.blur(); closeSuggest();
  loadCity(r, { log: true });
}
input.addEventListener("input", () => {
  clearTimeout(debounce);
  const q = input.value.trim();
  if (q.length < 2) { closeSuggest(); return; }
  debounce = setTimeout(async () => {
    const k = ++searchToken;
    const r = await geocode(q).catch(() => []);
    if (k !== searchToken) return;
    results = r; sel = r.length ? 0 : -1; renderSuggest();
  }, 250);
});
input.addEventListener("keydown", (e) => {
  if (sug.hidden) return;
  if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, results.length - 1); renderSuggest(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(sel - 1, 0); renderSuggest(); }
  else if (e.key === "Enter") { e.preventDefault(); pick(sel < 0 ? 0 : sel); }
  else if (e.key === "Escape") closeSuggest();
});
sug.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); pick(+li.dataset.i); } });
input.addEventListener("blur", () => setTimeout(closeSuggest, 120));
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
});

// ---------- geolocation ----------
function locate(silent = false) {
  if (!navigator.geolocation) { if (!silent) toast(t("geo_unsupported")); return; }
  const btn = $("locateBtn");
  btn.classList.add("busy");
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const { latitude: lat, longitude: lon } = pos.coords;
    const place = await reverseGeocode(lat, lon);
    btn.classList.remove("busy");
    loadCity({ ...place, lat: +lat.toFixed(4), lon: +lon.toFixed(4) }, { log: true });
  }, () => { btn.classList.remove("busy"); if (!silent) toast(t("geo_denied")); }, { timeout: 10000, maximumAge: 600000 });
}
$("locateBtn").addEventListener("click", () => locate(false));

// ---------- settings (language, units, install) ----------
const panel = $("settingsPanel"), gear = $("settingsBtn");
let installEvt = null;
function renderSettings() {
  $("langSeg").innerHTML = LANGS.map((l) => `<button data-lang="${l.code}" aria-pressed="${l.code === lang}" title="${l.label}">${l.short}</button>`).join("");
  $("unitSeg").innerHTML = ["C", "F"].map((u) => `<button data-unit="${u}" aria-pressed="${u === getUnit()}">°${u}</button>`).join("");
  $("installBtn").hidden = !installEvt;
}
gear.addEventListener("click", (e) => { e.stopPropagation(); panel.hidden = !panel.hidden; gear.setAttribute("aria-expanded", !panel.hidden); if (!panel.hidden) renderSettings(); });
document.addEventListener("click", (e) => { if (!panel.hidden && !panel.contains(e.target)) { panel.hidden = true; gear.setAttribute("aria-expanded", "false"); } });
panel.addEventListener("click", (e) => {
  const l = e.target.closest("[data-lang]"), u = e.target.closest("[data-unit]");
  if (l && l.dataset.lang !== lang) {
    setLang(l.dataset.lang);
    renderSettings(); moveIndicator(); stampUpdated(); relabel();
    localizeCity(state.city).then((c) => { if (c) { state.city = c; store.set("lastCity", c); } render({ transition: true, force: true }); });
  } else if (u && u.dataset.unit !== getUnit()) {
    setUnit(u.dataset.unit); ctx.prevTemp = null;
    renderSettings(); render({ force: true });
  }
});
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; if (!panel.hidden) renderSettings(); });
$("widgetBtn").addEventListener("click", async () => {
  if (!state.city) return;
  const code = widgetCode(getUnit());
  try { await navigator.clipboard.writeText(code); toast(t("widget_copied")); } catch { prompt(t("widget"), code); }
});
$("installBtn").addEventListener("click", async () => {
  if (!installEvt) return;
  installEvt.prompt();
  await installEvt.userChoice.catch(() => {});
  installEvt = null; renderSettings();
});
if ("serviceWorker" in navigator && location.protocol === "https:") {
  addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

// header shadow on scroll
addEventListener("scroll", () => document.body.classList.toggle("scrolled", scrollY > 8), { passive: true });
// auto refresh every 10 minutes
setInterval(() => { if (state.city && !document.hidden) loadCity(state.city); }, 10 * 60 * 1000);

// ---------- init ----------
// never keep the splash longer than 3.5 s, even on a slow network
setTimeout(() => document.body.classList.add("ready"), 3500);

(async function init() {
  applyStatic();
  updateNav();
  initTilt();
  initParallax();
  initAssistant();
  await loadFavorites().catch(() => {});
  loadPopular();
  const fromLink = cityFromHash();
  const last = store.get("lastCity", null);
  await loadCity(fromLink || last || defaultCity());
  document.body.classList.add("ready");
  if (!fromLink && !last) locate(true);
})();
