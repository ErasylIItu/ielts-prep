// Personal access codes: the owner creates codes in Settings, a student activates one with their account.
// One code works for one account only; after that AI works on every device where the student is signed in.
// Everything here talks to the AI server (/v1/access/*, /v1/codes/*) with the Supabase sign-in token.
import { html, ic, openSheet, toast } from './components.js';
import { getProxyUrl } from '../settings.js';
import { accessToken, currentUser, signInWithGoogle, accountsEnabled } from '../auth.js';
import { t } from '../i18n.js';

/** KQ7M2XPA → KQ7M-2XPA (easier to read and dictate). */
export const showCode = (c) => (c && c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c || '');

/** POST to the AI server as the signed-in account. Returns the JSON, or throws Error(message). */
export async function codesCall(path, body = {}) {
  const url = getProxyUrl();
  const tok = await accessToken();
  if (!url || !tok) throw new Error(t('Sign in first'));
  let r;
  try {
    r = await fetch(`${url}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-token': tok },
      body: JSON.stringify(body),
    });
  } catch { throw new Error(t('Could not reach the AI server. Check your connection.')); }
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(json?.error?.message || `HTTP ${r.status}`);
  return json;
}

/** This account's AI access: { access, owner, code, limit, used, expires, required } or null (signed out / offline). */
export async function myAccess() {
  if (!currentUser()) return null;
  try { return await codesCall('/v1/access/me'); } catch { return null; }
}

const REASON = {
  'not-found': 'No such code. Check the letters and numbers.',
  used: 'This code is already used by another account.',
  disabled: 'This code was switched off by the site owner.',
  expired: 'This code has expired.',
};

/** Activate a code for the signed-in account. Shows the result; returns true on success. */
export async function redeemCode(code) {
  try {
    const r = await codesCall('/v1/access/redeem', { code });
    if (!r.ok) { toast(t(REASON[r.reason] || 'Could not activate the code.'), { type: 'error', timeout: 5000 }); return false; }
    toast(t('Code activated — AI works on every device with this account'));
    return true;
  } catch (e) {
    toast(e.message, { type: 'error', timeout: 5000 });
    return false;
  }
}

/** Code form (also used inside Settings). The submit handler is wired by the caller or by askAccessCode. */
export const codeForm = () => html`
  <form class="stack-s" data-code-form>
    <div class="row gap-s">
      <input class="input grow" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12"
        placeholder="XXXX-XXXX" aria-label="${t('Access code')}" required style="text-transform:uppercase;letter-spacing:.08em">
      <button class="btn btn--primary btn--sm" type="submit">${t('Activate')}</button>
    </div>
  </form>`;

/** A sheet: sign in first if needed, then enter the code. Resolves true when AI is now available. */
export function askAccessCode() {
  const signedIn = !!currentUser();
  const sheet = openSheet(html`
    <div class="stack">
      <div class="row between"><p class="strong">${t('Access code')}</p>
        <button type="button" class="icon-btn" data-close aria-label="${t('Close')}">${ic('x', 20)}</button></div>
      <p class="small muted">${t('AI on this site works with a personal code from the site owner. The code is tied to your account: enter it once and AI works on all your devices.')}</p>
      ${signedIn ? codeForm() : html`
        <p class="small">${t('First sign in with Google — the code will be tied to this account.')}</p>
        ${accountsEnabled() ? html`<button class="btn btn--primary btn--block" type="button" data-google>${t('Sign in with Google')}</button>` : ''}`}
    </div>`, { label: t('Access code') });
  let saved = false;
  sheet.el.querySelector('[data-close]').addEventListener('click', () => sheet.close(false));
  sheet.el.querySelector('[data-google]')?.addEventListener('click', () => signInWithGoogle());
  const form = sheet.el.querySelector('[data-code-form]');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    if (await redeemCode(form.code.value)) { saved = true; sheet.close(true); } else btn.disabled = false;
  });
  setTimeout(() => form?.code.focus(), 50);
  return sheet.closed.then(() => saved);
}
