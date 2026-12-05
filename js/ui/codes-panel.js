// Settings blocks for personal access codes:
//  - a student sees whether AI is on for their account and can activate a code;
//  - the owner creates codes, copies them, sees who activated each one and can switch a code off.
import { html, mount, ic, toast, confirmDialog, openSheet } from './components.js';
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
  const who = c.email ? ` · ${c.email}` : '';
  if (c.disabled) return ['off', t('switched off') + who];
  if (c.expires && c.expires <= Date.now()) return ['off', t('expired') + who];
  if (c.email) return ['used', c.email];
  return ['free', t('free')];
}

/** Owner: create and manage codes. Compact rows, search, 10 at a time; actions in a small sheet. */
const PAGE = 10;
const periodText = (c) => (c.days
  ? (c.expires ? t('until {d}', { d: fmtDate(c.expires) })
    : c.days % 30 && c.days !== monthDays(Math.round(c.days / 30.44)) ? t('{n} days after activation', { n: c.days }) : t('{n} mo after activation', { n: Math.round(c.days / 30.44) }))
  : t('no expiry'));

export function drawCodes(el) {
  let codes = null;
  let filter = 'all';
  let query = '';
  let shown = PAGE;
  let formOpen = false;
  let fresh = new Set(); // just created: highlighted and listed first
  let months = 1; // access period of new codes, from activation (0 = no limit)

  const row = (c) => {
    const [st, label] = codeState(c);
    return html`<div class="code-row${fresh.has(c.code) ? ' is-fresh' : ''}">
      <span class="strong code-row__code" style="${mono}">${showCode(c.code)}</span>
      <div class="code-row__info">
        <p class="small" style="${st === 'off' ? 'color:var(--danger)' : st === 'used' ? 'color:var(--success)' : ''}">${st === 'free' ? html`<span class="muted">${label}</span>` : label}${st === 'used' ? html`<span class="muted"> · ${t('today {u}', { u: c.used || 0 })}</span>` : ''}</p>
        <p class="xsmall muted">${[c.note, periodText(c)].filter(Boolean).join(' · ')}</p>
      </div>
      <button type="button" class="icon-btn" data-copy="${c.code}" aria-label="${t('Copy')}">${ic('copy', 18)}</button>
      <button type="button" class="icon-btn" data-menu="${c.code}" aria-label="${t('Actions')}">${ic('more', 18)}</button>
    </div>`;
  };

  const matches = (c) => {
    if (filter !== 'all' && codeState(c)[0] !== filter) return false;
    const q = query.trim().toLowerCase().replace(/-/g, '');
    if (!q) return true;
    return [c.code, c.email, c.note].some((x) => String(x || '').toLowerCase().replace(/-/g, '').includes(q));
  };
  const ordered = () => [...(codes || [])].sort((a, b) => (fresh.has(b.code) - fresh.has(a.code)) || (b.redeemed || 0) - (a.redeemed || 0) || b.created - a.created);
  const count = (k) => (codes || []).filter((c) => codeState(c)[0] === k).length;

  const formBlock = () => (formOpen ? html`
    <form class="card stack-s" data-create>
      <div class="row between"><p class="strong">${t('New codes')}</p>
        <button type="button" class="icon-btn" data-form-close aria-label="${t('Close')}">${ic('x', 18)}</button></div>
      <p class="small muted">${t('Each code works for one account only. Send one code to one student: after they activate it, nobody else can use it.')}</p>
      <div class="grid-2 codes-form">
        <label class="field"><span class="label">${t('How many codes')}</span>
          <input class="input" name="count" type="number" inputmode="numeric" min="1" max="50" value="1"></label>
        <label class="field"><span class="label">${t('Note (who it is for)')}</span>
          <input class="input" name="note" maxlength="60" autocomplete="off" placeholder="${t('e.g. Aru, group 2')}"></label>
      </div>
      <div class="field">
        <p class="label">${t('Access period')}</p>
        <div class="chips wrap-chips" role="group" aria-label="${t('Access period')}">
          ${MONTHS.map((m) => html`<button type="button" class="chip" data-months="${m}" aria-pressed="${m === months}">${m ? t('{n} mo', { n: m }) : t('No limit')}</button>`)}
        </div>
        <p class="hint">${t('Counted from the day the student enters the code.')}</p>
      </div>
      <button class="btn btn--primary btn--sm" type="submit">${ic('plus', 18)} ${t('Create codes')}</button>
    </form>`
    : html`<button type="button" class="btn btn--primary btn--sm" data-form-open>${ic('plus', 18)} ${t('Create codes')}</button>`);

  const listBlock = () => {
    if (codes === null) return html`<p class="small muted">${t('Loading…')}</p>`;
    const list = ordered().filter(matches);
    return html`
      <div class="chips wrap-chips" role="group" aria-label="${t('Show')}">
        ${[['all', t('All') + ` ${codes.length}`], ['free', t('Free') + ` ${count('free')}`], ['used', t('Used') + ` ${count('used')}`], ['off', t('Off') + ` ${count('off')}`]]
          .map(([k, l]) => html`<button type="button" class="chip" data-filter="${k}" aria-pressed="${k === filter}">${l}</button>`)}
      </div>
      ${count('free') ? html`<button type="button" class="link-btn" data-copy-free>${ic('copy', 14)} ${t('Copy free codes')}</button>` : ''}
      <div>${list.length ? list.slice(0, shown).map(row) : html`<p class="small muted">${codes.length ? t('Nothing found.') : t('No codes yet.')}</p>`}</div>
      ${list.length > shown ? html`<button type="button" class="btn btn--ghost btn--sm btn--block" data-more>${t('Show more ({n})', { n: list.length - shown })}</button>` : ''}`;
  };

  // iOS Safari sometimes leaves the part of the scroller below a changed block blank until the next scroll:
  // a 1px scroll there and back makes it paint again.
  const repaint = () => requestAnimationFrame(() => {
    const v = el.closest('.view');
    if (!v) return;
    const y = v.scrollTop;
    v.scrollTop = y + 1;
    v.scrollTop = y;
  });

  // The search field stays in place while typing; only the list under it is redrawn.
  const drawList = () => { const box = el.querySelector('[data-list]'); if (box) { mount(box, listBlock()); repaint(); } };
  const draw = () => {
    mount(el, html`
      <h2 class="section-title">${t('Access codes')}</h2>
      <div data-form>${formBlock()}</div>
      <div class="card stack-s mt-s">
        <input class="input" type="search" data-search value="${query}" autocomplete="off" placeholder="${t('Find by email, note or code')}" aria-label="${t('Find by email, note or code')}">
        <div class="stack-s" data-list>${listBlock()}</div>
      </div>`);
  };
  const drawForm = () => {
    mount(el.querySelector('[data-form]'), formBlock());
    repaint();
    if (formOpen) el.querySelector('[data-create] [name="note"]')?.focus();
  };

  const load = async () => {
    try { codes = (await codesCall('/v1/codes/list')).codes || []; } catch (e) { codes = []; toast(e.message, { type: 'error' }); }
    if (!codes.length) formOpen = true; // nothing yet: start with the form
    if (el.isConnected) { drawList(); drawForm(); }
  };

  const copy = async (text, msg) => {
    try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast(text, { timeout: 8000 }); }
  };

  /**
   * New codes in a small sheet. Copying must happen right in a tap (iPhone refuses it after a server reply),
   * so the sheet has its own Copy and Share buttons.
   */
  const showCreated = (list) => {
    const text = list.map(showCode).join('\n');
    const sheet = openSheet(html`<div class="stack">
      <div class="row between"><p class="strong">${list.length === 1 ? t('Code created') : t('{n} codes created', { n: list.length })}</p>
        <button type="button" class="icon-btn" data-close aria-label="${t('Close')}">${ic('x', 20)}</button></div>
      <div class="card card--flat stack-s">${list.map((c) => html`<p class="strong" style="${mono};font-size:1.15em">${showCode(c)}</p>`)}</div>
      <button type="button" class="btn btn--primary btn--block" data-act="copy">${ic('copy', 18)} ${t('Copy')}</button>
      ${navigator.share ? html`<button type="button" class="btn btn--ghost btn--block" data-act="share">${t('Send…')}</button>` : ''}
    </div>`, { label: t('Code created') });
    sheet.el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-close], [data-act]');
      if (!b) return;
      if (b.hasAttribute('data-close')) { sheet.close(); return; }
      if (b.dataset.act === 'copy') { await copy(text, list.length === 1 ? t('Copied: {c}', { c: text }) : t('{n} codes copied', { n: list.length })); sheet.close(); return; }
      try { await navigator.share({ text }); sheet.close(); } catch { /* the share sheet was closed */ }
    });
  };

  /** Switch off / on or delete one code: a small sheet instead of buttons on every row. */
  const openMenu = (code) => {
    const c = codes.find((x) => x.code === code);
    if (!c) return;
    const [st, label] = codeState(c);
    const sheet = openSheet(html`<div class="stack">
      <div class="row between"><p class="strong" style="${mono}">${showCode(c.code)}</p>
        <button type="button" class="icon-btn" data-close aria-label="${t('Close')}">${ic('x', 20)}</button></div>
      <p class="small">${label}${st === 'used' ? ` · ${t('today {u}', { u: c.used || 0 })}` : ''}</p>
      <p class="small muted">${[c.note, periodText(c)].filter(Boolean).join(' · ')}</p>
      <button type="button" class="btn btn--ghost btn--block" data-act="copy">${ic('copy', 18)} ${t('Copy')}</button>
      <button type="button" class="btn btn--ghost btn--block" data-act="toggle">${c.disabled ? t('Switch on') : t('Switch off')}</button>
      <button type="button" class="btn btn--ghost btn--block" data-act="remove" style="color:var(--danger)">${ic('trash', 18)} ${t('Delete')}</button>
    </div>`, { label: showCode(c.code) });
    sheet.el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-close], [data-act]');
      if (!b) return;
      if (b.hasAttribute('data-close')) { sheet.close(); return; }
      const act = b.dataset.act;
      if (act === 'copy') { sheet.close(); await copy(showCode(c.code), t('Copied: {c}', { c: showCode(c.code) })); return; }
      try {
        if (act === 'toggle') {
          sheet.close();
          await codesCall('/v1/codes/update', { code: c.code, disabled: !c.disabled });
        } else {
          sheet.close();
          const ok = await confirmDialog(c.email ? t('{e} will lose AI access. Delete code {c}?', { e: c.email, c: showCode(c.code) }) : t('Delete code {c}?', { c: showCode(c.code) }),
            { title: t('Delete code'), ok: t('Delete'), danger: true });
          if (!ok) return;
          await codesCall('/v1/codes/update', { code: c.code, remove: true });
        }
        await load();
      } catch (err) { toast(err.message, { type: 'error' }); }
    });
  };

  el.addEventListener('input', (e) => {
    if (!e.target.matches('[data-search]')) return;
    query = e.target.value;
    shown = PAGE;
    drawList();
  });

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
      query = '';
      const search = el.querySelector('[data-search]');
      if (search) search.value = '';
      formOpen = false;
      await load();
      showCreated(r.codes);
    } catch (err) { toast(err.message, { type: 'error' }); btn.disabled = false; }
  });

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy], [data-menu], [data-filter], [data-copy-free], [data-months], [data-more], [data-form-open], [data-form-close]');
    if (!b) return;
    if (b.dataset.months !== undefined) {
      months = Number(b.dataset.months);
      el.querySelectorAll('[data-months]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.months) === months)));
      return;
    }
    if (b.hasAttribute('data-form-open') || b.hasAttribute('data-form-close')) { formOpen = b.hasAttribute('data-form-open'); drawForm(); return; }
    if (b.dataset.filter) { filter = b.dataset.filter; shown = PAGE; drawList(); return; }
    if (b.hasAttribute('data-more')) { shown += PAGE * 2; drawList(); return; }
    if (b.dataset.menu) { openMenu(b.dataset.menu); return; }
    if (b.dataset.copy) { await copy(showCode(b.dataset.copy), t('Copied: {c}', { c: showCode(b.dataset.copy) })); return; }
    if (b.hasAttribute('data-copy-free')) {
      const free = codes.filter((c) => codeState(c)[0] === 'free').map((c) => showCode(c.code));
      await copy(free.join('\n'), t('{n} codes copied', { n: free.length }));
    }
  });

  draw();
  load();
}
