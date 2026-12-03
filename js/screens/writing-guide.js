// How to write a Task 2 essay: plans for every essay type, phrases and linking words by target band,
// topic words (can be saved to Vocab). Everything is local data: no AI requests.
import { html, mount, header, toast } from '../ui/components.js';
import { ESSAY_GUIDE, GUIDE_LEVELS, GUIDE_THEMES, PHRASE_GROUPS } from '../data/essay-guide.js';
import { planBlock, phrasesBlock, linkersBlock, wordsBlock, levelSeg, levelNote, rulesBlock } from '../ui/essay-help.js';
import { loadPrefs, savePrefs } from './writing.js';
import { cardToWord, addWord } from '../words.js';
import { t } from '../i18n.js';

const TABS = [['types', 'Essay types'], ['phrases', 'Phrases'], ['linkers', 'Linking words'], ['words', 'Topic words']];

/** Save a topic phrase to Vocab without an AI request (word + translation). */
export async function addGuideWord(en, ru) {
  const r = await addWord(cardToWord({ word: en, ru, academic: true, note: t('From the Writing guide') }, 'guide'));
  toast(r.duplicate ? t('Already in Vocab') : t('Added to Vocab: {w}', { w: en }));
}

export async function render(host, _p, query) {
  const root = document.createElement('div');
  host.replaceChildren(root);
  const p = loadPrefs();
  const st = {
    tab: TABS.some(([k]) => k === query?.tab) ? query.tab : 'types',
    type: ESSAY_GUIDE[query?.type] ? query.type : p.type,
    variant: '',
    theme: GUIDE_THEMES.includes(p.theme) ? p.theme : 'Education',
  };

  const body = () => {
    const lv = p.level;
    if (st.tab === 'types') {
      return html`
        <div class="card stack-s"><p class="strong">${t('For every essay')}</p>${rulesBlock()}</div>
        <div class="chips wrap-chips mt-m" role="group" aria-label="${t('Essay type')}">
          ${Object.entries(ESSAY_GUIDE).map(([k, g]) => html`<button class="chip" data-type="${k}" aria-pressed="${k === st.type}">${g.title}</button>`)}</div>
        <div class="card mt-s">${planBlock(st.type, st.variant, lv)}</div>`;
    }
    if (st.tab === 'phrases') return html`<div class="card">${phrasesBlock(Object.keys(PHRASE_GROUPS), lv)}</div>`;
    if (st.tab === 'linkers') return html`<div class="card">${linkersBlock(lv)}</div>`;
    return html`
      <div class="chips wrap-chips" role="group" aria-label="${t('Theme')}">
        ${GUIDE_THEMES.map((th) => html`<button class="chip" data-theme-pick="${th}" aria-pressed="${th === st.theme}">${t(th)}</button>`)}</div>
      <div class="card mt-s">${wordsBlock(st.theme, lv, { add: true })}</div>
      <p class="hint">${t('"+" saves the phrase to Vocab for review.')}</p>`;
  };

  const draw = () => mount(root, html`
    ${header(t('How to write'), { back: '#/writing', subtitle: t('Task 2 · plans, phrases and words by band') })}
    <div class="stack-s">
      <p class="label">${t('Target band')}</p>
      ${levelSeg(GUIDE_LEVELS, p.level)}
      ${levelNote(p.level)}
    </div>
    <div class="seg mt-m" role="tablist">${TABS.map(([k, name]) => html`<button role="tab" data-tab="${k}" aria-pressed="${k === st.tab}">${t(name)}</button>`)}</div>
    <div class="mt-m">${body()}</div>`);
  draw();

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-level], [data-tab], [data-type], [data-variant], [data-theme-pick], [data-add-word]');
    if (!b) return;
    if (b.dataset.addWord) { await addGuideWord(b.dataset.addWord, b.dataset.ru); return; }
    if (b.dataset.level) { p.level = Number(b.dataset.level); savePrefs(p); }
    if (b.dataset.tab) st.tab = b.dataset.tab;
    if (b.dataset.type) { st.type = b.dataset.type; st.variant = ''; }
    if (b.dataset.variant) st.variant = b.dataset.variant;
    if (b.dataset.themePick) st.theme = b.dataset.themePick;
    draw();
  });
}
