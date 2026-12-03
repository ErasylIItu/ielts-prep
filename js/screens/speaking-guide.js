// How to speak: answer formulas and rules for each part, Part 2 plans by card type, phrases by target band
// and everyday topic words (can be saved to Vocab). Everything is local data: no AI requests.
import { html, mount, header, ic } from '../ui/components.js';
import { SPEAK_LEVELS, SPEAK_LEVEL_NOTE, PART_TIPS, CARD_TYPES, SPEAK_THEMES, partPhrases, speakCollocations, guideLevel } from '../data/speaking-guide.js';
import { getTarget } from '../speaking/state.js';
import { levelSeg } from '../ui/essay-help.js';
import { addGuideWord } from './writing-guide.js';
import { t } from '../i18n.js';

const TABS = [['1', 'Part 1'], ['2', 'Part 2'], ['3', 'Part 3'], ['words', 'Topic words']];

export async function render(host, _p, query) {
  const root = document.createElement('div');
  host.replaceChildren(root);
  const st = {
    tab: TABS.some(([k]) => k === query?.tab) ? query.tab : '1',
    level: guideLevel(getTarget()),
    card: 'person',
    theme: SPEAK_THEMES[0],
  };

  const phrases = (part) => html`<div class="stack-s">${partPhrases(part, st.level).map((g) => html`<div>
    <p class="label">${g.stage}</p>
    <div class="chips wrap-chips">${g.items.map((p) => html`<span class="chip chip--phrase" lang="en">${p}</span>`)}</div></div>`)}</div>`;

  const partBlock = (part) => {
    const tip = PART_TIPS[part];
    return html`
      <div class="card stack-s">
        <p class="strong">${tip.title}</p>
        <p class="label">${t('Answer formula')}</p>
        <ol class="small plan-list">${tip.formula.map((x) => html`<li>${x}</li>`)}</ol>
        <p class="label mt-s">${t('Rules')}</p>
        <ul class="small">${tip.rules.map((x) => html`<li>${x}</li>`)}</ul>
        ${tip.example ? html`<div class="card card--flat stack-s mt-s" lang="en">
          <p class="small strong">${tip.example.q}</p><p class="serif small">${tip.example.a}</p></div>` : ''}
      </div>
      ${part === '2' ? html`<h2 class="section-title">${t('Plan by card type')}</h2>
        <div class="chips wrap-chips">${Object.entries(CARD_TYPES).map(([k, c]) => html`<button class="chip" data-card="${k}" aria-pressed="${k === st.card}">${c.title}</button>`)}</div>
        <div class="card stack-s mt-s">
          <ol class="small plan-list">${CARD_TYPES[st.card].steps.map((x) => html`<li>${x}</li>`)}</ol>
          <p class="label mt-s">${t('Describing words')}</p>
          <div class="chips wrap-chips">${CARD_TYPES[st.card].words[st.level].map((w) => html`<span class="chip chip--phrase" lang="en">${w}</span>`)}</div>
        </div>` : ''}
      <h2 class="section-title">${t('Phrases')}</h2>
      <div class="card">${phrases(Number(part))}</div>`;
  };

  const body = () => {
    if (st.tab !== 'words') return partBlock(st.tab);
    return html`
      <div class="chips wrap-chips" role="group" aria-label="${t('Theme')}">
        ${SPEAK_THEMES.map((th) => html`<button class="chip" data-theme-pick="${th}" aria-pressed="${th === st.theme}">${th}</button>`)}</div>
      <div class="card stack-s mt-s">${speakCollocations(st.theme, st.level).map((c) => html`<div class="row gap-s between colloc">
        <span class="strong" lang="en">${c.en}</span><span class="small muted grow">${c.ru}</span>
        <button type="button" class="icon-btn" data-add-word="${c.en}" data-ru="${c.ru}" aria-label="${t('Add to Vocab')}">${ic('plus', 18)}</button></div>`)}</div>
      <p class="hint">${t('"+" saves the phrase to Vocab for review.')}</p>`;
  };

  const draw = () => mount(root, html`
    ${header(t('How to speak'), { back: '#/speaking', subtitle: t('Formulas, plans and phrases by band') })}
    <div class="stack-s">
      <p class="label">${t('Target band')}</p>
      ${levelSeg(SPEAK_LEVELS, st.level)}
      <p class="small muted">${SPEAK_LEVEL_NOTE[st.level]}</p>
    </div>
    <div class="seg mt-m" role="tablist">${TABS.map(([k, name]) => html`<button role="tab" data-tab="${k}" aria-pressed="${k === st.tab}">${t(name)}</button>`)}</div>
    <div class="mt-m">${body()}</div>`);
  draw();

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-level], [data-tab], [data-card], [data-theme-pick], [data-add-word]');
    if (!b) return;
    if (b.dataset.addWord) { await addGuideWord(b.dataset.addWord, b.dataset.ru); return; }
    if (b.dataset.level) st.level = Number(b.dataset.level);
    if (b.dataset.tab) st.tab = b.dataset.tab;
    if (b.dataset.card) st.card = b.dataset.card;
    if (b.dataset.themePick) st.theme = b.dataset.themePick;
    draw();
  });
}
