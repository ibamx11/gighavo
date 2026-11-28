// Animated wind-particle overlay for a Leaflet map (data: Open-Meteo current 10 m wind on a pixel grid)
const COLS = 12, ROWS = 9;
const SPEEDS = [1, 3, 5, 8, 11, 15, 20];
const COLORS = ["#9ad1ff", "#7cc8ff", "#8be3a7", "#ffd25a", "#ff9f43", "#ff5e57", "#d06bff"];
const bucket = (s) => { let i = 0; while (i < SPEEDS.length - 1 && s > SPEEDS[i]) i++; return i; };
export const windLegend = () => COLORS.map((c, i) => [c, SPEEDS[i]]);

export function createWindLayer(map, { onStatus } = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "wind-canvas";
  map.getContainer().appendChild(canvas);
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, grid = null, parts = [], raf = 0, on = false, token = 0, debounce;

  function resize() {
    const s = map.getSize(), dpr = Math.min(devicePixelRatio || 1, 2);
    W = s.x; H = s.y;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  async function sample() {
    const tk = ++token;
    onStatus?.("loading");
    const pts = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const ll = map.containerPointToLatLng([(c / (COLS - 1)) * W, (r / (ROWS - 1)) * H]);
      pts.push([Math.max(-85, Math.min(85, ll.lat)).toFixed(2), (((ll.lng + 540) % 360) - 180).toFixed(2)]);
    }
    try {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${pts.map((p) => p[0]).join(",")}&longitude=${pts.map((p) => p[1]).join(",")}&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms`;
      const r = await fetch(u);
      if (!r.ok) throw new Error(r.status);
      let j = await r.json();
      if (!Array.isArray(j)) j = [j];
      if (tk !== token) return;
      const U = new Float32Array(pts.length), V = new Float32Array(pts.length);
      j.forEach((p, i) => {
        const s = p.current?.wind_speed_10m ?? 0, d = ((p.current?.wind_direction_10m ?? 0) * Math.PI) / 180;
        U[i] = -s * Math.sin(d); // eastward component (wind blows FROM d)
        V[i] = -s * Math.cos(d); // northward component
      });
      grid = { U, V };
      onStatus?.("ready");
    } catch { if (tk === token) onStatus?.("error"); }
  }

  function field(x, y) {
    const gx = Math.max(0, Math.min(COLS - 1.001, (x / W) * (COLS - 1)));
    const gy = Math.max(0, Math.min(ROWS - 1.001, (y / H) * (ROWS - 1)));
    const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const i00 = y0 * COLS + x0, i10 = i00 + 1, i01 = i00 + COLS, i11 = i01 + 1;
    const lerp = (A) => (A[i00] * (1 - fx) + A[i10] * fx) * (1 - fy) + (A[i01] * (1 - fx) + A[i11] * fx) * fy;
    return [lerp(grid.U), lerp(grid.V)];
  }

  const spawn = (p = {}) => Object.assign(p, { x: Math.random() * W, y: Math.random() * H, age: Math.floor(Math.random() * 80) });

  function frame() {
    if (!on) return;
    raf = requestAnimationFrame(frame);
    if (!grid) return;
    // fade previous trails
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = "rgba(0,0,0,0.9)";
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
    const paths = COLORS.map(() => new Path2D());
    for (const p of parts) {
      const [u, v] = field(p.x, p.y);
      const s = Math.hypot(u, v);
      const nx = p.x + u * 0.45, ny = p.y - v * 0.45;
      if (++p.age > 90 || nx < 0 || ny < 0 || nx > W || ny > H || s < 0.05) { spawn(p); p.age = 0; continue; }
      const path = paths[bucket(s)];
      path.moveTo(p.x, p.y); path.lineTo(nx, ny);
      p.x = nx; p.y = ny;
    }
    ctx.lineWidth = 1.6; ctx.lineCap = "round";
    paths.forEach((pt, i) => { ctx.strokeStyle = COLORS[i]; ctx.stroke(pt); });
  }

  function restart() {
    resize();
    const n = Math.max(350, Math.min(2600, Math.round((W * H) / 700)));
    parts = Array.from({ length: n }, () => spawn());
    ctx.clearRect(0, 0, W, H);
    sample();
  }
  const onMoveStart = () => { grid = null; ctx.clearRect(0, 0, W, H); };
  const onMoveEnd = () => { clearTimeout(debounce); debounce = setTimeout(restart, 350); };

  return {
    start() {
      if (on) return;
      on = true; canvas.hidden = false;
      map.on("movestart zoomstart", onMoveStart); map.on("moveend zoomend resize", onMoveEnd);
      restart(); raf = requestAnimationFrame(frame);
    },
    stop() {
      on = false; cancelAnimationFrame(raf); clearTimeout(debounce); token++;
      map.off("movestart zoomstart", onMoveStart); map.off("moveend zoomend resize", onMoveEnd);
      ctx.clearRect(0, 0, W, H); canvas.hidden = true;
    },
    destroy() { this.stop(); canvas.remove(); },
  };
}
