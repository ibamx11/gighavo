// Voice forecast, shareable image card, embeddable widget code
import { t, fmtT, wmo, icon, dayName, toast, state } from "./core.js";
import { lang } from "./i18n.js";

const VOICE_LANG = { ru: "ru-RU", en: "en-US", uz: "uz-UZ" };
let speaking = false;

export function canSpeak() { return "speechSynthesis" in window; }

export function speak(btn) {
  if (!canSpeak()) { toast(t("voice_na")); return; }
  const synth = window.speechSynthesis;
  if (speaking) { synth.cancel(); speaking = false; btn?.classList.remove("on"); return; }
  const w = state.weather, c = w.current;
  const sum = document.querySelector(".summary")?.textContent || "";
  const minus = { ru: "минус ", en: "minus ", uz: "minus " }[lang];
  const say = (v) => fmtT(v).replace("-", minus);
  const text = t("voice_text", { city: state.city.name, t: say(c.temperature_2m), cond: wmo(c.weather_code)[0].toLowerCase(), f: say(c.apparent_temperature), sum: sum.replace(/-(\d)/g, minus + "$1") })
    .replace(/°/g, lang === "en" ? " degrees" : lang === "uz" ? " daraja" : " градусов")
    .replace(/[☂️💧]/gu, "");
  const u = new SpeechSynthesisUtterance(text);
  u.lang = VOICE_LANG[lang];
  const voices = synth.getVoices();
  const v = voices.find((x) => x.lang?.toLowerCase().startsWith(lang)) || (lang === "uz" ? voices.find((x) => /^tr/i.test(x.lang)) : null);
  if (v) u.voice = v;
  u.rate = 1; u.pitch = 1;
  u.onend = u.onerror = () => { speaking = false; btn?.classList.remove("on"); };
  synth.cancel();
  speaking = true; btn?.classList.add("on");
  synth.speak(u);
}

// ---------- image card (1080×1350, Instagram/Telegram friendly) ----------
const svgImage = (svg) => new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => res(img); img.onerror = rej;
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '));
});

export async function shareCard() {
  const w = state.weather, c = w.current, d = w.daily, city = state.city;
  const W = 1080, H = 1350;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  const css = getComputedStyle(document.body);
  const bg1 = css.getPropertyValue("--bg1").trim() || "#1f6fe0", bg2 = css.getPropertyValue("--bg2").trim() || "#4fb3f6", bg3 = css.getPropertyValue("--bg3").trim() || "#9fdcff";
  await document.fonts?.ready;

  const grd = g.createLinearGradient(0, 0, W * 0.6, H);
  grd.addColorStop(0, bg1); grd.addColorStop(1, bg2);
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W * 0.15, 0, 0, W * 0.15, 0, 900);
  glow.addColorStop(0, bg3 + "cc"); glow.addColorStop(1, "transparent");
  g.fillStyle = glow; g.fillRect(0, 0, W, H);

  const rr = (x, y, w2, h2, r) => { g.beginPath(); g.roundRect(x, y, w2, h2, r); };
  g.fillStyle = "rgba(255,255,255,0.14)"; rr(60, 60, W - 120, H - 120, 56); g.fill();
  g.strokeStyle = "rgba(255,255,255,0.28)"; g.lineWidth = 2; g.stroke();

  g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
  const font = (wt, px) => `${wt} ${px}px Manrope, system-ui, sans-serif`;
  // draw text shrinking the font until it fits maxW
  const fit = (txt, wt, px, x, y, maxW) => { let p = px; g.font = font(wt, p); while (p > 18 && g.measureText(txt).width > maxW) g.font = font(wt, --p); g.fillText(txt, x, y); };
  fit(city.name, 800, 76, 120, 200, W - 240);
  g.font = font(600, 34); g.fillStyle = "rgba(255,255,255,.78)";
  const dateStr = new Date(c.time.slice(0, 10) + "T12:00:00").toLocaleDateString(lang === "uz" ? "uz-Latn-UZ" : lang === "en" ? "en-GB" : "ru-RU", { weekday: "long", day: "numeric", month: "long" });
  fit([city.country, dateStr].filter(Boolean).join(" · "), 600, 34, 120, 252, W - 240);

  const ic = await svgImage(icon(c.weather_code, c.is_day));
  g.drawImage(ic, 90, 300, 380, 380);
  g.fillStyle = "#fff"; fit(fmtT(c.temperature_2m), 800, 230, 500, 580, W - 120 - 500);
  fit(wmo(c.weather_code)[0], 700, 50, 510, 650, W - 120 - 530);
  g.font = font(600, 34); g.fillStyle = "rgba(255,255,255,.8)";
  fit(t("feels", { t: fmtT(c.apparent_temperature) }) + `  ↑${fmtT(d.temperature_2m_max[0])} ↓${fmtT(d.temperature_2m_min[0])}`, 600, 34, 120, 760, W - 240);

  // 5-day strip
  const colW = (W - 240) / 5;
  g.fillStyle = "rgba(255,255,255,0.12)"; rr(110, 810, W - 220, 330, 36); g.fill();
  for (let i = 0; i < 5; i++) {
    const x = 120 + i * colW + colW / 2;
    g.textAlign = "center"; g.fillStyle = "rgba(255,255,255,.85)"; g.font = font(700, 32);
    g.fillText(dayName(d.time[i], i, true), x, 870);
    const di = await svgImage(icon(d.weather_code[i], 1));
    g.drawImage(di, x - 55, 890, 110, 110);
    g.fillStyle = "#fff"; g.font = font(800, 44); g.fillText(fmtT(d.temperature_2m_max[i]), x, 1060);
    g.fillStyle = "rgba(255,255,255,.7)"; g.font = font(600, 34); g.fillText(fmtT(d.temperature_2m_min[i]), x, 1105);
  }
  g.textAlign = "left";
  g.font = font(800, 54); g.fillStyle = "#fff"; g.fillText("Gig", 120, 1230);
  const gw = g.measureText("Gig").width; g.fillStyle = "#ffd25a"; g.fillText("Havo", 120 + gw, 1230);
  g.font = font(600, 30); g.fillStyle = "rgba(255,255,255,.75)"; g.textAlign = "right";
  g.fillText(t("card_link"), W - 120, 1228); g.textAlign = "left";

  const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
  const file = new File([blob], `gighavo-${(city.name || "weather").replace(/[^\p{L}\d]+/gu, "-")}.png`, { type: "image/png" });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: "GigHavo", text: `${city.name}: ${fmtT(c.temperature_2m)}` }); return; }
  } catch (e) { if (e.name === "AbortError") return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(t("card_saved"));
}

// ---------- embeddable widget ----------
export function widgetCode(unit) {
  const c = state.city;
  const q = new URLSearchParams({ lat: (+c.lat).toFixed(3), lon: (+c.lon).toFixed(3), n: c.name, lang, unit });
  return `<iframe src="https://gighavo.vercel.app/widget.html?${q}" width="340" height="230" style="border:0;border-radius:20px;overflow:hidden" loading="lazy" title="GigHavo — ${c.name}"></iframe>`;
}
