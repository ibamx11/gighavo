// Lightweight SVG charts with draw-in animations
import { esc, round } from "./core.js";

let uid = 0;

export function smoothPath(pts) {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/**
 * Multi-series line chart, fixed viewBox that scales to container width.
 * series: [{ name, color, values }], labels: string[]
 */
export function lineChart({ series, labels, unit = "°", height = 220, width = 720, showValues = true, area = true }) {
  const id = ++uid;
  const pad = { l: 16, r: 16, t: 28, b: 30 };
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  let min = Math.min(...all), max = Math.max(...all);
  if (max - min < 4) { const m = (max + min) / 2; min = m - 2; max = m + 2; }
  const n = labels.length;
  const x = (i) => pad.l + (n === 1 ? 0 : (i * (width - pad.l - pad.r)) / (n - 1));
  const y = (v) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);
  let svg = `<svg class="chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img">`;
  svg += `<defs>${series.map((s, si) => `<linearGradient id="g${id}_${si}" x1="0" x2="0" y1="0" y2="1">
    <stop offset="0" stop-color="${s.color}" stop-opacity=".35"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`).join("")}</defs>`;
  // grid
  for (let g = 0; g <= 3; g++) {
    const gy = pad.t + (g * (height - pad.t - pad.b)) / 3;
    svg += `<line x1="${pad.l}" x2="${width - pad.r}" y1="${gy}" y2="${gy}" class="grid"/>`;
  }
  series.forEach((s, si) => {
    const pts = s.values.map((v, i) => [x(i), y(v)]);
    const d = smoothPath(pts);
    if (area && series.length === 1)
      svg += `<path class="area" d="${d} L${x(n - 1)},${height - pad.b} L${x(0)},${height - pad.b} Z" fill="url(#g${id}_${si})"/>`;
    svg += `<path class="line draw" pathLength="1" d="${d}" stroke="${s.color}" style="animation-delay:${si * 0.15}s"/>`;
    pts.forEach(([px, py], i) => {
      svg += `<circle class="dot" cx="${px}" cy="${py}" r="3.5" fill="${s.color}" style="animation-delay:${0.6 + i * 0.03}s"><title>${esc(s.name || "")} ${esc(labels[i])}: ${round(s.values[i])}${unit}</title></circle>`;
      if (showValues && series.length === 1)
        svg += `<text class="val" x="${px}" y="${py - 10}" text-anchor="middle">${round(s.values[i])}${unit}</text>`;
    });
  });
  labels.forEach((l, i) => { svg += `<text class="lbl" x="${x(i)}" y="${height - 8}" text-anchor="middle">${esc(l)}</text>`; });
  return svg + `</svg>`;
}

/** Vertical bar chart. values: number[], color(v,i) -> css color */
export function barChart({ values, labels, color, height = 160, width = 720, max, unit = "", labelEvery = 1, valueEvery = 0 }) {
  const pad = { l: 8, r: 8, t: 22, b: 26 };
  const n = values.length;
  const mx = max ?? Math.max(1, ...values);
  const bw = (width - pad.l - pad.r) / n;
  let svg = `<svg class="chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img">`;
  values.forEach((v, i) => {
    const h = Math.max(2, (Math.min(v, mx) / mx) * (height - pad.t - pad.b));
    const bx = pad.l + i * bw + bw * 0.18, by = height - pad.b - h;
    svg += `<rect class="bar" x="${bx}" y="${by}" width="${bw * 0.64}" height="${h}" rx="${Math.min(4, bw * 0.3)}" fill="${color(v, i)}" style="animation-delay:${i * 0.015}s"><title>${esc(labels[i])}: ${round(v)}${unit}</title></rect>`;
    if (valueEvery && i % valueEvery === 0) svg += `<text class="val" x="${bx + bw * 0.32}" y="${by - 6}" text-anchor="middle">${round(v)}</text>`;
    if (i % labelEvery === 0) svg += `<text class="lbl" x="${bx + bw * 0.32}" y="${height - 8}" text-anchor="middle">${esc(labels[i])}</text>`;
  });
  return svg + `</svg>`;
}

/** Semicircle gauge 0..max with animated arc + needle */
export function gauge({ value, max = 100, color, label, sub }) {
  const v = Math.max(0, Math.min(value ?? 0, max));
  const frac = v / max;
  const R = 80, cx = 100, cy = 100;
  const arc = `M${cx - R},${cy} A${R},${R} 0 0 1 ${cx + R},${cy}`;
  const segs = ["#4cd48a", "#a8e05f", "#ffd25a", "#ff9f43", "#ff5e57"];
  let s = `<svg class="gauge" viewBox="0 0 200 120" role="img" aria-label="${esc(label)}">`;
  segs.forEach((c, i) => {
    const a0 = Math.PI * (1 - i / 5), a1 = Math.PI * (1 - (i + 1) / 5);
    s += `<path d="M${cx + R * Math.cos(a0)},${cy - R * Math.sin(a0)} A${R},${R} 0 0 1 ${cx + R * Math.cos(a1)},${cy - R * Math.sin(a1)}" stroke="${c}" stroke-width="14" fill="none" opacity=".25"/>`;
  });
  s += `<path class="gauge-arc" d="${arc}" stroke="${color}" stroke-width="14" fill="none" stroke-linecap="round" pathLength="1" style="--frac:${frac}"/>`;
  s += `<g class="needle" style="--deg:${frac * 180 - 90}deg"><path d="M100 100 L100 46" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="100" cy="100" r="6" fill="#fff"/></g>`;
  s += `</svg>`;
  s = s.replace('viewBox="0 0 200 120"', 'viewBox="0 0 200 108"');
  return `<div class="gauge-wrap">${s}<div class="gauge-text"><b data-count="${v}">${round(v)}</b><span>${esc(sub || "")}</span></div></div>`;
}
