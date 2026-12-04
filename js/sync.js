// Sync between devices for a signed-in student (optional; see js/auth.js).
//
// Local-first: the app keeps reading and writing IndexedDB exactly as before. This module
//   - notes every local write (db.js onWrite) in an outbox and uploads it to Supabase (rpc ielts_push);
//   - downloads changes made on the student's other devices (table ielts_records, ordered by rev) and writes them locally.
// One server row per local record: (store, key) → data, or deleted = true. The change made last wins.
//
// Details:
//   - Auto-increment keys (reviews, attempts…) are numbered per device, so on the server they get the device id:
//     local 5 on this device = "<deviceId>:5". Rows from other devices keep that text key locally.
//   - First sign-in on a device: the account and the device are merged (newer record wins, nothing is lost).
//   - daily_log: two devices can study on the same day, so counters are merged (larger value), not replaced.
//   - words: the same word added on two devices gets one id everywhere (the copy changed last wins; reviews move to it).
import { STORES, get, all, byIndex, quietTx, reqP, onWrite } from './db.js';
import { getDeviceId } from './ai/gemini.js';
import { SUPABASE, accessToken, currentUser, onAuthChange, accountsEnabled } from './auth.js';
import { loadSettings } from './settings.js';

const SYNC_STORES = STORES.filter((s) => s !== 'ai_cache'); // ai_cache: a local copy of shared answers, not personal data
const AUTO = new Set(['reviews', 'grammar_attempts', 'grammar_queue', 'errors', 'reading_attempts', 'writing_attempts']);
const OUTBOX = 'ielts.sync.outbox';
const STATE = 'ielts.sync.state';
const ALIAS = 'ielts.sync.wordAlias';
const PAGE = 500;

const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

let outbox = readLS(OUTBOX, {}); // "store\u0001remoteKey" → time of the local change (ms)
const saveOutbox = () => writeLS(OUTBOX, outbox);
const sep = '\u0001';

// ---------- Keys ----------
const dev = () => getDeviceId();
export const remoteKey = (store, key) => (typeof key === 'number' ? `${dev()}:${key}` : String(key));
function localKey(store, rk) {
  if (AUTO.has(store) && rk.startsWith(`${dev()}:`)) {
    const n = Number(rk.slice(dev().length + 1));
    if (Number.isInteger(n)) return n;
  }
  return rk;
}

/** When a record was last changed, as far as the record itself tells (used only for the first merge). */
function recordTime(store, v) {
  if (!v) return 0;
  const times = [v.updatedAt, v.ts, v.createdAt, v.generatedAt].map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (store === 'grammar_topics' && v.lastDone) times.push(Date.parse(v.lastDone) || 0);
  return times.length ? Math.max(...times) : 0;
}

function mark(store, rk, t = Date.now()) {
  const id = store + sep + rk;
  outbox[id] = Math.max(outbox[id] || 0, t);
}

// ---------- Status (for the Settings screen) ----------
const status = { state: 'idle', last: readLS(STATE, {}).last || 0, error: '' };
const statusListeners = new Set();
export const syncStatus = () => ({ ...status, pending: Object.keys(outbox).length });
export function onSyncStatus(fn) { statusListeners.add(fn); return () => statusListeners.delete(fn); }
function setStatus(patch) {
  Object.assign(status, patch);
  for (const fn of statusListeners) { try { fn(syncStatus()); } catch { /* ignore */ } }
}

let onRemoteChange = () => {};
/** Called after changes from other devices were written locally (the app re-renders the screen). */
export function onRemoteChanges(fn) { onRemoteChange = fn; }

// ---------- Server ----------
async function rest(path, { method = 'GET', body } = {}) {
  const token = await accessToken();
  if (!token) throw Object.assign(new Error('signed out'), { signedOut: true });
  const res = await fetch(`${SUPABASE.url}/rest/v1/${path}`, {
    method,
    headers: { apikey: SUPABASE.key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(json?.message || `HTTP ${res.status}`);
  return json;
}

async function pullPage(after) {
  return rest(`ielts_records?select=store,key,data,deleted,changed_at,rev&rev=gt.${after}&order=rev.asc&limit=${PAGE}`);
}

// ---------- Upload ----------
async function push() {
  const ids = Object.keys(outbox);
  let sent = 0;
  let i = 0;
  while (i < ids.length) {
    // Up to 200 records and about 900 KB per request (well under the server's limits).
    const batch = [];
    let bytes = 0;
    while (i < ids.length && batch.length < 200 && bytes < 900_000) {
      const id = ids[i++];
      const [store, rk] = id.split(sep);
      if (!SYNC_STORES.includes(store)) { delete outbox[id]; continue; }
      const value = await get(store, localKey(store, rk));
      const data = value ? (AUTO.has(store) ? { ...value, id: rk } : value) : null;
      bytes += data ? JSON.stringify(data).length : 50;
      batch.push({ id, t: outbox[id], row: { store, key: rk, data, deleted: !value, t: outbox[id] } });
    }
    if (!batch.length) continue;
    await rest('rpc/ielts_push', { method: 'POST', body: { rows: batch.map((x) => x.row) } });
    for (const x of batch) if (outbox[x.id] === x.t) delete outbox[x.id]; // changed again meanwhile → it goes next time
    saveOutbox();
    sent += batch.length;
  }
  return sent;
}

// ---------- Applying rows from the server ----------
const NUM_KEYS = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])];
/** Two devices studied on the same day: keep the larger counter of each kind. */
function mergeLog(local, remote) {
  const out = { ...local, ...remote };
  for (const k of NUM_KEYS(local, remote)) {
    if (typeof local[k] === 'number' || typeof remote[k] === 'number') out[k] = Math.max(Number(local[k]) || 0, Number(remote[k]) || 0);
  }
  out.errorsByType = {};
  for (const k of NUM_KEYS(local.errorsByType, remote.errorsByType)) out.errorsByType[k] = Math.max(local.errorsByType?.[k] || 0, remote.errorsByType?.[k] || 0);
  out.topicDone = !!(local.topicDone || remote.topicDone);
  out.topicOfDay = remote.topicOfDay ?? local.topicOfDay ?? null;
  out.plannedFocus = remote.plannedFocus ?? local.plannedFocus ?? null;
  return out;
}
/** Same value, whatever the key order (the server stores JSON with its own key order). */
function equal(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => equal(a[k], b[k]));
}

let alias = readLS(ALIAS, {}); // word id that lost a duplicate merge → the id that stays

/** The same word was added on two devices with different ids: keep one, move reviews and errors to it. */
async function applyWord(row, data) {
  const twins = (await byIndex('words', 'key', data.key)).filter((w) => w.id !== data.id);
  if (!twins.length) return quietTx('words', 'readwrite', (s) => reqP(s.put(data)));
  const other = twins[0];
  // The copy changed last (it has the newest study progress) stays; on a tie the smaller id.
  // Every device sees the same two records, so every device picks the same one.
  const ta = Number(other.updatedAt) || 0, tb = Number(data.updatedAt) || 0;
  if (ta > tb || (ta === tb && other.id < data.id)) { // ours stays: drop the server copy everywhere
    alias[data.id] = other.id; writeLS(ALIAS, alias);
    mark('words', data.id);
    return;
  }
  alias[other.id] = data.id; writeLS(ALIAS, alias);
  await quietTx(['words', 'reviews', 'errors'], 'readwrite', async ([words, reviews, errors]) => {
    for (const [store, s] of [['reviews', reviews], ['errors', errors]]) {
      const rows = store === 'reviews' ? await reqP(s.index('wordId').getAll(other.id)) : (await reqP(s.getAll())).filter((e) => e.wordId === other.id);
      for (const r of rows) { r.wordId = data.id; s.put(r); mark(store, remoteKey(store, r.id)); }
    }
    words.delete(other.id);
    words.put(data);
  });
  mark('words', other.id); // tombstone for the duplicate
}

/**
 * Write server rows locally. initial = first merge on this device: a local record newer than the server's wins
 * (it is queued for upload); otherwise a record with a newer local change still waiting in the outbox wins.
 * Returns how many local records changed.
 */
async function apply(rows, { initial = false, seen } = {}) {
  let changed = 0;
  const plain = [];
  for (const row of rows) {
    const { store } = row;
    if (!SYNC_STORES.includes(store)) continue;
    seen?.add(store + sep + row.key);
    const pending = outbox[store + sep + row.key];
    if (pending && pending > row.changed_at) continue; // our newer change is on its way up
    const lk = localKey(store, row.key);
    const local = await get(store, lk);
    if (initial && local && recordTime(store, local) > row.changed_at) { mark(store, row.key, recordTime(store, local)); continue; }
    if (row.deleted) { if (local) plain.push({ store, del: lk }); continue; }
    const data = AUTO.has(store) ? { ...row.data, id: lk } : row.data;
    if ((store === 'reviews' || store === 'errors') && alias[data.wordId]) { data.wordId = alias[data.wordId]; mark(store, row.key); }
    // Our own upload coming back (or nothing new): no write, no redraw. Otherwise a screen that saves
    // something while drawing would redraw itself every few seconds.
    if (local && equal(local, data)) continue;
    if (store === 'words') { await applyWord(row, data); changed++; continue; }
    if (store === 'daily_log') {
      const merged = local ? mergeLog(local, data) : data;
      if (!equal(merged, data)) mark('daily_log', row.key);
      if (local && equal(merged, local)) continue;
      await quietTx('daily_log', 'readwrite', (s) => reqP(s.put(merged)));
      changed++;
      continue;
    }
    plain.push({ store, put: data });
  }
  if (plain.length) {
    const names = [...new Set(plain.map((p) => p.store))];
    await quietTx(names, 'readwrite', (stores) => {
      const byName = Object.fromEntries(names.map((n, i) => [n, Array.isArray(stores) ? stores[i] : stores]));
      for (const p of plain) (p.del !== undefined ? byName[p.store].delete(p.del) : byName[p.store].put(p.put));
    });
    changed += plain.length;
    if (names.includes('settings')) await loadSettings();
  }
  saveOutbox();
  return changed;
}

// ---------- One sync round ----------
let running = null;
let again = false;

/** Upload local changes, then download other devices' changes. Safe to call often. */
export function syncNow() {
  if (!accountsEnabled() || !currentUser()) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    setStatus({ state: 'syncing', error: '' });
    try {
      do {
        again = false;
        await round();
      } while (again);
      const last = Date.now();
      writeLS(STATE, { ...readLS(STATE, {}), last });
      setStatus({ state: 'idle', last });
    } catch (e) {
      if (e.signedOut) setStatus({ state: 'idle' });
      else setStatus({ state: navigator.onLine === false ? 'offline' : 'error', error: e.message });
    } finally {
      running = null;
    }
  })();
  return running;
}

async function round() {
  const user = currentUser();
  const state = readLS(STATE, {});
  if (state.user !== user.id) { await firstMerge(user.id); return; }
  await push();
  let rev = state.rev || 0;
  let changed = 0;
  for (;;) {
    const rows = await pullPage(rev);
    if (!rows.length) break;
    changed += await apply(rows);
    rev = rows[rows.length - 1].rev;
    writeLS(STATE, { ...readLS(STATE, {}), rev });
    if (rows.length < PAGE) break;
  }
  if (Object.keys(outbox).length) await push(); // merges (daily log, duplicate words) made new changes
  if (changed) onRemoteChange(changed);
}

/** First sync of this account on this device: take everything from the account, upload what only this device has. */
async function firstMerge(userId) {
  outbox = {};
  alias = {};
  writeLS(ALIAS, alias);
  const seen = new Set();
  let rev = 0;
  let changed = 0;
  for (;;) {
    const rows = await pullPage(rev);
    if (!rows.length) break;
    changed += await apply(rows, { initial: true, seen });
    rev = rows[rows.length - 1].rev;
    if (rows.length < PAGE) break;
  }
  for (const store of SYNC_STORES) {
    for (const v of await all(store)) {
      const key = store === 'daily_log' ? v.date : store === 'settings' ? v.key : v.id;
      const rk = remoteKey(store, key);
      if (!seen.has(store + sep + rk)) mark(store, rk, Math.max(1, recordTime(store, v)));
    }
  }
  saveOutbox();
  await push();
  writeLS(STATE, { user: userId, rev, last: Date.now() });
  onRemoteChange(changed || 1);
}

// ---------- Start ----------
let timer = null;
function soon(ms = 2500) {
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(), ms);
}

/** Call once at startup. */
export function startSync() {
  if (!accountsEnabled()) return;
  onWrite((changes) => {
    if (!currentUser()) return;
    const now = Date.now();
    for (const [store, key] of changes) if (SYNC_STORES.includes(store)) mark(store, remoteKey(store, key), now);
    saveOutbox();
    soon();
  });
  onAuthChange((s) => {
    if (s) { soon(0); return; }
    outbox = {}; saveOutbox();
    writeLS(STATE, {});
    setStatus({ state: 'idle', last: 0, error: '' });
  });
  window.addEventListener('online', () => soon(500));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(500); });
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 60_000);
  if (currentUser()) soon(0);
}

/** After a backup import: send every local record to the account as the newest version. */
export function markAllChanged() {
  if (!currentUser()) return Promise.resolve();
  return (async () => {
    const now = Date.now();
    for (const store of SYNC_STORES) {
      for (const v of await all(store)) mark(store, remoteKey(store, store === 'daily_log' ? v.date : store === 'settings' ? v.key : v.id), now);
    }
    saveOutbox();
    await syncNow();
  })();
}
