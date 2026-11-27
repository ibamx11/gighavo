// 3D effects: card tilt with glare + in-card parallax, multi-layer sky parallax (mouse, gyro, scroll)
import { reduceMotion } from "./core.js";

const root = document.documentElement;

export function initTilt() {
  if (reduceMotion || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  let active = null, raf = 0;
  const reset = (el) => {
    el.classList.remove("tilting");
    ["--rx", "--ry", "--px", "--py"].forEach((p) => el.style.removeProperty(p));
  };
  document.addEventListener("pointermove", (e) => {
    const el = e.target.closest?.(".tilt");
    if (active && active !== el) reset(active);
    active = el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const max = el.classList.contains("tilt-strong") ? 6 : 11;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      el.classList.add("tilting");
      el.style.setProperty("--rx", ((0.5 - y) * max).toFixed(2) + "deg");
      el.style.setProperty("--ry", ((x - 0.5) * max).toFixed(2) + "deg");
      el.style.setProperty("--px", ((x - 0.5) * 2).toFixed(3));
      el.style.setProperty("--py", ((y - 0.5) * 2).toFixed(3));
      el.style.setProperty("--gx", (x * 100).toFixed(1) + "%");
      el.style.setProperty("--gy", (y * 100).toFixed(1) + "%");
    });
  }, { passive: true });
  document.addEventListener("pointerleave", () => active && reset(active));
}

export function initParallax() {
  if (reduceMotion) return;
  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
  const loop = () => {
    cx += (tx - cx) * 0.06; cy += (ty - cy) * 0.06;
    root.style.setProperty("--mx", cx.toFixed(3));
    root.style.setProperty("--my", cy.toFixed(3));
    raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.002 ? requestAnimationFrame(loop) : 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    tx = (e.clientX / innerWidth - 0.5) * 2; ty = (e.clientY / innerHeight - 0.5) * 2; kick();
  }, { passive: true });
  addEventListener("deviceorientation", (e) => {
    if (e.gamma == null) return;
    tx = Math.max(-1, Math.min(1, e.gamma / 30)); ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30)); kick();
  }, { passive: true });
  addEventListener("scroll", () => root.style.setProperty("--sy", String(Math.round(scrollY))), { passive: true });
}
