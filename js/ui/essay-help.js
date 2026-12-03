// Shared "how to write" blocks: essay plans, phrases, linking words and topic words by target band.
// Used by the How-to-write guide, the guided essay editor and the Help sheet of the exam editor.
import { html, ic } from './components.js';
import {
  ESSAY_GUIDE, PHRASES, PHRASE_GROUPS, LINKERS, LEVEL_NOTE, PART_TITLE, PART_WORDS, GENERAL_RULES,
  variantsFor, findVariant, collocations,
} from '../data/essay-guide.js';

/** Level picker: buttons with data-level. */
export const levelSeg = (levels, level) => html`<div class="seg" role="group" aria-label="Band">
  ${levels.map((b) => html`<button type="button" data-level="${b}" aria-pressed="${b === level}">${b}</button>`)}</div>`;

/** Variant chips for a type (only when there is a choice). */
export function variantChips(type, level, variantId) {
  const list = variantsFor(type, level);
  if (list.length < 2) return '';
  return html`<div class="chips wrap-chips" role="group" aria-label="Plan">
    ${list.map((v) => html`<button type="button" class="chip" data-variant="${v.id}" aria-pressed="${v.id === variantId}">${v.title}</button>`)}</div>`;
}

/** Full plan of an essay type: how to spot it, variant note, paragraphs, typical mistakes. */
export function planBlock(type, variantId, level, { chooser = true } = {}) {
  const g = ESSAY_GUIDE[type];
  if (!g) return '';
  const v = findVariant(type, variantId);
  return html`<div class="stack-s">
    <p class="small muted">${g.howRu}</p>
    ${chooser ? variantChips(type, level, v.id) : ''}
    <p class="small focus-note">${v.noteRu}</p>
    <ol class="plan-list">
      ${v.parts.map((part) => html`<li><p class="strong">${PART_TITLE[part.key]} <span class="small muted">· ${PART_WORDS[part.key]}</span></p>
        <ul class="small">${part.steps.map((s) => html`<li>${s}</li>`)}</ul></li>`)}
    </ol>
    <details><summary class="link-btn">${ic('alert', 14)} Частые ошибки</summary>
      <ul class="small mt-s">${g.mistakesRu.map((m) => html`<li>${m}</li>`)}</ul></details>
  </div>`;
}

export const rulesBlock = () => html`<ul class="small">${GENERAL_RULES.map((r) => html`<li>${r}</li>`)}</ul>`;
export const levelNote = (level) => html`<p class="small muted">${LEVEL_NOTE[level]}</p>`;

/** Phrase chips of some groups. With insert: chips carry data-insert (the editor puts them into the text). */
export function phrasesBlock(groups, level, { insert = false } = {}) {
  return html`<div class="stack-s">${groups.map((gk) => {
    const list = PHRASES[gk]?.[level] || [];
    if (!list.length) return '';
    return html`<div><p class="label">${PHRASE_GROUPS[gk]}</p>
      <div class="chips wrap-chips">${list.map((ph) => (insert
        ? html`<button type="button" class="chip chip--phrase" data-insert="${ph}" lang="en">${ph}</button>`
        : html`<span class="chip chip--phrase" lang="en">${ph}</span>`))}</div></div>`;
  })}</div>`;
}

export function linkersBlock(level, { insert = false } = {}) {
  return html`<div class="stack-s">${(LINKERS[level] || []).map(([name, words]) => html`<div><p class="label">${name}</p>
    <div class="chips wrap-chips">${words.map((w) => (insert
      ? html`<button type="button" class="chip chip--phrase" data-insert="${w}" lang="en">${w}</button>`
      : html`<span class="chip chip--phrase" lang="en">${w}</span>`))}</div></div>`)}</div>`;
}

/** Topic words. insert → tap puts it into the text; add → a "+" button with data-add-word (save to Vocab). */
export function wordsBlock(theme, level, { insert = false, add = false } = {}) {
  const list = collocations(theme, level);
  if (!list.length) return html`<p class="small muted">Для своей темы слов нет — выберите тему из списка в справочнике.</p>`;
  return html`<div class="stack-s">${list.map((c) => html`<div class="row gap-s between colloc">
    ${insert ? html`<button type="button" class="chip chip--phrase" data-insert="${c.en}" lang="en">${c.en}</button>` : html`<span class="strong" lang="en">${c.en}</span>`}
    <span class="small muted grow">${c.ru}</span>
    ${add ? html`<button type="button" class="icon-btn" data-add-word="${c.en}" data-ru="${c.ru}" aria-label="Добавить в слова">${ic('plus', 18)}</button>` : ''}
  </div>`)}</div>`;
}
