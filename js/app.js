import {
  $, DEFAULT_CITY, store, deviceId, rpc, esc, fmtT, icon, toast, sameCity, setTheme,
  fetchWeather, fetchAir, geocode, reverseGeocode, state, emit, onChange, reduceMotion,
} from "./core.js";
import now from "./pages/now.js";
import forecast from "./pages/forecast.js";
import mapPage from "./pages/map.js";
import compare from "./pages/compare.js";
import air from "./pages/air.js";

const ROUTES = { "/": now, "/forecast": forecast, "/map": mapPage, "/compare": compare, "/air": air };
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
    if (existing) { await rpc("remove_favorite", { p_device: DEV, p_id: existing.id }); toast(`${city.name} удалён из избранного`); }
    else { await rpc("add_favorite", { p_device: DEV, p_name: city.name, p_country: city.country || null, p_lat: city.lat, p_lon: city.lon }); toast(`${city.name} добавлен в избранное ★`); }
    await loadFavorites();
    const btn = $("favBtn");
    if (btn) {
      const on = !existing;
      btn.setAttribute("aria-pressed", on);
      btn.querySelector("span").textContent = on ? "В избранном" : "В избранное";
      btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop");
    }
    const ul = document.getElementById("favorites");
    if (ul) renderFavorites(ul);
  } catch { toast("Не удалось сохранить. Проверьте соединение."); }
}
function renderFavorites(ul) {
  const favs = state.favorites;
  if (!favs.length) { ul.innerHTML = `<li class="muted small">Нажмите ★, чтобы сохранить город</li>`; return; }
  ul.innerHTML = favs.map((f, i) => `<li class="chip" style="--i:${i}"><button class="go" data-i="${i}">${esc(f.name)}</button>
    <span class="tmp" data-tmp="${i}"></span><button class="x" data-del="${i}" aria-label="Удалить ${esc(f.name)}">×</button></li>`).join("");
  favs.forEach(async (f, i) => {
    try { const w = await fetchWeather(f.lat, f.lon); const el = ul.querySelector(`[data-tmp="${i}"]`); if (el) el.textContent = fmtT(w.current.temperature_2m); } catch {}
  });
  ul.onclick = async (e) => {
    const del = e.target.closest("[data-del]"), go = e.target.closest("[data-i]");
    if (del) {
      const f = favs[+del.dataset.del];
      try { await rpc("remove_favorite", { p_device: DEV, p_id: f.id }); await loadFavorites(); renderFavorites(ul); toast(`${f.name} удалён`); if (sameCity(f, state.city)) render(); }
      catch { toast("Не удалось удалить"); }
    } else if (go) {
      const f = favs[+go.dataset.i];
      loadCity({ name: f.name, country: f.country, admin: "", lat: f.lat, lon: f.lon });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
}
async function loadPopular() {
  try { popularRows = (await rpc("top_cities", { p_limit: 8 })) || []; } catch { popularRows = null; }
  const ul = document.getElementById("popular");
  if (ul) renderPopular(ul);
}
function renderPopular(ul) {
  if (popularRows === null) { ul.innerHTML = `<li class="muted small">Недоступно</li>`; return; }
  if (!popularRows.length) { ul.innerHTML = `<li class="muted small">Пока пусто — найдите свой город!</li>`; return; }
  ul.innerHTML = popularRows.map((r, i) => `<li class="chip plain" style="--i:${i}"><button class="go" data-pop="${i}">${esc(r.name)}</button></li>`).join("");
  ul.onclick = (e) => {
    const b = e.target.closest("[data-pop]");
    if (!b) return;
    const r = popularRows[+b.dataset.pop];
    loadCity({ name: r.name, country: r.country, admin: "", lat: r.lat, lon: r.lon }, { log: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
}

const ctx = { toggleFavorite, renderFavorites, renderPopular, loadCity: (...a) => loadCity(...a), prevTemp: null };

// ---------- router ----------
function route() { const p = location.hash.replace(/^#/, "") || "/"; return ROUTES[p] ? p : "/"; }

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
  ind.style.transform = `translateX(${act.offsetLeft}px)`;
}

function render({ transition = false } = {}) {
  if (!state.weather) return;
  const page = ROUTES[route()];
  const doRender = () => {
    if (currentPage && currentPage !== page) currentPage.destroy?.();
    const same = currentPage === page;
    currentPage = page;
    if (same && page.update && page === mapPage) { page.update(state); return; }
    view.innerHTML = "";
    view.classList.remove("enter"); void view.offsetWidth; view.classList.add("enter");
    page.render(view, state, ctx);
    document.title = `${fmtT(state.weather.current.temperature_2m)} ${state.city.name} · ${page.title} — GigHavo`;
  };
  if (transition && document.startViewTransition && !reduceMotion) document.startViewTransition(doRender);
  else doRender();
}

window.addEventListener("hashchange", () => { updateNav(); render({ transition: true }); window.scrollTo({ top: 0 }); });
window.addEventListener("resize", moveIndicator);

// ---------- load city ----------
let loadToken = 0;
async function loadCity(city, { log = false } = {}) {
  const token = ++loadToken;
  document.body.classList.add("is-loading");
  try {
    const [w, a] = await Promise.all([fetchWeather(city.lat, city.lon), fetchAir(city.lat, city.lon)]);
    if (token !== loadToken) return;
    state.city = city; state.weather = w; state.air = a;
    store.set("lastCity", city);
    setTheme(w.current.weather_code, w.current.is_day);
    $("brandIcon").innerHTML = icon(w.current.weather_code, w.current.is_day, true);
    $("updated").textContent = new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    $("headCity").textContent = `${city.name} ${fmtT(w.current.temperature_2m)}`;
    emit();
    if (log) rpc("log_search", { p_name: city.name, p_country: city.country || null, p_lat: city.lat, p_lon: city.lon }).then(loadPopular).catch(() => {});
  } catch (e) {
    console.error(e);
    toast("Не удалось загрузить погоду. Попробуйте ещё раз.");
  } finally {
    if (token === loadToken) document.body.classList.remove("is-loading");
  }
}
onChange(() => render());

// ---------- header search ----------
const input = $("searchInput"), sug = $("suggest");
let results = [], sel = -1, debounce, searchToken = 0;
function closeSuggest() { sug.hidden = true; sel = -1; }
function renderSuggest() {
  sug.innerHTML = results.length
    ? results.map((r, i) => `<li role="option" data-i="${i}" aria-selected="${i === sel}"><span>${esc(r.name)}</span><span class="sub">${esc([r.admin, r.country].filter(Boolean).join(", "))}</span></li>`).join("")
    : `<li class="muted">Ничего не найдено</li>`;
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
    const t = ++searchToken;
    const r = await geocode(q).catch(() => []);
    if (t !== searchToken) return;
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
  if (!navigator.geolocation) { if (!silent) toast("Геолокация не поддерживается"); return; }
  const btn = $("locateBtn");
  btn.classList.add("busy");
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const { latitude: lat, longitude: lon } = pos.coords;
    const place = await reverseGeocode(lat, lon);
    btn.classList.remove("busy");
    loadCity({ ...place, lat: +lat.toFixed(4), lon: +lon.toFixed(4) }, { log: true });
  }, () => { btn.classList.remove("busy"); if (!silent) toast("Нет доступа к местоположению"); }, { timeout: 10000, maximumAge: 600000 });
}
$("locateBtn").addEventListener("click", () => locate(false));

// header shadow on scroll
addEventListener("scroll", () => document.body.classList.toggle("scrolled", scrollY > 8), { passive: true });

// auto refresh every 10 minutes
setInterval(() => { if (state.city && !document.hidden) loadCity(state.city); }, 10 * 60 * 1000);

// ---------- init ----------
(async function init() {
  updateNav();
  await loadFavorites().catch(() => {});
  loadPopular();
  const last = store.get("lastCity", null);
  await loadCity(last || DEFAULT_CITY);
  document.body.classList.add("ready");
  if (!last) locate(true);
})();
