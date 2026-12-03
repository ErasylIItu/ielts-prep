// Access code for the AI server: the owner sets one code on the server (ACCESS_CODE secret),
// and everyone who knows it enters it once per device. Checking a code costs no AI request.
import { html, ic, openSheet, toast } from './components.js';
import { getProxyUrl, getAccessCode, setAccessCode } from '../settings.js';
import { t } from '../i18n.js';

/** Does the AI server ask for a code? null when it cannot be reached. */
export async function serverNeedsCode() {
  const url = getProxyUrl();
  if (!url) return false;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(`${url}/health`, { signal: ctl.signal });
    clearTimeout(timer);
    return !!(await r.json()).accessCode;
  } catch { return null; }
}

/** true = the server accepts this code, false = wrong code, null = could not check (offline). */
export async function checkCode(code) {
  const url = getProxyUrl();
  if (!url) return null;
  try {
    const r = await fetch(`${url}/v1/cards/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-access-code': code },
      body: JSON.stringify({ words: [] }),
    });
    if (r.status === 403) return false;
    return r.ok ? true : null;
  } catch { return null; }
}

/** Check and save a code; shows the result. Returns true when saved. */
export async function saveCode(code) {
  code = String(code || '').trim();
  if (!code) { setAccessCode(''); toast(t('Access code removed')); return true; }
  const ok = await checkCode(code);
  if (ok === false) { toast(t('Wrong access code'), { type: 'error' }); return false; }
  setAccessCode(code);
  toast(ok ? t('Access code saved — AI works') : t('Access code saved (could not check it now)'));
  return true;
}

/** A small sheet asking for the code. Resolves true when a working code was saved. */
export function askAccessCode() {
  const sheet = openSheet(html`
    <form class="stack" data-code-form>
      <div class="row between"><p class="strong">${t('Access code')}</p>
        <button type="button" class="icon-btn" data-close aria-label="${t('Close')}">${ic('x', 20)}</button></div>
      <p class="small muted">${t('AI on this site works with an access code. Ask the site owner for it and enter it once on this device.')}</p>
      <input class="input" name="code" autocomplete="off" autocapitalize="off" spellcheck="false" value="${getAccessCode()}" placeholder="${t('Access code')}" required>
      <button class="btn btn--primary btn--block" type="submit">${t('Save')}</button>
    </form>`, { label: t('Access code') });
  let saved = false;
  const form = sheet.el.querySelector('[data-code-form]');
  sheet.el.querySelector('[data-close]').addEventListener('click', () => sheet.close(false));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    if (await saveCode(form.code.value)) { saved = true; sheet.close(true); } else btn.disabled = false;
  });
  setTimeout(() => form.code.focus(), 50);
  return sheet.closed.then(() => saved);
}
