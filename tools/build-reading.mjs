// Builds the Reading text bank: data/reading/<level>-<topic>.json.
// For every level (A2, B1, B2), topic and search word from js/reading/wiki.js it finds an article
// on Wikipedia and makes the passage + questions with the app's own prompt (js/prompts.js readingSet).
// The app then takes a text the student has not read yet from the bank — instantly, with no AI request —
// and only makes a new one live when the bank for that topic is used up (or for Wikinews).
//
//   node tools/build-reading.mjs                     # 1 article per search word: ~300 texts
//   node tools/build-reading.mjs --per-seed 2        # up to 2 articles per search word: ~600 texts
//   node tools/build-reading.mjs --level B1 --topic culture
//   node tools/build-reading.mjs --limit 50          # stop after 50 Gemini requests (spread over days)
//
// Resumable: texts already in the bank are kept and skipped. Run it again tomorrow after the daily quota.
// Licences: every text keeps its source title, URL and licence (Wikipedia: CC BY-SA 4.0), shown under the text.
// After a run: bump VERSION in sw.js and publish the data/reading folder together with the app.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { load, opt, send, header, stats, root, sleep, Stop } from './ai-server.mjs';

// Wikimedia asks automated clients to identify themselves and to go slowly:
// one request at a time with a short pause, and wait when it answers 429 (too many requests).
const nativeFetch = globalThis.fetch;
let lastWiki = 0;
globalThis.fetch = async (url, init = {}) => {
  if (!/wiki(pedia|news)\.org/.test(String(url))) return nativeFetch(url, init);
  const opts = { ...init, headers: { 'User-Agent': 'IELTSPrepReadingBank/1.0 (educational app; build script)', ...(init.headers || {}) } };
  for (let attempt = 0; ; attempt++) {
    const gap = 1500 - (Date.now() - lastWiki);
    if (gap > 0) await sleep(gap);
    lastWiki = Date.now();
    let res;
    try { res = await nativeFetch(url, opts); } catch (e) {
      // No connection for a moment (e.g. the laptop just woke up): wait and try again.
      if (attempt >= 5) throw e;
      console.log(`\n    no connection to Wikipedia: waiting ${30 * (attempt + 1)} s`);
      await sleep(30000 * (attempt + 1));
      continue;
    }
    if ((res.status !== 429 && res.status < 500) || attempt >= 5) return res;
    const wait = Math.min(300, Number(res.headers.get('retry-after')) || 30 * (attempt + 1));
    console.log(`\n    Wikipedia ${res.status}: waiting ${wait} s`);
    await sleep(wait * 1000);
  }
};

const P = await load('prompts.js');
const { validate } = await load('ai/validate.js');
const { findArticle, SITES, TOPICS, autoSite } = await load('reading/wiki.js');

const LEVELS = opt('level', 'A2,B1,B2,C1').split(',').map((s) => s.trim().toUpperCase());
const ONLY_TOPICS = opt('topic', Object.keys(TOPICS).join(',')).split(',').map((s) => s.trim());
const PER_SEED = Math.max(1, Number(opt('per-seed', '1')));
const DIR = path.join(root, 'data', 'reading');

const fileOf = (level, topic) => path.join(DIR, `${level.toLowerCase()}-${topic}.json`);
async function readBank(level, topic) {
  try { return JSON.parse(await readFile(fileOf(level, topic), 'utf8')); } catch { return []; }
}
async function writeBank(level, topic, list) {
  await mkdir(DIR, { recursive: true });
  await writeFile(fileOf(level, topic), JSON.stringify(list));
}

const GROUP = Math.max(1, Number(opt('group', '2'))); // articles per request (same level)
const itemSchema = P.readingSet({ title: '', paragraphs: [], level: 'B1', siteName: '' }).schema;
/** Everything wrong with one adapted text (schema, the app's checks, the bank's stricter checks), or null. */
const textProblem = (data, level) => (data ? validate(data, itemSchema) || P.readingSet({ title: '', paragraphs: [], level: 'B1', siteName: '' }).check(data) || P.readingBankProblem(data, level) : 'no JSON');
const quality = []; // per text: position in its request and the numbers for the analysis (tools/.reading-quality.json)
const rejected = []; // texts that failed the checks, for the analysis (tools/.reading-rejected.json)
let repairedQuotes = 0;

/** Fix proof quotes copied from the source article instead of the passage (no request needed). */
function prepare(data) {
  if (data && !validate(data, itemSchema)) repairedQuotes += P.repairQuotes(data);
  return data;
}

const record = (job, art, data) => ({
  site: job.site, seed: job.seed,
  source: { title: art.title, url: art.url, siteName: SITES[job.site].name, license: SITES[job.site].license, licenseUrl: SITES[job.site].licenseUrl },
  origWords: art.words,
  cefr: data.cefr, title: data.title, paragraphs: data.paragraphs, questions: data.questions,
});

function note(job, data, pos, size, problem) {
  if (problem && data) rejected.push({ seed: job.seed, level: job.level, size, problem, data });
  const words = data?.paragraphs ? data.paragraphs.join(' ').split(/\s+/).length : 0;
  const expl = data?.questions ? data.questions.reduce((n, q) => n + String(q.explanationRu || '').length, 0) / data.questions.length : 0;
  quality.push({ level: job.level, topic: job.topic, seed: job.seed, pos, size, ok: !problem, problem, words, questions: data?.questions?.length || 0, explRuChars: Math.round(expl) });
}

/** Single article (the app's own request): used when a text from a group request was not good enough. */
async function single(job, art) {
  const task = P.readingSet({ title: art.title, paragraphs: art.paragraphs, level: job.level, siteName: SITES[job.site].name });
  for (let attempt = 0; attempt < 2; attempt++) {
    const data = prepare((await send(task, { 'x-share': 'gen', ...(attempt ? { 'x-share-mode': 'replace' } : {}) })).data);
    const problem = textProblem(data, job.level);
    note(job, data, 1, 1, problem);
    if (!problem) return data;
    console.log(`    single "${art.title}": ${problem}`);
  }
  return null;
}

/**
 * Several articles of one level in ONE request (readingSets). Each text is checked on its own:
 * good ones are saved, a bad one is made again alone. Returns the saved count.
 */
async function makeGroup(jobs) {
  const arts = [];
  for (const job of jobs) {
    try { arts.push(await findArticle({ site: job.site, topic: job.seed, exclude: job.exclude })); } catch (e) {
      if (e.code !== 'not-found') throw e;
      arts.push(null);
      console.log(`  ${job.level} ${job.topic} · "${job.seed}": no suitable article`);
    }
  }
  const ready = jobs.map((job, i) => ({ job, art: arts[i] })).filter((x) => x.art);
  if (!ready.length) return 0;
  let texts = [];
  if (ready.length > 1) {
    const { data } = await send(P.readingSets({ level: ready[0].job.level, articles: ready.map(({ job, art }) => ({ title: art.title, paragraphs: art.paragraphs, siteName: SITES[job.site].name })) }));
    texts = Array.isArray(data?.texts) ? data.texts : [];
  }
  let saved = 0;
  for (const [i, { job, art }] of ready.entries()) {
    let data = prepare(texts[i] || null);
    if (ready.length > 1) {
      const problem = textProblem(data, job.level);
      note(job, data, i + 1, ready.length, problem);
      if (problem) { console.log(`    text ${i + 1}/${ready.length} "${art.title}": ${problem} → making it alone`); data = null; }
    }
    if (!data) data = await single(job, art);
    if (!data) { console.log(`  ${job.level} ${job.topic} · "${job.seed}": skipped (no good text)`); continue; }
    const bank = await readBank(job.level, job.topic);
    bank.push(record(job, art, data));
    await writeBank(job.level, job.topic, bank);
    saved++;
    console.log(`  ${job.level} ${job.topic} · "${job.seed}": ${art.title} → "${data.title}" (${data.questions.length} questions, ${data.paragraphs.join(' ').split(/\s+/).length} words)`);
  }
  return saved;
}

header(`Reading bank: levels ${LEVELS.join(', ')}, ${ONLY_TOPICS.length} topics, up to ${PER_SEED} article(s) per search word`);
const started = Date.now();
let added = 0;
try {
  // Search word by search word across all levels and topics, so a partial run still covers every topic.
  const maxSeeds = Math.max(...ONLY_TOPICS.map((tp) => TOPICS[tp]?.length || 0));
  const LIMIT_TEXTS = Number(opt('texts', 'Infinity')); // for a trial run
  for (let round = 0; round < PER_SEED; round++) {
    for (let i = 0; i < maxSeeds && added < LIMIT_TEXTS; i++) {
      for (const level of LEVELS) {
        // All topics of one level for this search word, sent GROUP at a time.
        const jobs = [];
        for (const topic of ONLY_TOPICS) {
          const seed = TOPICS[topic]?.[i];
          if (!seed) continue;
          const bank = await readBank(level, topic);
          if (bank.filter((x) => x.seed === seed).length > round) continue; // already there
          jobs.push({ level, topic, seed, site: autoSite(level), exclude: new Set(bank.map((x) => `${x.site}:${x.source.title}`)) });
        }
        // C1: one article per request. In pairs the model shortens the long C1 passages too much (checked 2026-12-02).
        const size = level === 'C1' ? 1 : GROUP;
        for (let j = 0; j < jobs.length && added < LIMIT_TEXTS; j += size) added += await makeGroup(jobs.slice(j, j + size));
      }
    }
  }
  console.log('\nDone.');
} catch (err) {
  if (err instanceof Stop) console.log(`\nStopped: ${err.message}`);
  else { console.error(`\nError: ${err.message}`); process.exitCode = 1; }
}
console.log(`Texts added: ${added}, Gemini requests: ${stats.gemini}, time: ${Math.round((Date.now() - started) / 60000)} min`);
if (repairedQuotes) console.log(`Proof quotes fixed without a request: ${repairedQuotes}`);
if (rejected.length) {
  const r = path.join(root, 'tools', '.reading-rejected.json');
  const old = JSON.parse(await readFile(r, 'utf8').catch(() => '[]'));
  await writeFile(r, JSON.stringify([...old, ...rejected].slice(-200)));
}
if (quality.length) {
  const q = path.join(root, 'tools', '.reading-quality.json');
  const old = JSON.parse(await readFile(q, 'utf8').catch(() => '[]'));
  await writeFile(q, JSON.stringify([...old, ...quality], null, 1));
  const grouped = quality.filter((x) => x.size > 1);
  if (grouped.length) console.log(`Group requests: ${grouped.filter((x) => x.ok).length}/${grouped.length} texts passed every check (details: tools/.reading-quality.json)`);
}
if (added) console.log('Now bump VERSION in sw.js and publish data/reading with the app.');
