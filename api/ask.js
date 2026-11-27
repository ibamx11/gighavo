// GigHavo AI assistant — Vercel Function.
// Claude (via Vercel AI Gateway, Anthropic Messages API) answers weather questions
// using live data tools: forecast, air quality and the historical archive (Open-Meteo).
import Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";

const MODEL = "anthropic/claude-opus-5.5";
const SUPABASE_URL = "https://vkxetqdublgqdlanfgxj.supabase.co";
const SUPABASE_KEY = "sb_publishable_0mLH074XYW4L7-yWXmmYxQ_2NbPXwKy";
const MAX_TURNS = 12;
const MAX_CHARS = 1200;
const MAX_TOOL_ROUNDS = 5;
const LANG_NAMES = { ru: "Russian", en: "English", uz: "Uzbek (Latin script)" };

// ---------------- tools (executed on the server) ----------------
const TOOLS = [
  {
    name: "get_forecast",
    description:
      "Live weather for a place: current conditions, the next 48 hours in 3-hour steps, and a daily forecast for up to 14 days. " +
      "Give either `place` (a city or town name, in any language) or both `lat` and `lon`. Use it for any question about current or future weather, " +
      "including places other than the user's city.",
    input_schema: {
      type: "object",
      properties: {
        place: { type: "string", description: "City or place name, e.g. 'Chimgan' or 'Samarkand'" },
        lat: { type: "number" },
        lon: { type: "number" },
        days: { type: "integer", minimum: 1, maximum: 14, description: "Number of forecast days (default 7)" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_air_quality",
    description: "Current European AQI, PM2.5, PM10 and the hourly AQI outlook for the next 48 hours for a place (by name or coordinates).",
    input_schema: {
      type: "object",
      properties: { place: { type: "string" }, lat: { type: "number" }, lon: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "get_history",
    description:
      "Historical observed weather (reanalysis archive, 1940 to about 5 days ago) for a place between two dates (max 62 days), " +
      "plus the 1991-2020 climate normal for the same calendar days. Use for questions about the past or what is 'normal'.",
    input_schema: {
      type: "object",
      properties: {
        place: { type: "string" },
        lat: { type: "number" },
        lon: { type: "number" },
        start_date: { type: "string", description: "YYYY-MM-DD" },
        end_date: { type: "string", description: "YYYY-MM-DD" },
      },
      required: ["start_date", "end_date"],
      additionalProperties: false,
    },
  },
];

const WMO = { 0: "clear", 1: "mainly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "rime fog", 51: "light drizzle", 53: "drizzle", 55: "dense drizzle",
  56: "freezing drizzle", 57: "freezing drizzle", 61: "light rain", 63: "rain", 65: "heavy rain", 66: "freezing rain", 67: "freezing rain", 71: "light snow", 73: "snow",
  75: "heavy snow", 77: "snow grains", 80: "rain showers", 81: "rain showers", 82: "violent rain showers", 85: "snow showers", 86: "heavy snow showers",
  95: "thunderstorm", 96: "thunderstorm with hail", 99: "thunderstorm with hail" };

const getJSON = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
  return r.json();
};

async function resolvePlace(input, lang) {
  if (typeof input.lat === "number" && typeof input.lon === "number") return { name: input.place || "point", lat: input.lat, lon: input.lon };
  if (!input.place) throw new Error("Provide place or lat/lon");
  const j = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(input.place)}&count=1&language=${lang}&format=json`);
  const g = j.results?.[0];
  if (!g) throw new Error(`Place not found: ${input.place}`);
  return { name: [g.name, g.admin1, g.country].filter(Boolean).join(", "), lat: g.latitude, lon: g.longitude, elevation_m: g.elevation };
}

async function runTool(name, input, lang) {
  if (name === "get_forecast") {
    const p = await resolvePlace(input, lang);
    const days = Math.min(Math.max(input.days || 7, 1), 14);
    const w = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&timezone=auto&wind_speed_unit=ms&forecast_days=${days}` +
      "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_gusts_10m,precipitation" +
      "&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,snowfall" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,uv_index_max,sunrise,sunset");
    const h = w.hourly, k0 = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === w.current.time.slice(0, 13)));
    const next48 = [];
    for (let i = k0; i < Math.min(k0 + 48, h.time.length); i += 3)
      next48.push({ time: h.time[i], t: h.temperature_2m[i], feels: h.apparent_temperature[i], precip_prob: h.precipitation_probability[i], precip_mm: h.precipitation[i], snow_cm: h.snowfall[i], wind_ms: h.wind_speed_10m[i], sky: WMO[h.weather_code[i]] });
    const d = w.daily;
    return {
      place: p, timezone: w.timezone, local_time_now: w.current.time,
      current: { t: w.current.temperature_2m, feels: w.current.apparent_temperature, humidity: w.current.relative_humidity_2m, sky: WMO[w.current.weather_code], wind_ms: w.current.wind_speed_10m, gusts_ms: w.current.wind_gusts_10m },
      next_48h_every_3h: next48,
      daily: d.time.map((t, i) => ({ date: t, sky: WMO[d.weather_code[i]], t_max: d.temperature_2m_max[i], t_min: d.temperature_2m_min[i], precip_mm: d.precipitation_sum[i], precip_prob: d.precipitation_probability_max[i], snow_cm: d.snowfall_sum[i], wind_max_ms: d.wind_speed_10m_max[i], gusts_ms: d.wind_gusts_10m_max[i], uv_max: d.uv_index_max[i], sunrise: d.sunrise[i].slice(11), sunset: d.sunset[i].slice(11) })),
      units: { temperature: "°C", precipitation: "mm", snow: "cm", wind: "m/s" },
    };
  }
  if (name === "get_air_quality") {
    const p = await resolvePlace(input, lang);
    const a = await getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${p.lat}&longitude=${p.lon}&timezone=auto&forecast_days=2&current=european_aqi,pm2_5,pm10,dust&hourly=european_aqi`);
    const k0 = Math.max(0, a.hourly.time.findIndex((t) => t.slice(0, 13) === a.current.time.slice(0, 13)));
    const outlook = [];
    for (let i = k0; i < Math.min(k0 + 48, a.hourly.time.length); i += 3) outlook.push({ time: a.hourly.time[i], aqi: a.hourly.european_aqi[i] });
    return { place: p, current: a.current, aqi_outlook_every_3h: outlook, scale: "European AQI: 0-20 good, 20-40 fair, 40-60 moderate, 60-80 poor, 80-100 very poor, 100+ extremely poor" };
  }
  if (name === "get_history") {
    const p = await resolvePlace(input, lang);
    const s = String(input.start_date).slice(0, 10), e = String(input.end_date).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) throw new Error("Dates must be YYYY-MM-DD");
    if ((Date.parse(e) - Date.parse(s)) / 864e5 > 62 || Date.parse(e) < Date.parse(s)) throw new Error("Range must be 1-62 days");
    const vars = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,wind_speed_10m_max";
    // observed days + climate normal (1991-2020) fetched in parallel
    const [arch, norm] = await Promise.all([
      getJSON(`https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}&start_date=${s}&end_date=${e}&timezone=auto&wind_speed_unit=ms&daily=${vars}`),
      getJSON(`https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}&start_date=1991-01-01&end_date=2020-12-31&timezone=auto&daily=temperature_2m_max,temperature_2m_min,precipitation_sum`),
    ]);
    const d = arch.daily;
    const md = new Set(d.time.map((t) => t.slice(5)));
    const sel = norm.daily.time.map((t, i) => [t.slice(5), i]).filter(([m]) => md.has(m)).map(([, i]) => i);
    const avg = (arr) => { const v = sel.map((i) => arr[i]).filter((x) => x != null); return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : null; };
    return {
      place: p,
      observed: d.time.map((t, i) => ({ date: t, sky: WMO[d.weather_code[i]], t_max: d.temperature_2m_max[i], t_min: d.temperature_2m_min[i], precip_mm: d.precipitation_sum[i], snow_cm: d.snowfall_sum[i], wind_max_ms: d.wind_speed_10m_max[i] })),
      normal_1991_2020_same_days: { avg_t_max: avg(norm.daily.temperature_2m_max), avg_t_min: avg(norm.daily.temperature_2m_min), avg_daily_precip_mm: avg(norm.daily.precipitation_sum) },
      note: "Archive data is ERA5 reanalysis; the last ~5 days may be missing.",
    };
  }
  throw new Error(`Unknown tool ${name}`);
}

// ---------------- helpers ----------------
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

async function allowed(request) {
  const secret = process.env.AI_LIMIT_SECRET;
  if (!secret) return true; // local dev without the secret
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const key = createHash("sha256").update(secret + "|" + ip).digest("hex").slice(0, 32);
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ai_take`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "content-type": "application/json" },
      body: JSON.stringify({ p_secret: secret, p_key: key }),
      signal: AbortSignal.timeout(5000),
    });
    return r.ok ? (await r.json()) === true : true;
  } catch { return true; }
}

function systemPrompt(ctx) {
  const lang = LANG_NAMES[ctx.lang] || "Russian";
  const unit = ctx.unit === "F" ? "Fahrenheit (convert from the °C the tools return)" : "Celsius";
  return [
    "You are GigHavo AI, the weather assistant on the GigHavo weather website (gighavo.vercel.app).",
    "You help people plan their day with real data: trips, outfits, sport, laundry, car washing, travel, farming, events.",
    `Always reply in ${lang}, whatever language the tools return. Show temperatures in ${unit}; wind in m/s.`,
    "Always base weather facts on tool results from this conversation — never guess numbers. Call a tool whenever the question touches weather, air or past weather, " +
      "including for places other than the user's city (for mountain spots such as Chimgan or Amirsoy, look up that place).",
    "Answer like a friendly local expert: lead with a clear verdict (yes / no / best time), then 2-4 short supporting points with the key numbers, then one practical tip. " +
      "Keep it under about 120 words unless the user asks for detail. Use short bullet lines starting with '- ' and **bold** for the verdict; no tables, no headings.",
    "If a question has nothing to do with weather, climate, air or planning around them, say briefly that you only help with weather topics.",
    "Data: Open-Meteo forecasts (national weather models), CAMS air quality, ERA5 archive.",
  ].join("\n");
}

function contextNote(ctx) {
  const c = ctx.city || {};
  return `[Site context] The user is viewing: ${String(c.name || "unknown").slice(0, 80)}${c.country ? ", " + String(c.country).slice(0, 60) : ""} ` +
    `(lat ${Number(c.lat).toFixed(3)}, lon ${Number(c.lon).toFixed(3)}). Today in the user's browser: ${String(ctx.today || "").slice(0, 10)}.`;
}

// ---------------- free provider (any OpenAI-compatible API) ----------------
// Configure on Vercel: AI_BASE_URL (…/chat/completions), AI_KEY, AI_MODEL.
// e.g. Google Gemini free tier: https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
// Without a key it falls back to Pollinations' anonymous tier (very rate-limited).
const FREE_URL = process.env.AI_BASE_URL || "https://text.pollinations.ai/openai";
const FREE_KEY = process.env.AI_KEY || "";
// Comma-separated list: the first model is preferred, the next ones are fallbacks (overload / timeout).
const FREE_MODELS = (process.env.AI_MODEL || "openai").split(",").map((s) => s.trim()).filter(Boolean);
const FREE_TOOLS = TOOLS.map((tl) => ({ type: "function", function: { name: tl.name, description: tl.description, parameters: tl.input_schema } }));

// Drop any promotional footer a free tier may append
const clean = (s) => String(s || "").split(/\n-{3,}\s*\n/)[0].replace(/\n*\**(Sponsor|Ad|Реклама)\b[\s\S]*$/i, "").trim();

// Try the preferred model first; on overload (429/5xx) or timeout move to the next one.
// `state.model` sticks to the model that worked so one conversation stays on one model.
async function freeCall(body, state) {
  const order = state.model ? [state.model, ...FREE_MODELS.filter((m) => m !== state.model)] : FREE_MODELS;
  let last;
  for (const model of order) {
    try {
      const r = await fetch(FREE_URL, {
        method: "POST",
        headers: { "content-type": "application/json", ...(FREE_KEY ? { authorization: `Bearer ${FREE_KEY}` } : {}) },
        body: JSON.stringify({ ...body, model }),
        signal: AbortSignal.timeout(18000),
      });
      if (r.ok) { state.model = model; return r.json(); }
      if (r.status === 402) throw Object.assign(new Error("free tier limit"), { status: 429, final: true });
      last = Object.assign(new Error(`free ${model} ${r.status}: ${(await r.text()).slice(0, 200)}`), { status: r.status });
      if (r.status !== 429 && r.status < 500) throw Object.assign(last, { final: true });
    } catch (e) {
      if (e.final) throw e;
      last = e;
    }
  }
  throw Object.assign(last || new Error("free provider busy"), { status: last?.status === 429 || last?.name === "TimeoutError" ? 429 : 502 });
}

async function askFree(history, ctx, lang) {
  const msgs = [{ role: "system", content: systemPrompt({ ...ctx, lang }) }, ...history];
  const used = [], st = {};
  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const t0 = Date.now();
      const j = await freeCall({ messages: msgs, tools: FREE_TOOLS, tool_choice: round < MAX_TOOL_ROUNDS ? "auto" : "none", ...(FREE_KEY ? { reasoning_effort: process.env.AI_REASONING || "low" } : {}) }, st);
      if (process.env.AI_DEBUG) console.log("llm round", round, Date.now() - t0, "ms");
      const msg = j.choices?.[0]?.message;
      if (!msg) throw new Error("empty response");
      const calls = msg.tool_calls || [];
      if (calls.length && round < MAX_TOOL_ROUNDS) {
        msgs.push({ role: "assistant", content: msg.content || "", tool_calls: calls });
        const results = await Promise.all(calls.map(async (c) => {
          used.push(c.function?.name);
          let out;
          try {
            const args = JSON.parse(c.function?.arguments || "{}");
            const t1 = Date.now();
            out = JSON.stringify(await runTool(c.function?.name, args, lang));
            if (process.env.AI_DEBUG) console.log("tool", c.function?.name, JSON.stringify(args), Date.now() - t1, "ms", out.length, "chars");
          } catch (e) { out = `Error: ${e.message}`; }
          return { role: "tool", tool_call_id: c.id, content: out };
        }));
        msgs.push(...results);
        continue;
      }
      const text = clean(msg.content);
      return json({ reply: text || null, tools: used, model: st.model });
    }
    return json({ error: "too_many_steps" }, 500);
  } catch (e) {
    console.error("free ask failed", e?.status, e?.message);
    return json({ error: e?.status === 429 ? "busy" : "upstream" }, e?.status === 429 ? 429 : 502);
  }
}

// ---------------- handler ----------------
export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const ctx = body.ctx || {};
  const lang = ["ru", "en", "uz"].includes(ctx.lang) ? ctx.lang : "ru";
  const history = Array.isArray(body.messages) ? body.messages.slice(-MAX_TURNS) : [];
  const messages = history
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages.at(-1).role !== "user") return json({ error: "bad_request" }, 400);
  messages[messages.length - 1] = { role: "user", content: `${contextNote(ctx)}\n\n${messages.at(-1).content}` };

  if (!(await allowed(request))) return json({ error: "rate_limited" }, 429);

  // Default: free keyless provider. Set AI_PROVIDER=claude on Vercel (after enabling AI Gateway billing) to use Claude.
  if (process.env.AI_PROVIDER !== "claude") return askFree(messages, ctx, lang);

  const apiKey = process.env.AI_GATEWAY_API_KEY || request.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN;
  if (!apiKey) return json({ error: "not_configured" }, 503);
  const client = new Anthropic({ apiKey, baseURL: "https://ai-gateway.vercel.sh", timeout: 55_000, maxRetries: 1 });

  const used = [];
  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 8000,
        system: systemPrompt({ ...ctx, lang }),
        tools: TOOLS,
        output_config: { effort: "low" },
        messages,
      });

      if (response.stop_reason === "refusal") return json({ reply: null, error: "refusal" }, 200);
      if (response.stop_reason === "tool_use" && round < MAX_TOOL_ROUNDS) {
        messages.push({ role: "assistant", content: response.content });
        const calls = response.content.filter((b) => b.type === "tool_use");
        const results = await Promise.all(calls.map(async (c) => {
          used.push(c.name);
          try {
            return { type: "tool_result", tool_use_id: c.id, content: JSON.stringify(await runTool(c.name, c.input || {}, lang)) };
          } catch (e) {
            return { type: "tool_result", tool_use_id: c.id, content: `Error: ${e.message}`, is_error: true };
          }
        }));
        messages.push({ role: "user", content: results });
        continue;
      }
      const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
      return json({ reply: text || null, tools: used, truncated: response.stop_reason === "max_tokens" });
    }
    return json({ error: "too_many_steps" }, 500);
  } catch (e) {
    const status = e?.status || 500;
    console.error("ask failed", status, e?.message);
    if (status === 401 || status === 403) return json({ error: "not_configured" }, 503);
    return json({ error: status === 429 ? "busy" : "upstream" }, status === 429 ? 429 : 502);
  }
}
