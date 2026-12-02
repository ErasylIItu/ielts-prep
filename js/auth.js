// Optional student account (Supabase Auth, no library: plain fetch).
// Sign-in: Google, or a link / 6-digit code sent by email. The session lives in localStorage on this device.
// Nothing here is needed to use the app: without an account everything stays on the device as before.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const STORAGE = 'ielts.session';
const listeners = new Set();
let session = null;
let refreshing = null;

export const accountsEnabled = () => !!SUPABASE_URL;

function load() {
  if (session) return session;
  try { session = JSON.parse(localStorage.getItem(STORAGE) || 'null'); } catch { session = null; }
  return session;
}
function save(s) {
  session = s;
  try { s ? localStorage.setItem(STORAGE, JSON.stringify(s)) : localStorage.removeItem(STORAGE); } catch { /* storage blocked */ }
  for (const fn of listeners) { try { fn(s); } catch { /* ignore */ } }
}

/** Called with the new session (or null) whenever the student signs in or out. */
export function onAuthChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** { id, email } of the signed-in student, or null. */
export const currentUser = () => load()?.user || null;

async function api(path, { method = 'POST', body, token } = {}) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method,
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.msg || json.error_description || json.message || `HTTP ${res.status}`);
    err.status = res.status;
    err.code = json.error_code || json.code;
    throw err;
  }
  return json;
}

function fromTokens({ access_token, refresh_token, expires_in, expires_at, user }) {
  return {
    access_token, refresh_token,
    expires_at: Number(expires_at) || Math.floor(Date.now() / 1000) + (Number(expires_in) || 3600),
    user: user ? { id: user.id, email: user.email || '' } : null,
  };
}

let providersP = null;
/** Sign-in methods switched on in the Supabase project: { google, email }, or null when offline. */
export function signInMethods() {
  providersP ??= fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((j) => ({ google: !!j.external?.google, email: !!j.external?.email && !j.disable_signup }))
    .catch(() => { providersP = null; return null; });
  return providersP;
}

/** Where Supabase sends the student back after Google or the email link: this page, without the route. */
const returnUrl = () => location.origin + location.pathname;

export function signInWithGoogle() {
  location.href = `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(returnUrl())}`;
}

/** Sends an email with a sign-in link (and a 6-digit code if the email template has one). */
export async function sendEmailLink(email) {
  await api(`otp?redirect_to=${encodeURIComponent(returnUrl())}`, { body: { email: email.trim(), create_user: true } });
}

/** Sign in with the 6-digit code from the email. */
export async function verifyEmailCode(email, code) {
  const json = await api('verify', { body: { type: 'email', email: email.trim(), token: code.trim() } });
  save(fromTokens(json));
  return session.user;
}

/**
 * After Google or the email link the page opens with the tokens in the address (#access_token=…).
 * Call once at startup, before the router reads the address. Returns 'signed-in', an error text, or null.
 */
export async function handleAuthRedirect() {
  const hash = location.hash.slice(1);
  const query = new URLSearchParams(location.search);
  const p = new URLSearchParams(hash.startsWith('/') ? '' : hash);
  const error = p.get('error_description') || query.get('error_description');
  if (!p.get('access_token') && !error) return null;
  history.replaceState(null, '', returnUrl() + '#/settings');
  if (error) return error.replace(/\+/g, ' ');
  const s = fromTokens(Object.fromEntries(p));
  try {
    const user = await api('user', { method: 'GET', token: s.access_token });
    s.user = { id: user.id, email: user.email || '' };
  } catch (e) { return e.message; }
  save(s);
  return 'signed-in';
}

/** A valid access token (refreshed when it is about to expire), or null when signed out / offline. */
export async function accessToken() {
  const s = load();
  if (!s) return null;
  if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
  refreshing ??= api('token?grant_type=refresh_token', { body: { refresh_token: s.refresh_token } })
    .then((json) => { save({ ...fromTokens(json), user: fromTokens(json).user || s.user }); return session.access_token; })
    .catch((e) => {
      // The refresh token was revoked (signed out elsewhere, account deleted): sign out here too.
      if (e.status === 400 || e.status === 401 || e.status === 403) save(null);
      return null;
    })
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function signOut() {
  const s = load();
  save(null);
  if (s) { try { await api('logout?scope=local', { token: s.access_token }); } catch { /* already invalid or offline */ } }
}

export const SUPABASE = { url: SUPABASE_URL, key: SUPABASE_KEY };
