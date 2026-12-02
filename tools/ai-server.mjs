// Shared helpers for the build scripts (warm-cache.mjs, build-reading.mjs): load the app's own
// modules in Node and send requests to the app's AI server exactly the way the app does,
// so the server's shared cache key is the same for the scripts and for the app.
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

// Some app modules read localStorage at import time; Node has none.
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const load = (p) => import(pathToFileURL(path.join(root, 'js', p)).href);

const { AI_PROXY_URL } = await load('config.js');
const { DEFAULTS } = await load('settings.js');

export const args = process.argv.slice(2);
export const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def; };
export const flag = (name) => args.includes(`--${name}`);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const SERVER = (process.env.IELTS_SERVER_URL || AI_PROXY_URL).replace(/\/+$/, '');
export const MODEL = opt('model', DEFAULTS.models.vocab);
const PAUSE_MS = Number(opt('pause', '5')) * 1000;
const LIMIT = Number(opt('limit', 'Infinity'));
const RETRIES = Number(opt('retries', '4')); // repeats after a 429 / 5xx answer (models with a tiny daily limit: use 0–1)
const DEVICE = `script-${randomUUID().replace(/-/g, '')}`;

/** Thrown when the script should stop and can be resumed later (daily quota, --limit). */
export class Stop extends Error {}

export const stats = { gemini: 0 };

export function headers(extra = {}) {
  const h = { 'Content-Type': 'application/json', 'x-device': DEVICE, ...extra };
  if (process.env.IELTS_ACCESS_CODE) h['x-access-code'] = process.env.IELTS_ACCESS_CODE;
  return h;
}

/** Same body as js/ai/gemini.js callOnce(). */
function bodyOf(task) {
  const body = {
    contents: [{ role: 'user', parts: [{ text: task.user }, ...(task.parts || [])] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: task.schema, temperature: task.temperature ?? 0.4 },
  };
  if (task.system) body.systemInstruction = { parts: [{ text: task.system }] };
  return JSON.stringify(body);
}

function answerText(json) {
  const cand = json?.candidates?.[0];
  return (cand?.content?.parts || []).map((p) => p.text || '').join('').trim()
    .replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
}

/**
 * One request through the app's AI server. Returns { cached, variants, data }.
 * Waits on per-minute limits; throws Stop on the daily quota or when --limit is reached.
 */
export async function send(task, shareHeaders = {}) {
  if (stats.gemini >= LIMIT) throw new Stop(`Reached --limit ${LIMIT}.`);
  for (let attempt = 0; ; attempt++) {
    // x-keepalive: the server answers at once and keeps the connection alive while the model writes
    // (long answers would otherwise hit Cloudflare's 100-second limit); errors then arrive inside the JSON.
    let res;
    try {
      res = await fetch(`${SERVER}/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
        method: 'POST', headers: headers({ 'x-keepalive': '1', ...shareHeaders }), body: bodyOf(task),
      });
    } catch (e) {
      // No connection for a moment (e.g. the laptop just woke up): wait and try again.
      if (attempt >= 5) throw e;
      console.log(`  no connection to the AI server: waiting ${30 * (attempt + 1)} s`);
      await sleep(30000 * (attempt + 1));
      continue;
    }
    const cached = res.headers.get('x-cache') === 'HIT';
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    const status = json?.error ? Number(json.error.code) || 500 : res.status;
    if (status >= 200 && status < 300) {
      if (!cached) { stats.gemini++; await sleep(PAUSE_MS); }
      let data = null;
      try { data = JSON.parse(answerText(json)); } catch { /* checked by the caller */ }
      return { cached, variants: Number(res.headers.get('x-cache-variants')) || 0, data };
    }
    const msg = json?.error?.message || text.slice(0, 200);
    if (status === 429 && /per ?day|PerDay|daily/i.test(msg)) throw new Stop('Daily Gemini quota is used up. Run the script again tomorrow: it continues where it stopped.');
    if (status === 403) throw new Stop(`Server refused: ${msg}. Set IELTS_ACCESS_CODE if the server has an access code.`);
    if (attempt >= RETRIES) throw new Error(`HTTP ${status}: ${msg}`);
    const wait = status === 429 ? 60000 : 10000 * (attempt + 1);
    console.log(`  ${status} ${msg.slice(0, 80)} — waiting ${wait / 1000} s`);
    await sleep(wait);
  }
}

export function header(title) {
  console.log(`Server: ${SERVER}\nModel: ${MODEL}\n${title}`);
}
