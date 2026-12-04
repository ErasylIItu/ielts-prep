// Settings blocks for personal access codes:
//  - a student sees whether AI is on for their account and can activate a code;
//  - the owner creates codes, copies them, sees who activated each one and can switch a code off.
import { html, mount, ic, toast, confirmDialog } from './components.js';
import { currentUser } from '../auth.js';
import { myAccess, codesCall, codeForm, redeemCode, showCode } from './access-code.js';
import { t, locale } from '../i18n.js';

const fmtDate = (ms) => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
const MONTHS = [1, 2, 3, 6, 12, 0];
const monthDays = (m) => Math.round(m * 30.44); // 1 month ≈ 30 days, 12 months = 365 days
const mono = 'font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.04em';

/** Student: AI access of this account. */
export async function drawAccess(el) {
  const head = html`<h2 class="section-title">${t('AI access')}</h2>`;
  if (!currentUser()) {
    mount(el, html`${head}<div class="card stack-s">
      <p class="small">${t('AI works with a personal code from the site owner. Sign in with Google above, then enter the code here.')}</p></div>`);
    return;
  }
  mount(el, html`${head}<div class="card"><p class="small muted">${t('Checking…')}</p></div>`);
  const a = await myAccess();
  if (!el.isConnected) return;
  if (!a) {
    mount(el, html`${head}<div class="card"><p class="small muted">${t('Could not check AI access now. Check your connection.')}</p></div>`);
    return;
  }
  if (!a.required && !a.access) { mount(el, ''); return; }
  if (a.access) {
    mount(el, html`${head}<div class="card stack-s">
      <p class="row gap-s strong" style="color:var(--success)">${ic('check', 18)}<span>${t('AI is on for this account')}</span></p>
      ${a.code ? html`<p class="small">${t('Code')}: <span style="${mono}">${showCode(a.code)}</span></p>` : ''}
      <p class="small muted">${a.limit ? t('Today: {u} of {l} AI requests', { u: a.used, l: a.limit }) : t('Today: {u} AI requests', { u: a.used })}
        ${a.expires ? ' · ' + t('valid until {d}', { d: fmtDate(a.expires) }) : ''}</p>
    </div>`);
    return;
  }
  mount(el, html`${head}<div class="card stack-s">
    <p class="small">${t('Enter the personal code from the site owner. It is tied to your account: once is enough, AI then works on all your devices.')}</p>
    ${codeForm()}</div>`);
  el.querySelector('[data-code-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('[type="submit"]');
    btn.disabled = true;
    if (await redeemCode(e.target.code.value)) drawAccess(el); else btn.disabled = false;
  });
}

function codeState(c) {
  if (c.disabled) return ['off', t('switched off')];
  if (c.expires && c.expires <= Date.now()) return ['off', t('expired')];
  if (c.email) return ['used', c.email];
  return ['free', t('free')];
}

/** Owner: create and manage codes. */
export function drawCodes(el) {
  let codes = null;
  let filter = 'all';
  let fresh = new Set(); // just created: highlighted
  let months = 1; // access period of new codes, from activation (0 = no limit)

  const row = (c) => {
    const [st, label] = codeState(c);
    return html`<div class="stack-s colloc" style="padding:10px 0;border-bottom:1px solid var(--line, rgba(0,0,0,.08))${fresh.has(c.code) ? ';background:var(--accent-soft, rgba(80,80,200,.06))' : ''}">
      <div class="row gap-s between">
        <span class="strong" style="${mono}">${showCode(c.code)}</span>
        <span class="row gap-s">
          <button type="button" class="icon-btn" data-copy="${c.code}" aria-label="${t('Copy')}">${ic('copy', 18)}</button>
          <button type="button" class="btn btn--ghost btn--sm" data-toggle="${c.code}" data-off="${c.disabled ? '0' : '1'}">${c.disabled ? t('Switch on') : t('Switch off')}</button>
          <button type="button" class="icon-btn" data-remove="${c.code}" aria-label="${t('Delete')}">${ic('trash', 18)}</button>
        </span>
      </div>
      <p class="small ${st === 'free' ? 'muted' : ''}" style="${st === 'off' ? 'color:var(--danger)' : st === 'used' ? 'color:var(--success)' : ''}">${label}
        ${st === 'used' ? html`<span class="muted"> · ${t('today {u}', { u: c.used || 0 })}</span>` : ''}</p>
      <p class="xsmall muted">${[
        c.note,
        c.days ? (c.expires ? t('until {d}', { d: fmtDate(c.expires) }) : (c.days % 30 && c.days !== monthDays(Math.round(c.days / 30.44)) ? t('{n} days after activation', { n: c.days }) : t('{n} mo after activation', { n: Math.round(c.days / 30.44) }))) : t('no expiry'),
      ].filter(Boolean).join(' · ')}</p>
    </div>`;
  };

  const visible = () => (codes || []).filter((c) => filter === 'all' || codeState(c)[0] === filter);
  const count = (k) => (codes || []).filter((c) => codeState(c)[0] === k).length;

  const draw = () => mount(el, html`
    <h2 class="section-title">${t('Access codes')}</h2>
    <form class="card stack-s" data-create>
      <p class="small muted">${t('Each code works for one account only. Send one code to one student: after they activate it, nobody else can use it.')}</p>
      <div class="grid-2 codes-form">
        <label class="field"><span class="label">${t('How many codes')}</span>
          <input class="input" name="count" type="number" inputmode="numeric" min="1" max="50" value="1"></label>
        <label class="field"><span class="label">${t('Note (who it is for)')}</span>
          <input class="input" name="note" maxlength="60" autocomplete="off" placeholder="${t('e.g. Aru, group 2')}"></label>
      </div>
      <div class="field">
        <p class="label">${t('Access period')}</p>
        <div class="seg" role="group" aria-label="${t('Access period')}">
          ${MONTHS.map((m) => html`<button type="button" data-months="${m}" aria-pressed="${m === months}">${m ? t('{n} mo', { n: m }) : t('No limit')}</button>`)}
        </div>
        <p class="hint">${t('Counted from the day the student enters the code.')}</p>
      </div>
      <button class="btn btn--primary btn--sm" type="submit">${ic('plus', 18)} ${t('Create codes')}</button>
    </form>
    <div class="card stack-s mt-s">
      ${codes === null ? html`<p class="small muted">${t('Loading…')}</p>` : html`
        <div class="row between wrap gap-s">
          <div class="chips wrap-chips" role="group" aria-label="${t('Show')}">
            ${[['all', t('All') + ` ${codes.length}`], ['free', t('Free') + ` ${count('free')}`], ['used', t('Used') + ` ${count('used')}`], ['off', t('Off') + ` ${count('off')}`]]
              .map(([k, l]) => html`<button type="button" class="chip" data-filter="${k}" aria-pressed="${k === filter}">${l}</button>`)}
          </div>
          ${count('free') ? html`<button type="button" class="link-btn" data-copy-free>${ic('copy', 14)} ${t('Copy free codes')}</button>` : ''}
        </div>
        ${visible().length ? visible().map(row) : html`<p class="small muted">${t('No codes yet.')}</p>`}`}
    </div>`);

  const load = async () => {
    try { codes = (await codesCall('/v1/codes/list')).codes || []; } catch (e) { codes = []; toast(e.message, { type: 'error' }); }
    if (el.isConnected) draw();
  };

  const copy = async (text, msg) => {
    try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast(text, { timeout: 8000 }); }
  };

  el.addEventListener('submit', async (e) => {
    if (!e.target.matches('[data-create]')) return;
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      const r = await codesCall('/v1/codes/create', { count: f.count.value, days: monthDays(months), note: f.note.value });
      fresh = new Set(r.codes);
      filter = 'all';
      await load();
      await copy(r.codes.map(showCode).join('\n'), r.codes.length === 1 ? t('Code created and copied') : t('{n} codes created and copied', { n: r.codes.length }));
    } catch (err) { toast(err.message, { type: 'error' }); btn.disabled = false; }
  });

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy], [data-toggle], [data-remove], [data-filter], [data-copy-free], [data-months]');
    if (!b) return;
    if (b.dataset.months !== undefined) {
      months = Number(b.dataset.months);
      el.querySelectorAll('[data-months]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.months) === months)));
      return;
    }
    if (b.dataset.filter) { filter = b.dataset.filter; draw(); return; }
    if (b.dataset.copy) { await copy(showCode(b.dataset.copy), t('Copied: {c}', { c: showCode(b.dataset.copy) })); return; }
    if (b.hasAttribute('data-copy-free')) {
      const free = codes.filter((c) => codeState(c)[0] === 'free').map((c) => showCode(c.code));
      await copy(free.join('\n'), t('{n} codes copied', { n: free.length }));
      return;
    }
    try {
      if (b.dataset.toggle) {
        await codesCall('/v1/codes/update', { code: b.dataset.toggle, disabled: b.dataset.off === '1' });
      } else if (b.dataset.remove) {
        const c = codes.find((x) => x.code === b.dataset.remove);
        const ok = await confirmDialog(c?.email ? t('{e} will lose AI access. Delete code {c}?', { e: c.email, c: showCode(c.code) }) : t('Delete code {c}?', { c: showCode(b.dataset.remove) }),
          { title: t('Delete code'), ok: t('Delete'), danger: true });
        if (!ok) return;
        await codesCall('/v1/codes/update', { code: b.dataset.remove, remove: true });
      }
      await load();
    } catch (err) { toast(err.message, { type: 'error' }); }
  });

  draw();
  load();
}
