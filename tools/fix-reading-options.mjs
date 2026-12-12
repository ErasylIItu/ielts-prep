// New wrong options for the texts that are already in the Reading bank (data/reading/*.json).
// Passages, questions, right answers and explanations stay as they are. Only the 3 wrong options of each
// multiple-choice question and the 2 extra headings are written again, so that the right answer can't be
// guessed without reading (by its length, or because the other options are absurd).
//
//   node tools/fix-reading-options.mjs --pilot 20     # trial: 20 texts spread over all levels
//   node tools/fix-reading-options.mjs                # every question that gives itself away (resumable: run it again after the daily quota)
//   node tools/fix-reading-options.mjs --apply        # write the accepted options into data/reading (no AI requests)
//
// Steps for every text: 1) write new options; 2) check count, repeats and length here; 3) a separate request
// reads the passage and judges EVERY option on its own without seeing the key. Accepted only when the right
// answer is TRUE and every new option is FALSE and not absurd. A question that fails twice keeps its old options.
//   --check FILE   only step 3, for the accepted options of an earlier work file (is the check strict enough?)
// Work file: tools/.reading-options.json. The bank itself changes only with --apply.

import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { load, opt, flag, send, header, stats, root, Stop } from './ai-server.mjs';

const { validate } = await load('ai/validate.js');
const { seeded, shuffle } = await load('reading/layout.js');
const DIR = path.join(root, 'data', 'reading');
const WORK = path.join(root, 'tools', '.reading-options.json');
const GROUP = Math.max(1, Number(opt('group', '5')));
const PILOT = Number(opt('pilot', '0'));
const MAX_TRIES = 2;

const S = (type, extra = {}) => ({ type, ...extra });
const STR = S('STRING');
const LIST = S('ARRAY', { items: STR });
const obj = (properties) => S('OBJECT', { properties, required: Object.keys(properties) });

const words = (s) => String(s).trim().split(/\s+/).length;
const same = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;

// ---------- Bank ----------

const bank = new Map(); // file → texts
for (const f of (await readdir(DIR)).filter((x) => x.endsWith('.json')).sort()) bank.set(f, JSON.parse(await readFile(path.join(DIR, f), 'utf8')));
/** One job per question (mc), plus one per text for the extra headings. key = file|article|question. */
const texts = [...bank].flatMap(([file, list]) => list.map((t) => {
  const id = `${file}|${t.source.title}`;
  const heads = t.questions.filter((q) => q.type === 'heading');
  return {
    id, file, t,
    jobs: [
      ...t.questions.filter((q) => q.type === 'mc').map((q) => ({ key: `${id}|${q.question}`, kind: 'mc', q, right: [q.answer], old: q.options.filter((o) => o !== q.answer) })),
      ...(heads.length ? [{ key: `${id}|headings`, kind: 'heading', right: heads.map((q) => q.answer), old: [...new Set(heads.flatMap((q) => q.options))].filter((o) => !heads.some((q) => q.answer === o)) }] : []),
    ],
  };
}));
const work = JSON.parse(await readFile(WORK, 'utf8').catch(() => '{}')); // key → { wrong, ok, tries, problem }
const save = () => writeFile(WORK, JSON.stringify(work, null, 1));

/**
 * Does this item give the answer away now? Only these are replaced, good old options are not touched.
 * READ THE ACCEPTED OPTIONS BY HAND before --apply: in the full run of 2026-12-13 about 1 question in 7 that
 * passed the AI check still had an option that could be defended as right (set ok: false for it in the work file).
 * mc: the right option is clearly the longest; heading: fewer than 2 extra headings (the last one is found by elimination).
 */
function needed(j) {
  if (j.kind === 'heading') return j.old.length < 2;
  const r = j.q.answer.length, w = Math.max(...j.old.map((o) => o.length));
  return r > w * 1.1 && r - w > 3;
}

// ---------- Prompts ----------

/** Word counts to ask for: spread around the right answer, so it is not always the longest, shortest or middle one. */
function targets(job) {
  const rnd = seeded(`${job.key}:${work[job.key]?.tries || 0}`);
  const base = avg(job.right.map(words));
  return Array.from({ length: job.kind === 'mc' ? 3 : 2 }, () => Math.max(1, Math.round(base * (0.75 + rnd() * 0.45))));
}

const passage = (x, n) => `TEXT ${n}: "${x.t.title}"\n${x.t.paragraphs.map((p, i) => `[${'ABCDEFGHIJ'[i]}] ${p}`).join('\n')}`;
/** On the second try the writer sees what was wrong with the first one. */
const before = (j) => (work[j.key]?.wrong?.length ? `\n   REJECTED BEFORE (do not repeat): ${work[j.key].wrong.join(' / ')} — ${work[j.key].problem}` : '');

function writeTask(group) {
  return {
    system: 'You are an experienced IELTS Academic reading test writer. You write wrong answer options (distractors) that a student can reject only by reading the passage carefully.',
    user: `${group.map((x, n) => `${passage(x, n + 1)}

ITEMS FOR TEXT ${n + 1} (use only text ${n + 1})
${x.todo.map((j) => (j.kind === 'mc'
    ? `${j.id}. QUESTION: ${j.q.question}\n   RIGHT ANSWER: ${j.q.answer}\n   Write 3 wrong options, about ${targets(j).join(', ')} words long.${before(j)}`
    : `${j.id}. HEADINGS of the paragraphs: ${j.right.map((h) => `"${h}"`).join('; ')}\n   Write 2 extra headings that fit no paragraph, ${targets(j).map((k) => `${Math.max(3, k)}`).join(' and ')} words long (not shorter).${before(j)}`)).join('\n')}`).join('\n\n=====\n\n')}

=====

For every item return "id" and "wrong": the new options only, each with "text" and "whyWrong" (one short English sentence: what the passage says instead).
Wrong options for a QUESTION:
- Each one must be a FALSE answer. Before you write it, ask: could a student defend it with a sentence of the passage? If yes, it is not a wrong option. In particular NEVER write:
  · the right answer in other words, or only a part of it (right: "low power and heavy weight" → "heavy weight" is also right);
  · a more general name for it (right: "World War I" → "a global conflict" is also right) or an example of it (right: "public health achievements" → "vaccination programs" is also right);
  · another true fact that also answers the question (another real cause, benefit, role or feature from the passage).
- Good wrong options: a fact about a DIFFERENT thing, time or place in the passage; the right idea turned around (cause and result swapped, the opposite direction); a common belief that the passage contradicts.
- Same KIND and same FORM as the right answer: a date for a date, a number for a number in the same format ("About 24%" → "About 30%", never "Fifty percent"), a place for a place, a reason for a reason. Same grammar, capital letters and punctuation, and the length in words that is asked for.
- Believable to someone who has not read the passage. Nothing absurd or joking, no "only", "never", "always", "completely" unless the right answer has them too.
- The 3 options are different from each other.
Extra HEADINGS:
- Same style and at least the same length as the real headings, believable for this topic, but about something the passage does NOT discuss in any paragraph (a related aspect that is missing). Not a detail or a sub-topic of a paragraph: a student could defend that.
Use the same English level as the passage.`,
    schema: S('ARRAY', { items: obj({ id: STR, wrong: S('ARRAY', { items: obj({ text: STR, whyWrong: STR }) }) }) }),
    temperature: 0.6,
  };
}

/** A judge that does not see the key. Every option gets its own verdict, so a second right option is noticed. */
function judgeTask(group) {
  return {
    system: 'You are a strict IELTS Academic chief examiner. You look for mistakes in a test before students see it: questions where more than one option can be defended, and options nobody would believe.',
    user: `${group.map((x, n) => `${passage(x, n + 1)}

ITEMS FOR TEXT ${n + 1}
${x.todo.map((j) => `${j.id}. ${j.kind === 'mc' ? `QUESTION: ${j.q.question}` : 'HEADINGS: could this heading be used for one of the paragraphs?'}\n${j.shown.map((o, k) => `   ${k + 1}) ${o}`).join('\n')}`).join('\n')}`).join('\n\n=====\n\n')}

=====

For every item return "id" and "options": one entry for EVERY numbered option, judged alone as if the other options did not exist.
- "evidence": the few words of the passage that support or contradict it (or "not in the passage").
- "verdict" for a QUESTION: "TRUE" = a student could defend it as an answer to this question with the passage. This includes an option that is less exact, more general, only a part of the full answer, an example of it, or the same answer in other words. "FALSE" = the passage does not support it as an answer to this question.
  Several options of one question can be TRUE. Do not try to find exactly one.
- "verdict" for HEADINGS: "TRUE" = it could be the heading of at least one paragraph; "FALSE" = it fits none.
- "absurd": true when a student can reject the option WITHOUT reading the passage, because it is silly or is a different kind of thing than the question asks for (a place where a number is asked, and so on).`,
    schema: S('ARRAY', { items: obj({ id: STR, options: S('ARRAY', { items: obj({ n: S('INTEGER'), evidence: STR, verdict: S('STRING', { enum: ['TRUE', 'FALSE'] }), absurd: S('BOOLEAN') }) }) }) }),
    temperature: 0,
  };
}

// ---------- Checks ----------

function problemOf(job, wrong) {
  const need = job.kind === 'mc' ? 3 : 2;
  if (!Array.isArray(wrong) || wrong.length !== need || wrong.some((o) => !String(o).trim())) return `${wrong?.length ?? 0} options instead of ${need}`;
  if (new Set([...wrong, ...job.right].map(same)).size !== need + new Set(job.right.map(same)).size) return 'repeated option';
  if (job.kind === 'mc') {
    const r = job.q.answer.length, w = wrong.map((o) => o.length);
    if (r > Math.max(...w) * 1.1 && r - Math.max(...w) > 3) return 'right option is the longest';
    if (r < Math.min(...w) * 0.85 && Math.min(...w) - r > 3) return 'right option is the shortest';
  } else {
    const w = avg(wrong.map((o) => o.length)), r = avg(job.right.map((o) => o.length));
    if (w < r * 0.7 || w > r * 1.4) return 'extra headings differ in length';
  }
  return null;
}

/** Capital letters and the final full stop like in the right answer. */
function tidy(job, wrong) {
  const dot = /\.$/.test(job.right[0].trim());
  const lower = /^[a-z]/.test(job.right[0]);
  const upper = /^[A-Z]/.test(job.right[0]);
  return wrong.map((o) => {
    let s = String(o).trim().replace(/\.$/, '');
    if (upper) s = s[0].toUpperCase() + s.slice(1);
    if (lower && /^(The|A|An|It|They|By|To|In|Because|For|Its|Their) /.test(s)) s = s[0].toLowerCase() + s.slice(1);
    return dot ? `${s}.` : s;
  });
}

const answer = async (task) => {
  const { data } = await send(task);
  const bad = data ? validate(data, task.schema) : 'no JSON';
  if (bad) { console.log(`  unusable answer: ${bad}`); return new Map(); }
  return new Map(data.map((d) => [d.id, d]));
};
const number = (group) => { let n = 0; for (const x of group) for (const j of x.todo) j.id = `i${++n}`; };

/** Sets ok / problem of every item in the group. */
async function judge(group) {
  number(group);
  for (const x of group) for (const j of x.todo) j.shown = shuffle([...new Set([...j.right, ...work[j.key].wrong])], seeded(`check:${j.key}`));
  const said = await answer(judgeTask(group));
  for (const x of group) for (const j of x.todo) {
    const w = work[j.key];
    const got = new Map((said.get(j.id)?.options || []).map((o) => [j.shown[o.n - 1], o]));
    const list = (test) => w.wrong.filter((o) => test(got.get(o)));
    if (j.shown.some((o) => !got.has(o))) w.problem = 'not checked';
    else if (j.kind === 'mc' && got.get(j.right[0]).verdict !== 'TRUE') w.problem = 'the right answer itself was judged FALSE';
    else if (list((o) => o.verdict === 'TRUE').length) w.problem = `also right: ${list((o) => o.verdict === 'TRUE').join(' | ')}`;
    else if (list((o) => o.absurd).length) w.problem = `absurd: ${list((o) => o.absurd).join(' | ')}`;
    else w.problem = null;
    w.ok = !w.problem;
  }
}

async function runGroup(group) {
  number(group);
  const made = await answer(writeTask(group));
  if (!made.size) return;
  for (const x of group) for (const j of x.todo) {
    const got = made.get(j.id)?.wrong || [];
    const wrong = tidy(j, got.map((o) => o.text));
    work[j.key] = { wrong, why: got.map((o) => o.whyWrong), ok: false, tries: (work[j.key]?.tries || 0) + 1, problem: problemOf(j, wrong) };
  }
  const check = group.map((x) => ({ ...x, todo: x.todo.filter((j) => !work[j.key].problem) })).filter((x) => x.todo.length);
  if (check.length) await judge(check);
  await save();
  const all = group.flatMap((x) => x.todo);
  console.log(`  ${group.length} texts: ${all.filter((j) => work[j.key].ok).length}/${all.length} accepted`);
}

// ---------- Run ----------

if (opt('check', '')) {
  const file = path.resolve(opt('check', ''));
  const old = JSON.parse(await readFile(file, 'utf8'));
  for (const k of Object.keys(work)) delete work[k];
  Object.assign(work, Object.fromEntries(Object.entries(old).filter(([, w]) => w.ok)));
  const list = texts.map((x) => ({ ...x, todo: x.jobs.filter((j) => work[j.key]) })).filter((x) => x.todo.length);
  header(`Checking the accepted options of ${path.basename(file)}`);
  for (let i = 0; i < list.length; i += GROUP) await judge(list.slice(i, i + GROUP));
  await writeFile(file.replace(/\.json$/, '-checked.json'), JSON.stringify(work, null, 1));
  console.log(`Still accepted: ${Object.values(work).filter((w) => w.ok).length}/${Object.keys(work).length}, Gemini requests: ${stats.gemini}`);
} else if (flag('apply')) {
  let mc = 0, heads = 0;
  for (const x of texts) for (const j of x.jobs) {
    const w = work[j.key];
    if (!w?.ok || !needed(j)) continue;
    if (j.kind === 'mc') { j.q.options = shuffle([j.q.answer, ...w.wrong], seeded(j.key)); mc++; } else {
      const list = shuffle([...new Set([...j.right, ...w.wrong])], seeded(j.key));
      for (const q of x.t.questions) if (q.type === 'heading') q.options = list;
      heads++;
    }
  }
  for (const [f, list] of bank) await writeFile(path.join(DIR, f), JSON.stringify(list));
  console.log(`Written to data/reading: ${mc} questions, ${heads} heading lists. Now bump VERSION in sw.js.`);
} else {
  header(`New wrong options: ${PILOT ? `trial on ${PILOT} texts` : `${texts.length} texts`}`);
  if (!PILOT) for (const x of texts) x.jobs = x.jobs.filter(needed);
  const chosen = PILOT ? Array.from({ length: PILOT }, (_, i) => texts[Math.floor(((i + 0.5) * texts.length) / PILOT)]) : texts.filter((x) => x.jobs.length);
  if (!PILOT) { const all = chosen.flatMap((x) => x.jobs); console.log(`To replace: ${all.filter((j) => j.kind === 'mc').length} questions and ${all.filter((j) => j.kind === 'heading').length} heading lists in ${chosen.length} texts`); }
  try {
    for (let round = 0; round < MAX_TRIES; round++) {
      const left = chosen.map((x) => ({ ...x, todo: x.jobs.filter((j) => !work[j.key]?.ok && (work[j.key]?.tries || 0) <= round) })).filter((x) => x.todo.length);
      for (let i = 0; i < left.length; i += GROUP) await runGroup(left.slice(i, i + GROUP));
    }
    console.log('Done.');
  } catch (e) {
    if (!(e instanceof Stop)) process.exitCode = 1;
    console.log(`Stopped: ${e.message}`);
  }
  const jobs = chosen.flatMap((x) => x.jobs);
  console.log(`Accepted ${jobs.filter((j) => work[j.key]?.ok).length}/${jobs.length}, Gemini requests: ${stats.gemini}`);
  for (const j of jobs) if (work[j.key] && !work[j.key].ok) console.log(`  keeps old options: ${j.key} — ${work[j.key].problem}`);
}
