// GigHavo AI chat widget (floating button + panel). Talks to /api/ask.
import { t, esc, state, getUnit } from "./core.js";
import { lang } from "./i18n.js";

const KEY = "aiChat";
let msgs = [];
try { msgs = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch { msgs = []; }
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-20))); } catch {} };

let root, list, input, sendBtn, busy = false;

// tiny safe markdown: escape first, then **bold**, "- " bullets, line breaks
function md(s) {
  const lines = esc(s).split(/\n/);
  let html = "", inList = false;
  for (const raw of lines) {
    const line = raw.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    const m = line.match(/^\s*[-•*]\s+(.*)/);
    if (m) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${m[1]}</li>`; continue; }
    if (inList) { html += "</ul>"; inList = false; }
    html += line.trim() ? `<p>${line}</p>` : "";
  }
  return html + (inList ? "</ul>" : "");
}

function render() {
  if (!list) return;
  if (!msgs.length) {
    list.innerHTML = `<div class="ai-hello"><div class="ai-orb big"><i></i><i></i><i></i></div><p>${esc(t("ai_hello"))}</p>
      <div class="ai-sugs">${["ai_s1", "ai_s2", "ai_s3", "ai_s4"].map((k, i) => `<button class="ai-sug" style="--i:${i}">${esc(t(k))}</button>`).join("")}</div></div>`;
  } else {
    list.innerHTML = msgs.map((m) => `<div class="ai-msg ${m.role}${m.error ? " err" : ""}">${m.role === "assistant" ? md(m.content) : `<p>${esc(m.content)}</p>`}</div>`).join("") +
      (busy ? `<div class="ai-msg assistant typing"><span class="dots"><i></i><i></i><i></i></span> ${esc(t("ai_thinking"))}</div>` : "");
  }
  list.scrollTop = list.scrollHeight;
}

async function ask(text) {
  text = text.trim();
  if (!text || busy) return;
  msgs.push({ role: "user", content: text.slice(0, 1200) });
  busy = true; input.value = ""; autosize(); sendBtn.disabled = true; render(); save();
  try {
    const c = state.city || {};
    const r = await fetch("/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: msgs.filter((m) => !m.error).map(({ role, content }) => ({ role, content })),
        ctx: { lang, unit: getUnit(), today: new Date().toLocaleDateString("sv"), city: { name: c.name, country: c.country, lat: c.lat, lon: c.lon } },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.reply) msgs.push({ role: "assistant", content: j.reply });
    else {
      const key = r.status === 429 ? "ai_limit" : j.error === "not_configured" ? "ai_off" : j.error === "refusal" ? "ai_refusal" : "ai_err";
      msgs.push({ role: "assistant", content: t(key), error: true });
    }
  } catch {
    msgs.push({ role: "assistant", content: t("ai_err"), error: true });
  } finally {
    busy = false; sendBtn.disabled = false; render(); save();
  }
}

function autosize() { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; input.classList.toggle("scroll", input.scrollHeight > 120); }

function open(on) {
  root.classList.toggle("open", on);
  root.querySelector(".ai-fab").setAttribute("aria-expanded", on);
  if (on) { render(); setTimeout(() => input.focus(), 250); }
}

export function initAssistant() {
  root = document.createElement("div");
  root.className = "ai";
  root.innerHTML = `
    <button class="ai-fab" aria-expanded="false" aria-controls="aiPanel">
      <span class="ai-orb"><i></i><i></i><i></i></span><span class="ai-fab-txt">AI</span>
    </button>
    <section class="ai-panel" id="aiPanel" role="dialog" aria-label="GigHavo AI">
      <header class="ai-head">
        <span class="ai-orb sm"><i></i><i></i><i></i></span>
        <div><b>${esc(t("ai_title"))}</b><small data-ai="sub"></small></div>
        <button class="ai-ic" data-ai="clear"><svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/></svg></button>
        <button class="ai-ic" data-ai="close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </header>
      <div class="ai-list" aria-live="polite"></div>
      <form class="ai-form">
        <textarea rows="1" maxlength="1200"></textarea>
        <button class="ai-send" type="submit"><svg viewBox="0 0 24 24"><path d="M4 12 20 4l-6 16-3-7-7-1z"/></svg></button>
      </form>
      <p class="ai-note" data-ai="note"></p>
    </section>`;
  document.body.appendChild(root);
  list = root.querySelector(".ai-list");
  input = root.querySelector("textarea");
  sendBtn = root.querySelector(".ai-send");
  relabel();

  root.querySelector(".ai-fab").addEventListener("click", () => open(!root.classList.contains("open")));
  root.querySelector('[data-ai="close"]').addEventListener("click", () => open(false));
  root.querySelector('[data-ai="clear"]').addEventListener("click", () => { msgs = []; save(); render(); input.focus(); });
  root.querySelector(".ai-form").addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); });
  input.addEventListener("input", autosize);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input.value); } });
  list.addEventListener("click", (e) => { const s = e.target.closest(".ai-sug"); if (s) ask(s.textContent); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && root.classList.contains("open")) open(false); });
}

/** re-apply translated labels (called on language change) */
export function relabel() {
  if (!root) return;
  root.querySelector(".ai-fab").title = t("ai_open");
  root.querySelector(".ai-fab").setAttribute("aria-label", t("ai_open"));
  root.querySelector('[data-ai="sub"]').textContent = t("ai_sub");
  root.querySelector('[data-ai="note"]').textContent = t("ai_note");
  for (const [k, lbl] of [["clear", "ai_clear"], ["close", "ai_close"]]) {
    const b = root.querySelector(`[data-ai="${k}"]`); b.title = t(lbl); b.setAttribute("aria-label", t(lbl));
  }
  input.placeholder = t("ai_ph");
  sendBtn.setAttribute("aria-label", t("ai_send"));
  render();
}
