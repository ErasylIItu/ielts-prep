// Fills the AI server's shared cache (D1) in advance, so students get ready answers instead of
// waiting for Gemini, and the shared daily quota is not spent on the same lesson 150 times.
// It sends exactly the requests the app sends (same prompts from js/prompts.js), so the app finds them.
//
//   node tools/warm-cache.mjs                  # everything (resumes: what is already cached is skipped)
//   node tools/warm-cache.mjs --only cards     # cards | lessons | topicbank | speakbank (files in data/) | topics | speaking (old: server cache)
//   node tools/warm-cache.mjs --dry            # word cards: only count what is missing (no Gemini requests)
//   node tools/warm-cache.mjs --limit 200      # stop after 200 Gemini requests (spread the work over days)
//
// Options: --model <name> (default: the app's default)  --pause <seconds between Gemini requests, default 5>
// Access code (only if the server has one): $env:IELTS_ACCESS_CODE = "..."
// When Google's daily quota is used up the script stops; run it again tomorrow and it continues.
//
// About 1 200 Gemini requests in total: ~600 for word cards, 128 lessons, 300 essay topic sets, 142 Speaking helpers.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { load, opt, flag, sleep, send, headers, header, stats, root, SERVER, MODEL, Stop } from './ai-server.mjs';

const P = await load('prompts.js');
const { library } = await load('data/wordlist.js');
const { CATALOG } = await load('grammar-topics.js');
const { PART1_TOPICS, PART23_TOPICS } = await load('data/speaking-topics.js');
const TARGETS = [5.5, 6, 6.5, 7, 7.5, 8, 8.5]; // = TARGETS in js/speaking/state.js (that module needs a browser)
const THEMES = ['Education', 'Technology', 'Environment', 'Health', 'Work', 'Society', 'Government', 'Crime', 'Media', 'Globalisation', 'Culture', 'Cities']; // = js/screens/writing.js

const ONLY = new Set(opt('only', 'cards,lessons,topicbank,speakbank').split(',').map((s) => s.trim()));
const DRY = flag('dry');
const normWord = (w) => String(w || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** A shared answer ("x-share: gen"): make sure the server keeps at least `want` versions of it. */
async function ensureGen(label, task, { variants = 1, want = 1 } = {}) {
  const base = { 'x-share': 'gen' };
  if (variants > 1) base['x-share-variants'] = String(variants);
  const first = await send(task, base);
  let have = first.cached ? first.variants || 1 : 1;
  const before = have;
  while (have < want) {
    await send(task, { ...base, 'x-share-mode': 'new' });
    have++;
  }
  const made = (first.cached ? 0 : 1) + have - before;
  console.log(`  ${made ? `made ${made}` : 'cached'}  ${label}${want > 1 ? ` (${have} versions)` : ''}`);
}

/** Words from the list that the server has no card for yet. */
async function missingCards(words) {
  const missing = [];
  for (let i = 0; i < words.length; i += 50) {
    const chunk = words.slice(i, i + 50);
    const res = await fetch(`${SERVER}/v1/cards/lookup`, { method: 'POST', headers: headers(), body: JSON.stringify({ words: chunk }) });
    if (!res.ok) throw new Error(`Card lookup failed: HTTP ${res.status}`);
    const { cards } = await res.json();
    for (const w of chunk) if (!cards[normWord(w)]) missing.push(w);
    await sleep(600); // lookups are free but limited per device
  }
  return missing;
}

// 25 words per request (the daily request limit is the bottleneck, not tokens). Words the server
// did not store (a skipped, shifted or incomplete card) are asked again in smaller groups.
// --passes 50 = one pass of 50 and no follow-up passes (for models with a tiny daily limit).
const CARD_PASSES = opt('passes', '') ? opt('passes', '').split(',').map(Number) : [Number(opt('batch', '25')), 5, 1];

async function warmCards() {
  const words = opt('words', '') ? opt('words', '').split(',').map((s) => s.trim()).filter(Boolean) : library().map((w) => w.word);
  console.log(`\nWord cards: ${words.length} words and phrases`);
  let missing = await missingCards(words);
  console.log(`  ${words.length - missing.length} cached, ${missing.length} missing → about ${Math.ceil(missing.length / CARD_PASSES[0])} requests`);
  if (DRY) return;
  for (const size of CARD_PASSES) {
    if (!missing.length) break;
    if (size !== CARD_PASSES[0]) console.log(`  ${missing.length} card(s) were not stored (skipped or incomplete): asking again ${size} at a time`);
    for (let i = 0; i < missing.length; i += size) {
      const chunk = missing.slice(i, i + size);
      const task = P.wordBatch(chunk);
      const { data } = await send(task, { 'x-share': 'cards', 'x-share-words': encodeURIComponent(JSON.stringify(task.cardWords)) });
      const problem = data?.cards ? task.check(data) : 'no JSON';
      console.log(`  cards ${Math.min(i + size, missing.length)}/${missing.length}${problem ? ` (answer: ${problem})` : ''}: ${chunk.join(', ')}`);
    }
    missing = await missingCards(missing);
  }
  if (missing.length) console.log(`  still missing after all passes (the app makes them on demand): ${missing.join(', ')}`);
}

async function warmLessons() {
  console.log(`\nGrammar lessons: ${CATALOG.length} topics`);
  // Same fields as the app's topic object (js/grammar/state.js loadLesson → grammarLesson).
  for (const topic of CATALOG) await ensureGen(`lesson: ${topic.title}`, P.grammarLesson(topic), { variants: 3 });
}

async function warmTopics() {
  const types = Object.keys(P.ESSAY_TYPES);
  console.log(`\nEssay topics: ${THEMES.length} themes × ${types.length} types × 5 sets`);
  for (const theme of THEMES) for (const type of types) {
    await ensureGen(`essay topics: ${theme} / ${type}`, P.essayTopics({ theme, type }), { variants: 5, want: 5 });
  }
}

// ---------- Banks: shared content as files on the site (many items per request) ----------

const TOPICS_PER_TYPE = Number(opt('per-type', '15'));
const MIN_PER_TYPE = 9; // fewer good questions than this → ask for the theme again
const writeJson = async (rel, data) => { const f = path.join(root, rel); await mkdir(path.dirname(f), { recursive: true }); await writeFile(f, JSON.stringify(data, null, 1)); };
const readJson = async (rel, def) => { try { return JSON.parse(await readFile(path.join(root, rel), 'utf8')); } catch { return def; } };
const topicKey = (p) => String(p).toLowerCase().replace(/[^a-z]/g, '').slice(0, 70);

/** Essay questions: all 5 types of one theme in ONE request → data/writing/<theme>.json. */
async function bankEssayTopics() {
  const types = Object.keys(P.ESSAY_TYPES);
  const { themeFile } = { themeFile: (th) => `data/writing/${th.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json` }; // = js/writing/state.js themeFile
  console.log(`\nEssay topic bank: ${THEMES.length} themes × ${types.length} types × ${TOPICS_PER_TYPE} questions, one request per theme`);
  for (const theme of (opt('themes', '') ? opt('themes', '').split(',') : THEMES)) {
    const file = themeFile(theme);
    const bank = await readJson(file, { theme, sets: {} });
    for (let attempt = 0; attempt < 2; attempt++) {
      const short = types.filter((ty) => (bank.sets[ty] || []).length < MIN_PER_TYPE);
      if (!short.length) break;
      const task = P.essayTopicBank({ theme, n: TOPICS_PER_TYPE });
      const { data } = await send(task);
      const problems = [];
      const seen = new Set(Object.values(bank.sets).flat().map((x) => topicKey(x.prompt)));
      for (const [i, ty] of types.entries()) {
        const set = data?.sets?.find((s) => s.type === ty) || data?.sets?.[i];
        const list = bank.sets[ty] || [];
        for (const [j, x] of (set?.type === ty ? set.topics : []).entries()) {
          const p = P.essayTopicProblem(x, ty) || (seen.has(topicKey(x.prompt)) ? 'repeats another question' : null);
          if (p) { problems.push(`${ty} #${j + 1}: ${p}`); (bank.rejected ||= []).push({ type: ty, pos: j + 1, problem: p, prompt: x.prompt }); continue; }
          if (list.length < TOPICS_PER_TYPE) { list.push({ prompt: x.prompt.trim(), summaryRu: x.summaryRu.trim() }); seen.add(topicKey(x.prompt)); }
        }
        bank.sets[ty] = list;
      }
      bank.model = MODEL; bank.updated = new Date().toISOString();
      await writeJson(file, bank);
      console.log(`  ${theme}: ${types.map((ty) => `${ty} ${(bank.sets[ty] || []).length}`).join(', ')}${problems.length ? ` | dropped ${problems.length}: ${problems.slice(0, 4).join('; ')}` : ''}`);
    }
  }
}

/** Speaking: topic words for many topics per request, Part 2 plans for all bands per request → data/speaking/*.json */
async function bankSpeaking() {
  const all = [
    ...PART1_TOPICS.map((tp) => ({ title: tp.title, questions: tp.questions })),
    ...PART23_TOPICS.map((tp) => ({ title: tp.theme, questions: tp.part3 })),
  ]; // same title/questions as js/screens/speaking-session.js getTopicVocab()
  const PART = opt('part', 'vocab,plans');
  const vocab = await readJson('data/speaking/vocab.json', {});
  const group = Number(opt('vocab-group', '11'));
  console.log(`\nSpeaking words: ${all.length} topics, ${group} per request`);
  const maxGroups = Number(opt('vocab-groups', 'Infinity')); // trial: only the first N requests
  const tried = new Set();
  for (let attempt = 0; attempt < 2 && PART.includes('vocab'); attempt++) {
    // Second pass: only topics that were sent and dropped, in smaller groups.
    const todo = all.filter((tp) => !vocab[tp.title] && (attempt === 0 || tried.has(tp.title)));
    if (!todo.length) break;
    const size = attempt ? Math.max(1, Math.ceil(group / 3)) : group;
    for (let i = 0; i < todo.length && i / size < maxGroups; i += size) {
      const chunk = todo.slice(i, i + size);
      chunk.forEach((tp) => tried.add(tp.title));
      const { data } = await send(P.speakingVocabBank(chunk));
      const dropped = [];
      chunk.forEach((tp, j) => {
        const it = data?.items?.[j];
        const ok = it && it.topic.trim().toLowerCase() === tp.title.trim().toLowerCase() && !P.vocabProblem(it.vocabulary, 7);
        if (ok) vocab[tp.title] = it.vocabulary.map((v) => ({ en: v.en.trim(), ru: v.ru.trim() }));
        else dropped.push(`${tp.title}${it ? `: ${P.vocabProblem(it.vocabulary, 7) || `got "${it.topic}"`}` : ': missing'}`);
      });
      await writeJson('data/speaking/vocab.json', vocab);
      console.log(`  words ${chunk.length - dropped.length}/${chunk.length}: ${chunk.map((tp) => tp.title).join(', ')}${dropped.length ? ` | dropped: ${dropped.join('; ')}` : ''}`);
    }
  }

  const plans = await readJson('data/speaking/plans.json', {});
  console.log(`\nSpeaking plans: ${PART23_TOPICS.length} cue cards × ${TARGETS.length} bands, one request per card`);
  const maxCards = Number(opt('plan-cards', 'Infinity')); // trial: only the first N cue cards
  for (const tp of PART.includes('plans') ? PART23_TOPICS.slice(0, maxCards) : []) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const have = plans[tp.cue.task] || {};
      const bands = TARGETS.filter((b) => !have[String(b)]);
      if (!bands.length) break;
      const { data } = await send(P.speakingPlanBank({ cue: tp.cue, bands }));
      const dropped = [];
      bands.forEach((b, j) => {
        const p = data?.plans?.find((x) => x.band === b) || data?.plans?.[j];
        const bad = !p ? 'missing' : p.band !== b ? `got band ${p.band}`
          : p.plan.length !== 4 ? `${p.plan.length} notes` : P.vocabProblem(p.vocabulary, 6) || (/[а-яё]/i.test(p.tipRu) ? null : 'tip not Russian');
        if (bad) dropped.push(`${b}: ${bad}`);
        else have[String(b)] = { plan: p.plan.map((x) => x.trim()), vocabulary: p.vocabulary.map((v) => ({ en: v.en.trim(), ru: v.ru.trim() })), tipRu: p.tipRu.trim() };
      });
      plans[tp.cue.task] = have;
      await writeJson('data/speaking/plans.json', plans);
      console.log(`  plan "${tp.title}": ${Object.keys(have).length}/${TARGETS.length} bands${dropped.length ? ` | dropped: ${dropped.join('; ')}` : ''}`);
    }
  }
}

async function warmSpeaking() {
  console.log(`\nSpeaking: topic words for ${PART1_TOPICS.length + PART23_TOPICS.length} topics, plans for ${PART23_TOPICS.length} cue cards × ${TARGETS.length} target bands`);
  // Same arguments as js/screens/speaking-session.js
  for (const tp of PART1_TOPICS) await ensureGen(`words: ${tp.title}`, P.speakingVocab({ topicTitle: tp.title, questions: tp.questions }));
  for (const tp of PART23_TOPICS) await ensureGen(`words: ${tp.theme}`, P.speakingVocab({ topicTitle: tp.theme, questions: tp.part3 }));
  for (const tp of PART23_TOPICS) for (const band of TARGETS) {
    await ensureGen(`plan: ${tp.title} (band ${band})`, P.speakingPlan({ cue: tp.cue, targetBand: band }));
  }
}

header(DRY ? 'Dry run: only counts missing word cards' : 'Warming the shared cache');
const started = Date.now();
try {
  if (ONLY.has('cards')) await warmCards();
  if (!DRY) {
    if (ONLY.has('lessons')) await warmLessons();
    if (ONLY.has('topics')) await warmTopics();
    if (ONLY.has('speaking')) await warmSpeaking();
    if (ONLY.has('topicbank')) await bankEssayTopics();
    if (ONLY.has('speakbank')) await bankSpeaking();
  }
  console.log('\nDone.');
} catch (err) {
  if (err instanceof Stop) console.log(`\nStopped: ${err.message}`);
  else { console.error(`\nError: ${err.message}`); process.exitCode = 1; }
}
console.log(`Gemini requests made: ${stats.gemini}, time: ${Math.round((Date.now() - started) / 60000)} min`);
