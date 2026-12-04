// Google Gemini REST client (generateContent, JSON mode with responseSchema).
//  - API key is read from localStorage on each call and sent only in the
//    x-goog-api-key header. It is never logged.
//  - Responses are validated; on invalid JSON/structure we retry once.
//  - 429 → wait (server's retryDelay, capped) and retry; 404/5xx → fallback model.
//  - Validated responses are cached in IndexedDB (ai_cache) by cacheKey.
import { get, put } from '../db.js';
import { aiConnection, settings } from '../settings.js';
import { validate } from './validate.js';
import { wordBatch } from '../prompts.js';
import { t } from '../i18n.js';
import { accessToken } from '../auth.js';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
const TIMEOUT_MS = 90000;
const SWITCH_AFTER_MS = 40000; // a model that is slower than this is skipped while others are left

export class AIError extends Error {
  constructor(code, title, message) {
    super(message);
    this.code = code;
    this.title = title;
  }
}

const E = {
  noKey: () => new AIError('no-key', t('AI is not set up'), t('Add your own Gemini key in Settings, or ask the app owner to connect the AI server.')),
  denied: (m) => (m && /sign in/i.test(m)
    ? new AIError('access-code', t('Sign in to use AI'), t('AI works for accounts with a personal code from the site owner. Sign in with Google and enter your code once.'))
    : m && /access code/i.test(m)
    ? new AIError('access-code', t('Access code needed'), t('AI works with a personal code from the site owner. Enter it once: it stays with your account on all devices.'))
    : new AIError('server-denied', t('The AI server refused the request'), t('This website is not allowed on the AI server. Ask the app owner.'))),
  serverSetup: (m) => new AIError('server', t('AI server is not ready'), /api key/i.test(m || '') ? t('The API key on the server is invalid. The app owner needs to update it.') : t('The app owner has not finished setting up the AI server yet.')),
  badKey: () => new AIError('bad-key', t('API key was rejected'), t('Check the key in Settings — it may be wrong, expired or restricted.')),
  offline: () => new AIError('offline', t('No internet connection'), t('AI features need internet. Your saved words and topics still work offline.')),
  rate: (daily) => new AIError('rate-limit', t('AI limit reached'), daily
    ? t('The daily free quota is used up. Try again tomorrow or switch the model in Settings.')
    : t('Too many requests right now. Wait a minute and press Retry.')),
  userLimit: (m) => new AIError('rate-limit', t('Your daily AI limit is used up'),
    t('Your code allows {n} AI requests a day. The limit resets at midnight. Saved lessons and words still work.', { n: (String(m).match(/\((\d+) per day\)/) || [])[1] || '?' })),
  model: (m) => new AIError('model', t('Model not available'), t('"{m}" was not found. Check the model name in Settings.', { m })),
  empty: () => new AIError('empty', t('Empty answer'), t('The AI returned nothing. Press Retry.')),
  blocked: () => new AIError('blocked', t('Answer was blocked'), t('The AI refused this request (safety filter). Try different input.')),
  parse: () => new AIError('parse', t('Could not read the AI answer'), t('The answer had a wrong format twice. Press Retry or try another model.')),
  server: () => new AIError('server', t('AI service problem'), t('Gemini is overloaded or unavailable. Try again in a moment.')),
  timeout: () => new AIError('timeout', t('Request timed out'), t('The AI took too long. Press Retry.')),
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Tried in this order after the section's model (each model has its own free daily quota).
const EXTRA_FALLBACKS = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash'];

const normWord = (w) => String(w || '').trim().toLowerCase().replace(/\s+/g, ' ');

// Random id of this browser, sent to the AI server only as a rate-limit key: a whole classroom
// shares one IP, so the server counts requests per device. Not linked to the user in any way.
const DEVICE_STORAGE = 'ielts.deviceId';
let deviceId = '';
export function getDeviceId() {
  if (deviceId) return deviceId;
  try { deviceId = localStorage.getItem(DEVICE_STORAGE) || ''; } catch { /* storage blocked */ }
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(deviceId)) {
    deviceId = (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');
    try { localStorage.setItem(DEVICE_STORAGE, deviceId); } catch { /* lives for this session only */ }
  }
  return deviceId;
}

/** Headers for every request to the app's AI server: the device id and, when signed in, the account token. */
async function serverHeaders() {
  const h = { 'Content-Type': 'application/json', 'x-device': getDeviceId() };
  const tok = await accessToken().catch(() => null);
  if (tok) h['x-user-token'] = tok;
  return h;
}

/** Cards the shared server cache already has: { normalisedWord: card }. Empty on any problem. */
export async function lookupCards(words, conn = aiConnection()) {
  if (!conn || conn.mode !== 'server') return {};
  try {
    const headers = await serverHeaders();
    const res = await fetch(`${conn.url}/v1/cards/lookup`, { method: 'POST', headers, body: JSON.stringify({ words }) });
    if (!res.ok) return {};
    return (await res.json()).cards || {};
  } catch { return {}; }
}

/**
 * Word cards via the shared cache: cached ones come from the server, only missing words go to the AI
 * (and are stored for everyone). Returns the answer in the task's own shape, or null to use the normal path.
 */
async function cardsWithSharedCache({ section, task, conn, onStatus }) {
  const words = task.cardWords;
  const cached = await lookupCards(words, conn);
  const itemSchema = task.single ? task.schema : task.schema.properties.cards.items;
  const found = words.map((w) => {
    const c = cached[normWord(w)];
    return c && !validate(c, itemSchema) ? c : null;
  });
  const missing = words.filter((_, i) => !found[i]);
  let fresh = [];
  if (missing.length) {
    const sub = await ai({ section, task: wordBatch(missing), onStatus, noLookup: true });
    fresh = sub.cards;
  }
  const cards = words.map((w, i) => {
    if (found[i]) return found[i];
    const j = missing.indexOf(w);
    return fresh.find((c) => normWord(c.word) === normWord(w)) || fresh[j] || null;
  });
  if (cards.some((c) => !c)) return null;
  const data = task.single ? cards[0] : { cards };
  return validate(data, task.schema) ? null : data;
}

/** Parse "retryDelay": "17s" from a Google error body. */
function retryDelayMs(body) {
  const info = body?.error?.details?.find((d) => String(d['@type'] || '').includes('RetryInfo'));
  const s = parseFloat(info?.retryDelay || '');
  return Number.isFinite(s) ? s * 1000 : 0;
}

/** One request. conn = { mode: 'key', key } (direct to Google) or { mode: 'server', url, code } (via the app's AI server). */
async function callOnce(model, task, conn, extraHeaders = {}, timeoutMs = TIMEOUT_MS) {
  const body = {
    // task.parts: extra inline data (e.g. recorded audio) sent after the text prompt
    contents: [{ role: 'user', parts: [{ text: task.user }, ...(task.parts || [])] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: task.schema,
      temperature: task.temperature ?? 0.4,
    },
  };
  if (task.system) body.systemInstruction = { parts: [{ text: task.system }] };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    const direct = conn.mode === 'key';
    const url = direct
      ? `${ENDPOINT}${encodeURIComponent(model)}:generateContent`
      : `${conn.url}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const headers = direct ? { 'Content-Type': 'application/json', 'x-goog-api-key': conn.key } : { ...(await serverHeaders()), ...extraHeaders };
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
  } catch (err) {
    if (err.name === 'AbortError') throw E.timeout();
    if (navigator.onLine === false) throw E.offline();
    throw conn.mode === 'server'
      ? new AIError('network', t('Network error'), t('Could not reach the AI server. Check your connection and press Retry.'))
      : new AIError('network', t('Network error'), t('Could not reach Gemini. Check your connection and press Retry.'));
  } finally {
    clearTimeout(timer);
  }

  let json = null;
  try { json = await res.json(); } catch { /* non-JSON body */ }

  if (!res.ok) {
    const msg = String(json?.error?.message || '');
    const status = json?.error?.status || '';
    const err = { http: res.status, msg, status, json };
    throw err; // raw, classified by the caller
  }

  if (json?.promptFeedback?.blockReason) throw E.blocked();
  const cand = json?.candidates?.[0];
  if (!cand) throw E.empty();
  if (cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT') throw E.blocked();
  const text = (cand.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!text) throw E.empty();
  return text;
}

/** Strip accidental code fences and parse. */
function parseJSON(text) {
  const clean = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  return JSON.parse(clean);
}

/**
 * Run an AI task.
 * @param {object} o
 * @param {'vocab'|'grammar'|'reading'|'writing'} o.section  chooses the model from Settings
 * @param {{system?:string,user:string,schema:object,check?:(d)=>string|null,temperature?:number}} o.task  from prompts.js
 * @param {string} [o.cacheKey]  stable key → response is cached in IndexedDB
 * @param {boolean} [o.force]    ignore cache
 * @param {(msg:string)=>void} [o.onStatus]  progress messages (e.g. rate-limit wait)
 */
// Requests in progress by cache key: a double tap or two screens asking for the same thing share one request.
const inflight = new Map();

export function ai(opts) {
  const fullKey = opts.cacheKey ? `${opts.section}:${opts.cacheKey}` : null;
  if (!fullKey) return run(opts, null);
  const key = `${opts.force ? 'force' : 'get'}:${fullKey}`;
  if (inflight.has(key)) return inflight.get(key);
  const p = run(opts, fullKey).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

async function run({ section, task, force = false, onStatus, share = false, variants = 1, noLookup = false }, fullKey) {
  if (fullKey && !force) {
    const hit = await get('ai_cache', fullKey);
    if (hit) return hit.data;
  }
  const conn = aiConnection();
  if (!conn) throw E.noKey();
  if (navigator.onLine === false) throw E.offline();

  // Vocabulary cards: take the ones the server already has, ask the AI only for the rest.
  if (task.cardWords && conn.mode === 'server' && !force && !noLookup) {
    const data = await cardsWithSharedCache({ section, task, conn, onStatus });
    if (data) {
      if (fullKey) await put('ai_cache', { key: fullKey, section, model: 'shared', data, createdAt: Date.now() });
      return data;
    }
  }

  const s = settings();
  // Extra fallbacks: every model has its own free quota, and when Google is overloaded on one, another usually answers.
  const models = [...new Set([s.models[section], ...EXTRA_FALLBACKS, s.models.fallback].filter(Boolean))];
  let modelIdx = 0;
  let parseFails = 0, rateRetries = 0, serverRetries = 0;

  // Shared server cache (see server/worker.js): only answers that are the same for everyone.
  const shareHeaders = () => {
    if (conn.mode !== 'server') return {};
    if (task.cardWords) return { 'x-share': 'cards', 'x-share-words': encodeURIComponent(JSON.stringify(task.cardWords)) };
    if (!share) return {};
    const h = { 'x-share': 'gen' };
    if (variants > 1) h['x-share-variants'] = String(variants);
    if (parseFails > 0) h['x-share-mode'] = 'replace'; // the stored answer was unusable: make a new one
    else if (force) h['x-share-mode'] = 'new';     // "new version": add another variant
    return h;
  };

  for (;;) {
    const model = models[modelIdx];
    try {
      const text = await callOnce(model, task, conn, shareHeaders(), modelIdx < models.length - 1 ? SWITCH_AFTER_MS : TIMEOUT_MS);
      let data;
      try {
        data = parseJSON(text);
        const problem = validate(data, task.schema) || task.check?.(data) || null;
        if (problem) throw new Error(problem);
      } catch (e) {
        parseFails++;
        console.warn('AI response invalid:', e.message);
        if (parseFails >= 2) throw E.parse();
        onStatus?.(t('Answer had a wrong format, asking again…'));
        continue;
      }
      if (fullKey) await put('ai_cache', { key: fullKey, section, model, data, createdAt: Date.now() });
      return data;
    } catch (err) {
      // A slow model (Google overloaded): try the next one instead of waiting up to 90 s.
      if (err instanceof AIError && err.code === 'timeout' && modelIdx < models.length - 1) { modelIdx++; continue; }
      if (err instanceof AIError) throw err;
      // Classify HTTP errors from callOnce
      const { http, msg, status, json } = err;
      if (http === 400 && /api key|API_KEY/i.test(msg + status)) throw E.badKey();
      if (http === 401 || http === 403) throw conn.mode === 'server' ? E.denied(msg) : E.badKey();
      // The AI server itself is not set up (no key / invalid key on the server) → no point retrying
      if (conn.mode === 'server' && http === 503 && /configured|api key/i.test(msg)) throw E.serverSetup(msg);
      if (http === 429 && /this account/i.test(msg)) throw E.userLimit(msg);
      if (http === 429) {
        const daily = /per ?day|PerDay|daily/i.test(msg);
        const fromServer = /this (device|network)/i.test(msg); // the app server's own limit: another model won't help
        // Each model has its own quota → switch at once instead of waiting.
        if (!fromServer && modelIdx < models.length - 1) { modelIdx++; onStatus?.(t('Limit on {a}, trying {b}…', { a: model, b: models[modelIdx] })); continue; }
        const wait = retryDelayMs(json) || 8000 * (rateRetries + 1);
        if ((!daily || fromServer) && rateRetries < 2 && wait <= 35000) {
          rateRetries++;
          onStatus?.(t('Rate limit — waiting {s} s…', { s: Math.ceil(wait / 1000) }));
          await sleep(wait);
          modelIdx = 0; // per-minute limits reset: start again from the main model
          continue;
        }
        throw E.rate(daily);
      }
      if (http === 404 || (http === 400 && /model/i.test(msg))) {
        if (modelIdx < models.length - 1) { modelIdx++; onStatus?.(t('Trying fallback model {m}…', { m: models[modelIdx] })); continue; }
        throw E.model(model);
      }
      if (http >= 500) {
        if (serverRetries < 1) { serverRetries++; onStatus?.(t('Google is busy, trying again…')); await sleep(1500); continue; }
        if (modelIdx < models.length - 1) { modelIdx++; serverRetries = 0; continue; }
        throw E.server();
      }
      throw new AIError('request', t('Request failed'), msg ? msg.slice(0, 200) : `HTTP ${http}`);
    }
  }
}

/** Tiny request used by Settings → "Test AI" (works for both a personal key and the AI server). */
export async function testKey(model) {
  const conn = aiConnection();
  if (!conn) throw E.noKey();
  try {
    await callOnce(model, {
      user: 'Reply with {"ok": true}',
      schema: { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } }, required: ['ok'] },
      temperature: 0,
    }, conn);
    return conn.mode;
  } catch (err) {
    if (err instanceof AIError) throw err;
    if (err.http === 400 && /api key/i.test(err.msg)) throw E.badKey();
    if (err.http === 401 || err.http === 403) throw conn.mode === 'server' ? E.denied(err.msg) : E.badKey();
    if (conn.mode === 'server' && err.http === 503) throw E.serverSetup(err.msg);
    if (err.http === 404) throw E.model(model);
    if (err.http === 429) throw /this account/i.test(err.msg) ? E.userLimit(err.msg) : E.rate(false);
    throw new AIError('request', t('Request failed'), err.msg || `HTTP ${err.http}`);
  }
}

/** Stable short hash for cache keys. */
export function hashKey(str) {
  let h1 = 0x811c9dc5, h2 = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = (Math.imul(h2, 31) + c) | 0;
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}
