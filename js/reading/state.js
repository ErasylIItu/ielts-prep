// Reading data layer: saved texts (offline), attempts, stats per question type, word lookup.
import { all, get, put, del, tx, uid } from '../db.js';
import { today } from '../dates.js';
import { ai, hashKey, lookupCards } from '../ai/gemini.js';
import { library } from '../data/wordlist.js';
import { findWord } from '../words.js';
import { readingSet, wordInContext, repairQuotes } from '../prompts.js';
import { findArticle, SITES, autoSite } from './wiki.js';
import { updateLog, logError } from '../log.js';
import { norm } from '../ui/exercise.js';

/** Stats keys: TFNG is split by the correct answer so "Not Given" accuracy is visible. */
export function statKey(q) {
  if (q.type === 'tfng') return q.answer === 'TRUE' ? 'tfng-true' : q.answer === 'FALSE' ? 'tfng-false' : 'tfng-ng';
  return q.type;
}
const ERROR_TYPE = { 'tfng-true': 'reading-tfng', 'tfng-false': 'reading-tfng', 'tfng-ng': 'reading-ng', mc: 'reading-mc', gap: 'reading-gap', heading: 'reading-heading' };

export const listTexts = async () => (await all('reading_texts')).sort((a, b) => b.createdAt - a.createdAt);
export const getText = (id) => get('reading_texts', id);
export const saveText = (t) => put('reading_texts', t);
export const deleteText = (id) => del('reading_texts', id);

/**
 * Ready texts from the bank (data/reading/<level>-<topic>.json, made by tools/build-reading.mjs):
 * one the student has not read yet, or null. No AI request and no Wikipedia search.
 */
async function fromBank({ level, topic, site, exclude }) {
  if (site === 'news') return null; // Wikinews: news should be fresh, always made live
  try {
    const res = await fetch(`data/reading/${level.toLowerCase()}-${encodeURIComponent(topic)}.json`);
    if (!res.ok) return null;
    const list = await res.json();
    const fresh = (Array.isArray(list) ? list : []).filter((x) => x.site === site && x.source?.title && !exclude.has(`${x.site}:${x.source.title}`));
    return fresh.length ? fresh[Math.floor(Math.random() * fresh.length)] : null;
  } catch { return null; } // no bank yet / offline: make the text live
}

/**
 * Number of the last change of options in the bank. Raise it (together with VERSION in sw.js) when answer
 * options of existing texts were rewritten: texts the students already have are then updated once, when opened.
 */
const BANK_REV = 2;

/**
 * A saved bank text gets the current options of its questions. Only the options and explanations change:
 * a question is matched by its text and right answer, so saved scores stay correct.
 * Offline or too slow → the text opens as it is and the update is tried again next time.
 */
export async function refreshOptions(text) {
  if (text.site === 'news' || (text.bankRev || 0) >= BANK_REV) return text;
  try {
    const url = `data/reading/${text.level.toLowerCase()}-${encodeURIComponent(text.topic)}.json`;
    const load = fetch(url, { cache: 'no-cache' }).then((r) => { if (r.ok) return r.json(); if (r.status === 404) return []; throw new Error(r.status); });
    const list = await Promise.race([load, new Promise((_, no) => { setTimeout(no, 4000, new Error('slow')); })]);
    const ready = list.find((x) => x.site === text.site && x.source?.title === text.source.title);
    const key = (q) => `${q.type}|${q.question}|${q.paragraph}|${q.answer}`;
    const now = new Map((ready?.questions || []).map((q) => [key(q), q]));
    const questions = text.questions.map((q) => {
      const n = now.get(key(q));
      return n ? { ...q, options: n.options, explanationRu: n.explanationRu, explanationKz: n.explanationKz } : q;
    });
    const next = { ...text, questions, bankRev: BANK_REV };
    await saveText(next);
    return next;
  } catch { return text; }
}

/** Take a ready text from the bank, or fetch an article and adapt it with AI. Saves it. onStatus(step, detail). */
export async function createText({ level, topic, site: chosen, onStatus }) {
  const site = chosen === 'auto' ? autoSite(level) : chosen;
  const texts = await listTexts();
  const exclude = new Set(texts.map((x) => `${x.site}:${x.source.title}`));
  let source, origWords, data;
  const ready = await fromBank({ level, topic, site, exclude });
  if (ready) {
    ({ source, origWords } = ready);
    data = ready;
  } else {
    const art = await findArticle({ site, topic, exclude, onStatus });
    onStatus?.('ai', art.title);
    data = await ai({
      section: 'reading',
      task: readingSet({ title: art.title, paragraphs: art.paragraphs, level, siteName: SITES[site].name }),
      cacheKey: `set:${site}:${hashKey(art.title)}:${level}`,
      share: true, // same article + level → same questions for everyone
      onStatus: (m) => onStatus?.('status', m),
    });
    repairQuotes(data); // proof quotes copied from the source article → the matching sentence of the passage
    source = { title: art.title, url: art.url, siteName: SITES[site].name, license: SITES[site].license, licenseUrl: SITES[site].licenseUrl };
    origWords = art.words;
  }
  const rec = {
    id: uid('r'),
    date: today(),
    createdAt: Date.now(),
    level, topic, site,
    source,
    origWords,
    cefr: data.cefr,
    title: data.title,
    paragraphs: data.paragraphs,
    questions: data.questions,
    attempts: 0, lastScore: null, lastAnswers: null,
    bankRev: BANK_REV,
  };
  await saveText(rec);
  return rec;
}

export function isRight(q, given) {
  if (given == null || given === '') return false;
  if (q.type === 'gap') return [q.answer, ...(q.accepted || [])].some((a) => norm(a) === norm(given));
  return given === q.answer;
}

/** Save an attempt, update the daily log, log mistakes. answers: array aligned with questions. */
export async function saveAttempt(text, answers) {
  const results = text.questions.map((q, i) => ({ i, key: statKey(q), correct: isRight(q, answers[i]), given: answers[i] ?? '' }));
  const correct = results.filter((r) => r.correct).length;
  await tx('reading_attempts', 'readwrite', (s) => { s.add({ textId: text.id, date: today(), ts: Date.now(), correct, total: results.length, results }); });
  text.attempts += 1;
  text.lastScore = { correct, total: results.length, date: today() };
  text.lastAnswers = answers;
  await saveText(text);
  await updateLog((l) => {
    l.readingDone = (l.readingDone || 0) + 1;
    l.readingAnswers = (l.readingAnswers || 0) + results.length;
    l.readingCorrect = (l.readingCorrect || 0) + correct;
  });
  for (const r of results) {
    if (!r.correct) await logError({ type: ERROR_TYPE[r.key], source: 'reading', detail: text.questions[r.i].question.slice(0, 140) });
  }
  return { results, correct, total: results.length };
}

/** Accuracy per question type over all attempts: { key: { c, n } } */
export async function readingStats() {
  const rows = await all('reading_attempts');
  const m = {};
  for (const a of rows) for (const r of a.results) {
    const s = (m[r.key] ||= { c: 0, n: 0 });
    s.n++; if (r.correct) s.c++;
  }
  return m;
}

// ---------- Tapped words ----------

let libKeys = null;
const inLibrary = (w) => (libKeys ||= new Set(library().map((x) => x.key))).has(w);

/** The tapped form and simple dictionary-form guesses ("studies" → "study", "increased" → "increase"). */
function formsOf(word) {
  const w = word.toLowerCase().replace(/’/g, "'").replace(/'s$/, '');
  const out = [w];
  const add = (x) => { if (x.length > 1 && !out.includes(x)) out.push(x); };
  if (w.endsWith('ies')) add(`${w.slice(0, -3)}y`);
  if (w.endsWith('ied')) add(`${w.slice(0, -3)}y`);
  if (w.endsWith('es')) add(w.slice(0, -2));
  if (w.endsWith('s') && !w.endsWith('ss')) add(w.slice(0, -1));
  if (w.endsWith('ed')) { add(w.slice(0, -1)); add(w.slice(0, -2)); if (/(.)\1ed$/.test(w)) add(w.slice(0, -3)); }
  if (w.endsWith('ing')) { add(w.slice(0, -3)); add(`${w.slice(0, -3)}e`); if (/(.)\1ing$/.test(w)) add(w.slice(0, -4)); }
  return out;
}

/**
 * General meaning without AI: the student's own word list, then the shared card of a library word
 * (the server has cards for the whole library). Returns null when neither has it.
 */
async function dictionaryMeaning(word) {
  const forms = formsOf(word);
  for (const f of forms) {
    const own = await findWord(f);
    if (own?.ru) return { lemma: own.word, pos: own.pos || '', cefr: own.cefr || '', ru: own.ru, kz: own.kz || '', noteRu: '', general: true };
  }
  const known = forms.filter(inLibrary);
  if (!known.length) return null;
  const cards = await lookupCards(known);
  for (const f of known) {
    const c = cards[f];
    if (c && typeof c.ru === 'string' && typeof c.kz === 'string') {
      return { lemma: c.word || f, pos: c.pos || '', cefr: c.cefr || '', ru: c.ru, kz: c.kz, noteRu: '', general: true };
    }
  }
  return null;
}

/**
 * Meaning of a tapped word. By default the general meaning from the dictionary (no AI request);
 * context: true (or a word the dictionary does not have) → the meaning in this sentence from the AI (cached).
 */
export async function lookupWord(word, sentence, { context = false } = {}) {
  if (!context) {
    const general = await dictionaryMeaning(word).catch(() => null);
    if (general) return general;
  }
  return ai({ section: 'reading', task: wordInContext(word, sentence), cacheKey: `ctx:${word.toLowerCase()}:${hashKey(sentence)}`, share: true });
}
