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
//   - personal access codes (REQUIRE_CODE = "1"): AI works for the owner's account and for accounts that
//     activated a code the owner created (one code = one account, optional daily limit and expiry).
//     The app sends the Supabase sign-in token in "x-user-token"; the Worker asks Supabase who it is.
//   - optional ACCESS_CODE secret: header "x-access-code" with it always passes (the owner's build scripts)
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
//   ACCESS_CODE         optional secret (owner scripts)
//   REQUIRE_CODE        "1" = AI only for the owner and accounts with a personal code
//   SUPABASE_URL, SUPABASE_KEY   the app's Supabase project and its public (publishable) key
//   OWNER_EMAIL_SHA256  comma-separated SHA-256 of the owner's lower-case email(s)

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
    'Access-Control-Allow-Headers': 'Content-Type, x-access-code, x-user-token, x-device, x-share, x-share-mode, x-share-variants, x-share-words',
    'Access-Control-Expose-Headers': 'x-cache, x-cache-variants',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

const json = (obj, cors, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cors } });

// ---------- Personal access codes ----------
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
const kzDay = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10); // limits reset at midnight in Kazakhstan
const codesOn = (env) => env.REQUIRE_CODE === '1' && !!env.CACHE_DB;

function newCode() {
  const r = crypto.getRandomValues(new Uint8Array(8));
  return [...r].map((x) => ALPHABET[x % ALPHABET.length]).join('');
}

const users = new Map(); // sha256(token) → { id, email, owner, until }
/** The signed-in account behind "x-user-token" (asked from Supabase, remembered for 5 minutes), or null. */
async function userOf(request, env) {
  const tok = request.headers.get('x-user-token') || '';
  if (!tok || tok.length > 4000 || !env.SUPABASE_URL) return null;
  const h = await sha256(tok);
  const hit = users.get(h);
  if (hit && hit.until > Date.now()) return hit;
  let u = null;
  try {
    const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_KEY, Authorization: `Bearer ${tok}` } });
    if (r.ok) u = await r.json();
  } catch { /* Supabase unreachable */ }
  if (!u?.id) return null;
  const email = String(u.email || '').toLowerCase();
  const owners = String(env.OWNER_EMAIL_SHA256 || '').split(',').map((s) => s.trim()).filter(Boolean);
  const user = { id: u.id, email, owner: !!email && owners.includes(await sha256(email)), until: Date.now() + 5 * 60000 };
  if (users.size > 3000) users.clear();
  users.set(h, user);
  return user;
}

const activeCode = (env, userId) => env.CACHE_DB.prepare(
  'SELECT * FROM codes WHERE user_id = ? AND disabled = 0 AND (expires IS NULL OR expires > ?) ORDER BY redeemed DESC LIMIT 1',
).bind(userId, Date.now()).first();

/**
 * May this request use AI? { ok, user, code } or { ok: false, res }.
 * The owner's script key and the owner's account always pass; others need an active personal code.
 */
async function access(request, env, cors) {
  if (env.ACCESS_CODE && request.headers.get('x-access-code') === env.ACCESS_CODE) return { ok: true, script: true };
  if (!codesOn(env)) {
    if (env.ACCESS_CODE) return { ok: false, res: error(403, 'Wrong or missing access code', 'PERMISSION_DENIED', cors) };
    return { ok: true };
  }
  const user = await userOf(request, env);
  if (!user) return { ok: false, res: error(403, 'Sign in to use AI: personal access code needed', 'PERMISSION_DENIED', cors) };
  if (user.owner) return { ok: true, user };
  const code = await activeCode(env, user.id);
  if (!code) return { ok: false, res: error(403, 'Personal access code needed for this account', 'PERMISSION_DENIED', cors) };
  return { ok: true, user, code };
}

/** Count one AI request of this account; a reply when its daily limit is used up. */
async function spend(env, acc, cors) {
  if (!acc.user) return null;
  const row = await env.CACHE_DB.prepare('INSERT INTO usage (user_id, day, n) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET n = n + 1 RETURNING n')
    .bind(acc.user.id, kzDay()).first();
  const limit = acc.code?.daily_limit || 0;
  if (limit && row && row.n > limit) {
    await env.CACHE_DB.prepare('UPDATE usage SET n = n - 1 WHERE user_id = ? AND day = ?').bind(acc.user.id, kzDay()).run(); // refused: not counted
    return error(429, `Daily AI limit of this account is used up (${limit} per day)`, 'RESOURCE_EXHAUSTED', cors);
  }
  return null;
}

async function accessInfo(env, user) {
  const code = user.owner ? null : await activeCode(env, user.id);
  const used = await env.CACHE_DB.prepare('SELECT n FROM usage WHERE user_id = ? AND day = ?').bind(user.id, kzDay()).first();
  return {
    signedIn: true, owner: user.owner, access: user.owner || !!code,
    code: code?.code || null, limit: code?.daily_limit || 0, days: code?.days || 0, expires: code?.expires || null, used: used?.n || 0,
  };
}

/** /v1/access/* (any signed-in account) and /v1/codes/* (owner only). */
async function codesApi(request, env, cors, path, dev, ip) {
  if (!env.CACHE_DB) return error(503, 'Codes need the database', 'UNAVAILABLE', cors);
  const limited = lookupLimited(dev, ip);
  if (limited) return error(429, limited, 'RESOURCE_EXHAUSTED', cors);
  const user = await userOf(request, env);
  if (!user) return error(401, 'Sign in first', 'UNAUTHENTICATED', cors);
  let body = {};
  try { body = await request.json(); } catch { /* empty */ }
  const db = env.CACHE_DB;

  if (path === '/v1/access/me') return json({ ...(await accessInfo(env, user)), required: codesOn(env) }, cors);

  if (path === '/v1/access/redeem') {
    if (overLimit(`redeem:${user.id}`, 8)) return error(429, 'Too many tries. Wait a minute.', 'RESOURCE_EXHAUSTED', cors);
    const code = normCode(body.code);
    const row = code ? await db.prepare('SELECT * FROM codes WHERE code = ?').bind(code).first() : null;
    if (!row) return json({ ok: false, reason: 'not-found' }, cors);
    if (row.disabled) return json({ ok: false, reason: 'disabled' }, cors);
    if (row.user_id && row.user_id !== user.id) return json({ ok: false, reason: 'used' }, cors);
    if (!row.user_id) {
      const now = Date.now();
      const r = await db.prepare('UPDATE codes SET user_id = ?, email = ?, redeemed = ?, expires = ? WHERE code = ? AND user_id IS NULL')
        .bind(user.id, user.email, now, row.days ? now + row.days * 86400e3 : null, code).run();
      if (!r.meta?.changes) return json({ ok: false, reason: 'used' }, cors);
    } else if (row.expires && row.expires <= Date.now()) return json({ ok: false, reason: 'expired' }, cors);
    return json({ ok: true, ...(await accessInfo(env, user)) }, cors);
  }

  if (!user.owner) return error(403, 'Only the owner can manage codes', 'PERMISSION_DENIED', cors);

  if (path === '/v1/codes/list') {
    const { results } = await db.prepare(`SELECT c.code, c.created, c.note, c.daily_limit, c.days, c.email, c.redeemed, c.expires, c.disabled, u.n AS used
      FROM codes c LEFT JOIN usage u ON u.user_id = c.user_id AND u.day = ? ORDER BY c.created DESC, c.code LIMIT 500`).bind(kzDay()).all();
    return json({ codes: results }, cors);
  }
  if (path === '/v1/codes/create') {
    const n = Math.min(50, Math.max(1, Math.floor(Number(body.count) || 1)));
    const limit = Math.min(500, Math.max(0, Math.floor(Number(body.limit) || 0)));
    const days = Math.min(3650, Math.max(0, Math.floor(Number(body.days) || 0)));
    const note = String(body.note || '').trim().slice(0, 60) || null;
    const now = Date.now();
    const made = Array.from({ length: n }, newCode);
    await db.batch(made.map((c) => db.prepare('INSERT OR IGNORE INTO codes (code, created, note, daily_limit, days) VALUES (?, ?, ?, ?, ?)').bind(c, now, note, limit, days)));
    return json({ ok: true, codes: made }, cors);
  }
  if (path === '/v1/codes/update') {
    const code = normCode(body.code);
    if (!code) return error(400, 'No code', 'INVALID_ARGUMENT', cors);
    if (body.remove) await db.prepare('DELETE FROM codes WHERE code = ?').bind(code).run();
    else if (typeof body.disabled === 'boolean') await db.prepare('UPDATE codes SET disabled = ? WHERE code = ?').bind(body.disabled ? 1 : 0, code).run();
    if (body.limit !== undefined) await db.prepare('UPDATE codes SET daily_limit = ? WHERE code = ?').bind(Math.min(500, Math.max(0, Math.floor(Number(body.limit) || 0))), code).run();
    return json({ ok: true }, cors);
  }
  return error(404, 'Not found', 'NOT_FOUND', cors);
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
      return new Response(JSON.stringify({ ok: true, configured: !!env.GEMINI_KEY, accessCode: !!env.ACCESS_CODE, codes: codesOn(env) }), {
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

    if (url.pathname.startsWith('/v1/access/') || url.pathname.startsWith('/v1/codes/')) return codesApi(request, env, cors, url.pathname, dev, ip);

    // Vocabulary cards already in the shared cache: { words: [...] } -> { cards: { word: card } }
    if (url.pathname === '/v1/cards/lookup') {
      const acc = await access(request, env, cors);
      if (!acc.ok) return acc.res;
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

    const acc = await access(request, env, cors);
    if (!acc.ok) return acc.res;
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

    // A real Gemini request (not from the cache): counts against the account's daily limit.
    if (codesOn(env)) {
      const over = await spend(env, acc, cors);
      if (over) return over;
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
