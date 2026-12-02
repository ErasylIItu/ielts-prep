// IELTS Prep AI proxy — Cloudflare Worker.
// The app sends Gemini requests here; the Worker adds the secret GEMINI_KEY and forwards them,
// so users of the app don't need their own API key.
//
// Protection (because the URL is public):
//   - CORS: only origins from ALLOWED_ORIGINS may call it from a browser
//   - only POST /v1beta/models/<gemini-model>:generateContent is forwarded, models must match ALLOWED_MODELS
//   - request body limit (MAX_BODY_BYTES)
//   - per-device rate limit (RATE_LIMIT_PER_MIN; header "x-device" = random id the app keeps in localStorage,
//     plus Cloudflare's RATE_LIMITER binding if configured). A whole classroom shares one IP, so the IP only gets
//     a high ceiling against abuse (IP_LIMIT_PER_MIN, plus the IP_LIMITER binding if configured).
//   - optional ACCESS_CODE: if set, requests must send header "x-access-code"
// The key is never sent back, and request bodies are never logged.
//
// Shared cache (D1 binding CACHE_DB, optional): answers that are the same for everyone
// (word cards, word translations, grammar lessons, reading questions...) are generated once
// and then served from the database. The app opts in per request with the header "x-share":
//   x-share: gen     whole answer, keyed by a hash of the prompt (+ x-share-variants, x-share-mode new|replace)
//   x-share: cards   vocabulary cards, stored one per word (+ x-share-words: the requested words)
// Personal answers (essay feedback, spoken answers, mistake reviews) never send x-share and are never stored.
// Only answers that pass the response schema are stored, and only the server writes to the cache.
//
// Environment (wrangler.toml [vars] + secret):
//   GEMINI_KEY          secret, required
//   ALLOWED_ORIGINS     comma-separated, e.g. "https://erasyliitu.github.io,http://localhost:8080"
//   ALLOWED_MODELS      comma-separated prefixes, default "gemini-"
//   RATE_LIMIT_PER_MIN  default 20   (Gemini requests per device per minute)
//   IP_LIMIT_PER_MIN    default 300  (Gemini requests per IP per minute, all devices together)
//   MAX_BODY_BYTES      default 120000
//   ACCESS_CODE         optional secret

const UPSTREAM = 'https://generativelanguage.googleapis.com';
const ROUTE = /^\/v1beta\/models\/([A-Za-z0-9.\-_]+):generateContent$/;

// Best-effort in-memory limiter (each Worker instance has its own memory).
const hits = new Map();
const ipHits = new Map();
const lookups = new Map();
const ipLookups = new Map();
function overLimit(key, perMin, store = hits) {
  const now = Date.now();
  const list = (store.get(key) || []).filter((ts) => now - ts < 60000);
  list.push(now);
  store.set(key, list);
  if (store.size > 5000) store.clear(); // keep memory small
  return list.length > perMin;
}

/** Rate-limit key for one device: the app's random id, or the IP for clients that send none. */
function deviceKey(request, ip) {
  const d = request.headers.get('x-device') || '';
  return /^[A-Za-z0-9_-]{8,64}$/.test(d) ? `d:${d}` : `ip:${ip}`;
}

const TOO_MANY_DEVICE = 'Too many requests from this device. Wait a minute.';
const TOO_MANY_NETWORK = 'Too many requests from this network. Wait a minute.';

/** Free cache lookups: generous per device and per network. Returns an error message or null. */
function lookupLimited(dev, ip) {
  if (overLimit(dev, 120, lookups)) return TOO_MANY_DEVICE;
  if (overLimit(ip, 2000, ipLookups)) return TOO_MANY_NETWORK;
  return null;
}

// ---------- Shared cache helpers ----------

const CARD_V = 'c1'; // bump when the card prompt changes
const normWord = (w) => String(w || '').trim().toLowerCase().replace(/\s+/g, ' ');
const today = () => new Date().toISOString().slice(0, 10);

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Same subset of the Gemini responseSchema the app validates with (js/ai/validate.js). */
function validate(value, schema) {
  const t = String(schema?.type || '').toUpperCase();
  if (t === 'OBJECT') {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    for (const k of schema.required || []) if (value[k] === undefined || value[k] === null) return false;
    for (const [k, sub] of Object.entries(schema.properties || {})) if (value[k] != null && !validate(value[k], sub)) return false;
    return true;
  }
  if (t === 'ARRAY') return Array.isArray(value) && value.every((x) => validate(x, schema.items || {}));
  if (t === 'STRING') return typeof value === 'string' && (!schema.enum || schema.enum.includes(value));
  if (t === 'INTEGER') return Number.isInteger(value);
  if (t === 'NUMBER') return typeof value === 'number' && Number.isFinite(value);
  if (t === 'BOOLEAN') return typeof value === 'boolean';
  return true;
}

/** Same minimum as cardProblem() in js/prompts.js: only complete cards go into the shared cache. */
function cardComplete(c) {
  const s = (x) => typeof x === 'string' && x.trim() !== '';
  return !!c && typeof c === 'object' && s(c.word) && s(c.ru) && s(c.kz)
    && Array.isArray(c.examples) && c.examples.length >= 2 && c.examples.every((e) => e && s(e.en) && s(e.ru) && s(e.kz))
    && Array.isArray(c.collocations) && c.collocations.length >= 2;
}

/** JSON answer from a Gemini response body, or null. */
function answerOf(json) {
  const cand = json?.candidates?.[0];
  if (!cand || (cand.finishReason && cand.finishReason !== 'STOP')) return null;
  const text = (cand.content?.parts || []).map((p) => p.text || '').join('').trim()
    .replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return { text, data: JSON.parse(text) }; } catch { return null; }
}

/** A cached answer wrapped like a Gemini response, so the app reads it the same way. */
const asGemini = (text) => JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] });

function count(env, ctx, kind, n = 1) {
  ctx.waitUntil(env.CACHE_DB.prepare('INSERT INTO stats (day, kind, n) VALUES (?, ?, ?) ON CONFLICT(day, kind) DO UPDATE SET n = n + excluded.n')
    .bind(today(), kind, n).run().catch(() => {}));
}

function corsHeaders(origin, allowed) {
  const h = {
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-access-code, x-device, x-share, x-share-mode, x-share-variants, x-share-words',
    'Access-Control-Expose-Headers': 'x-cache, x-cache-variants',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

/** JSON error in the same shape as Google's API, so the app can reuse its error handling. */
function error(status, message, statusText, cors) {
  return new Response(JSON.stringify({ error: { code: status, message, status: statusText } }), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const cors = corsHeaders(origin, allowed);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    // Health check: tells the app whether the server is configured (never reveals the key).
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return new Response(JSON.stringify({ ok: true, configured: !!env.GEMINI_KEY, accessCode: !!env.ACCESS_CODE }), {
        headers: { 'Content-Type': 'application/json', ...cors },
      });
    }

    // Cache statistics for the owner (counts only, nothing personal).
    if (request.method === 'GET' && url.pathname === '/stats' && env.CACHE_DB) {
      const { results } = await env.CACHE_DB.prepare('SELECT day, kind, n FROM stats ORDER BY day DESC LIMIT 140').all();
      const size = await env.CACHE_DB.prepare('SELECT (SELECT COUNT(*) FROM answers) AS answers, (SELECT COUNT(*) FROM cards) AS cards').first();
      return new Response(JSON.stringify({ stored: size, days: results }, null, 1), { headers: { 'Content-Type': 'application/json', ...cors } });
    }

    if (request.method !== 'POST') return error(405, 'Method not allowed', 'METHOD_NOT_ALLOWED', cors);

    // Browsers send Origin; block other websites. (Non-browser clients are slowed by the rate limit.)
    if (origin && !allowed.includes(origin)) return error(403, 'Origin not allowed', 'PERMISSION_DENIED', cors);

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const dev = deviceKey(request, ip);

    // Vocabulary cards already in the shared cache: { words: [...] } -> { cards: { word: card } }
    if (url.pathname === '/v1/cards/lookup') {
      if (env.ACCESS_CODE && request.headers.get('x-access-code') !== env.ACCESS_CODE) return error(403, 'Wrong or missing access code', 'PERMISSION_DENIED', cors);
      if (!env.CACHE_DB) return new Response('{"cards":{}}', { headers: { 'Content-Type': 'application/json', ...cors } });
      const limited = lookupLimited(dev, ip);
      if (limited) return error(429, limited, 'RESOURCE_EXHAUSTED', cors);
      let words = [];
      try { words = (await request.json()).words; } catch { /* bad body */ }
      words = [...new Set((Array.isArray(words) ? words : []).map(normWord).filter(Boolean))].slice(0, 50);
      const cards = {};
      if (words.length) {
        const { results } = await env.CACHE_DB.prepare(`SELECT w, data FROM cards WHERE w IN (${words.map(() => '?').join(',')})`)
          .bind(...words.map((w) => `${CARD_V}:${w}`)).all();
        for (const r of results) { try { cards[r.w.slice(CARD_V.length + 1)] = JSON.parse(r.data); } catch { /* skip */ } }
        const found = Object.keys(cards).length;
        if (found) count(env, ctx, 'card_hit', found);
        if (words.length - found) count(env, ctx, 'card_miss', words.length - found);
      }
      return new Response(JSON.stringify({ cards }), { headers: { 'Content-Type': 'application/json', ...cors } });
    }

    const m = url.pathname.match(ROUTE);
    if (!m) return error(404, 'Not found', 'NOT_FOUND', cors);
    const model = m[1];
    const prefixes = String(env.ALLOWED_MODELS || 'gemini-').split(',').map((s) => s.trim()).filter(Boolean);
    if (!prefixes.some((p) => model.startsWith(p))) return error(400, `Model ${model} is not allowed on this server`, 'INVALID_ARGUMENT', cors);

    if (env.ACCESS_CODE && request.headers.get('x-access-code') !== env.ACCESS_CODE) {
      return error(403, 'Wrong or missing access code', 'PERMISSION_DENIED', cors);
    }
    if (!env.GEMINI_KEY) return error(503, 'Server is not configured (GEMINI_KEY missing)', 'UNAVAILABLE', cors);

    const maxBytes = Number(env.MAX_BODY_BYTES) || 120000;
    const body = await request.text();
    if (body.length > maxBytes) return error(413, 'Request is too large', 'INVALID_ARGUMENT', cors);
    let parsed;
    try { parsed = JSON.parse(body); } catch { return error(400, 'Body must be JSON', 'INVALID_ARGUMENT', cors); }

    // ----- Shared cache: answer from the database when possible -----
    const share = env.CACHE_DB ? request.headers.get('x-share') : null;
    const schema = parsed.generationConfig?.responseSchema;
    const mode = request.headers.get('x-share-mode') || '';
    const variants = Math.min(5, Math.max(1, Number(request.headers.get('x-share-variants')) || 1));
    let key = null;
    if (share === 'gen' && schema) {
      key = await sha256(JSON.stringify({ s: parsed.systemInstruction || null, c: parsed.contents, r: schema, t: parsed.generationConfig?.temperature ?? null }));
      if (!mode) {
        const { results } = await env.CACHE_DB.prepare('SELECT data FROM answers WHERE k = ?').bind(key).all();
        if (results.length) {
          const limited = lookupLimited(dev, ip);
          if (limited) return error(429, limited, 'RESOURCE_EXHAUSTED', cors);
          count(env, ctx, 'answer_hit');
          const pick = results[Math.floor(Math.random() * results.length)];
          return new Response(asGemini(pick.data), { headers: { 'Content-Type': 'application/json', 'x-cache': 'HIT', 'x-cache-variants': String(results.length), ...cors } });
        }
      }
      count(env, ctx, 'answer_miss');
    }

    // Per device (a classroom shares one IP), plus a high per-IP ceiling against abuse.
    const perMin = Number(env.RATE_LIMIT_PER_MIN) || 20;
    const ipPerMin = Number(env.IP_LIMIT_PER_MIN) || 300;
    if (env.RATE_LIMITER?.limit) {
      const { success } = await env.RATE_LIMITER.limit({ key: dev });
      if (!success) return error(429, TOO_MANY_DEVICE, 'RESOURCE_EXHAUSTED', cors);
    } else if (overLimit(dev, perMin)) {
      return error(429, TOO_MANY_DEVICE, 'RESOURCE_EXHAUSTED', cors);
    }
    if (env.IP_LIMITER?.limit) {
      const { success } = await env.IP_LIMITER.limit({ key: ip });
      if (!success) return error(429, TOO_MANY_NETWORK, 'RESOURCE_EXHAUSTED', cors);
    } else if (overLimit(ip, ipPerMin, ipHits)) {
      return error(429, TOO_MANY_NETWORK, 'RESOURCE_EXHAUSTED', cors);
    }

    /** Ask Gemini; returns { status, text } in Google's own JSON shape (errors included). */
    const forward = async () => {
      let upstream;
      try {
        upstream = await fetch(`${UPSTREAM}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
          body,
        });
      } catch {
        return { status: 502, text: JSON.stringify({ error: { code: 502, message: 'Could not reach Gemini', status: 'UNAVAILABLE' } }) };
      }
      let text = await upstream.text();
      // A key problem on the server is the owner's problem, not the user's: don't call it "your key".
      if (upstream.status === 400 && /api key/i.test(text)) {
        return { status: 503, text: JSON.stringify({ error: { code: 503, message: 'The server API key is invalid. Ask the app owner to update it.', status: 'UNAVAILABLE' } }) };
      }
      if (text.includes(env.GEMINI_KEY)) text = text.split(env.GEMINI_KEY).join('***'); // paranoia
      // ----- Shared cache: store a valid answer for the next users -----
      if (share && upstream.status === 200 && schema) {
        let ans = null;
        try { ans = answerOf(JSON.parse(text)); } catch { /* not JSON */ }
        if (ans && validate(ans.data, schema)) ctx.waitUntil(store(env, { share, key, mode, variants, ans, request }).catch(() => {}));
      }
      return { status: upstream.status, text };
    };

    // Build scripts (tools/*.mjs) send "x-keepalive: 1" for long answers: Cloudflare cuts a connection
    // that sends nothing for 100 s, so the answer starts at once (status 200) with a space every 15 s,
    // then Google's JSON. Errors then come inside the JSON ("error"), not as the HTTP status.
    // The app never sends this header and gets the normal answer below.
    if (request.headers.get('x-keepalive') === '1') {
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const enc = new TextEncoder();
      ctx.waitUntil((async () => {
        const timer = setInterval(() => { writer.write(enc.encode(' ')).catch(() => {}); }, 15000);
        try {
          const { text } = await forward();
          clearInterval(timer);
          await writer.write(enc.encode(text));
        } finally {
          clearInterval(timer);
          await writer.close().catch(() => {});
        }
      })());
      return new Response(readable, { headers: { 'Content-Type': 'application/json', 'x-keepalive': '1', ...cors } });
    }

    const { status, text } = await forward();
    return new Response(text, { status, headers: { 'Content-Type': 'application/json', ...cors } });
  },
};

/** Save a validated answer: whole answers by prompt hash, vocabulary cards one per word. */
async function store(env, { share, key, mode, variants, ans, request }) {
  const now = Date.now();
  const db = env.CACHE_DB;
  if (share === 'gen' && key) {
    if (mode === 'replace') {
      await db.batch([db.prepare('DELETE FROM answers WHERE k = ?').bind(key), db.prepare('INSERT INTO answers (k, v, data, created) VALUES (?, 0, ?, ?)').bind(key, ans.text, now)]);
      return;
    }
    const { results } = await db.prepare('SELECT v FROM answers WHERE k = ? ORDER BY v').bind(key).all();
    const v = results.length ? results[results.length - 1].v + 1 : 0;
    const ops = [db.prepare('INSERT OR REPLACE INTO answers (k, v, data, created) VALUES (?, ?, ?, ?)').bind(key, v, ans.text, now)];
    if (results.length + 1 > variants) ops.push(db.prepare('DELETE FROM answers WHERE k = ? AND v = ?').bind(key, results[0].v));
    await db.batch(ops);
    return;
  }
  if (share === 'cards') {
    let asked = [];
    try { asked = JSON.parse(decodeURIComponent(request.headers.get('x-share-words') || '[]')); } catch { /* none */ }
    if (!Array.isArray(asked)) asked = [];
    const list = Array.isArray(ans.data.cards) ? ans.data.cards : [ans.data];
    // Strict: a card that skipped or shifted a word must never be stored under another word.
    // Only when the answer has one card per requested word, in order, is the position trusted.
    const sameLength = list.length === asked.length;
    const ops = [];
    list.forEach((card, i) => {
      if (!cardComplete(card)) return; // a short or broken card is not shared; the app asks again
      const own = normWord(card.word);
      const requested = normWord(asked[i]);
      const keys = new Set([own]);
      // Under the requested form too ("enviroment" → card "environment"), but only when the order is certain.
      if (sameLength && requested && list.every((c, j) => j === i || normWord(c?.word) !== requested)) keys.add(requested);
      const json = JSON.stringify(card);
      for (const w of keys) {
        if (w) ops.push(db.prepare('INSERT OR REPLACE INTO cards (w, data, created) VALUES (?, ?, ?)').bind(`${CARD_V}:${w}`, json, now));
      }
    });
    for (let i = 0; i < ops.length; i += 100) await db.batch(ops.slice(i, i + 100));
  }
}
