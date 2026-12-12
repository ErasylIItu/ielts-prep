// All prompts sent to Gemini live here.
// Every builder returns a "task": { system, user, schema, check?, temperature? }
//   system  – role & style rules
//   user    – the concrete request
//   schema  – Gemini responseSchema (OpenAPI subset). Also used by validate.js
//   check   – extra semantic checks; return an error string or null
//
// Style rules for every answer: Russian first, Kazakh second; short and simple
// (learner is B1→B2); no filler. Kazakh must be literary Kazakh in Cyrillic.

const LEARNER = `The learner is preparing for IELTS Academic, level B1 moving to B2.
Native language: Kazakh; also fluent in Russian.`;

const STYLE = `Rules for explanations:
- Russian (ru) and Kazakh (kz) texts must be short, simple and practical. No filler, no greetings.
- Kazakh: standard literary Kazakh in Cyrillic script (use ә, ғ, қ, ң, ө, ұ, ү, һ, і correctly).
- English examples must be natural, modern and suitable for IELTS Academic.`;

const S = (type, extra = {}) => ({ type, ...extra });
const STR = S('STRING');
const STR_ARR = S('ARRAY', { items: STR });
const CEFR = S('STRING', { enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] });

// ---------- Vocabulary ----------

const WORD_CARD = S('OBJECT', {
  properties: {
    word: STR,                    // headword, lowercase unless a proper noun
    pos: STR,                     // noun / verb / adjective / adverb / phrase …
    cefr: CEFR,
    ru: STR,                      // 1–3 main Russian translations, comma-separated
    kz: STR,                      // 1–3 main Kazakh translations, comma-separated
    examples: S('ARRAY', { items: S('OBJECT', { properties: { en: STR, ru: STR, kz: STR }, required: ['en', 'ru', 'kz'] }) }),
    synonyms: STR_ARR,
    collocations: STR_ARR,
    academic: S('BOOLEAN'),       // true if useful for IELTS essays (academic register)
  },
  required: ['word', 'pos', 'cefr', 'ru', 'kz', 'examples', 'synonyms', 'collocations', 'academic'],
});

const CARD_RULES = `For each word give:
- pos: part of speech in English (noun, verb, adjective, adverb, phrasal verb, phrase…)
- cefr: approximate CEFR level of the most common meaning
- ru / kz: 1–3 short translations of the main meaning(s), comma-separated
- examples: 2–3 IELTS-style sentences (academic or everyday-formal), each translated to ru and kz
- synonyms: 2–4 synonyms of similar level or one level higher (single words or short phrases)
- collocations: 3–5 common collocations (e.g. "make a decision", "heavily dependent on")
- academic: true if the word is good for IELTS Writing Task 2 / academic texts.
If the input has a typo, correct it in "word".`;

/** One word → full card. */
export function wordCard(word) {
  return {
    system: `You are a precise bilingual lexicographer for IELTS learners.\n${LEARNER}\n${STYLE}`,
    user: `Create a vocabulary card for the English word or phrase: "${word}".\n${CARD_RULES}`,
    schema: WORD_CARD,
    cardWords: [word], single: true, // shared per-word card cache
    check: (d) => cardProblem(d),
    temperature: 0.3,
  };
}

// Minimum content of a card. The server stores a shared card only when it meets these (server/worker.js cardComplete).
// Synonyms: 0, because function words ("the", "of") have none; the prompt still asks for 2–4 when a word has them.
export const CARD_MIN = { examples: 2, synonyms: 0, collocations: 2 };

/** A card that is missing something the rules ask for: a short description, or null. */
export function cardProblem(c) {
  if (!String(c.word || '').trim() || !String(c.ru || '').trim() || !String(c.kz || '').trim()) return 'empty word or translation';
  if (c.examples.length < CARD_MIN.examples) return `only ${c.examples.length} examples`;
  if (c.examples.some((e) => !e.en.trim() || !e.ru.trim() || !e.kz.trim())) return 'an example without translation';
  if (c.collocations.length < CARD_MIN.collocations) return `only ${c.collocations.length} collocations`;
  return null;
}

/**
 * Several words → cards (in the app ≤10 per request; tools/warm-cache.mjs sends 25).
 * Strict: exactly one card per item, in the same order, each one as complete as the first —
 * the server stores a card under the requested word only when the order and the word match.
 */
export function wordBatch(words) {
  const n = words.length;
  return {
    system: `You are a precise bilingual lexicographer for IELTS learners.\n${LEARNER}\n${STYLE}`,
    user: `Create vocabulary cards for each of these ${n} English words/phrases:\n${words.map((w, i) => `${i + 1}. ${w}`).join('\n')}\n\n${CARD_RULES}

Strict rules for this list:
- Return exactly ${n} cards: card 1 for item 1, card 2 for item 2, … card ${n} for item ${n}. Never skip, merge, split or reorder items, and do not add other words.
- "word" in each card repeats its item exactly as written above (keep the same form and spelling; only fix an obvious typo).
- Every card must be equally complete and careful. The last card gets the same attention as the first: 2–3 examples (each with ru and kz), 2–4 synonyms (if the word has any) and 3–5 collocations — never shorter cards towards the end of the list.`,
    schema: S('OBJECT', { properties: { cards: S('ARRAY', { items: WORD_CARD }) }, required: ['cards'] }),
    cardWords: words, // shared per-word card cache
    check: (d) => {
      if (d.cards.length !== n) return `expected ${n} cards, got ${d.cards.length}`;
      for (const [i, c] of d.cards.entries()) {
        const p = cardProblem(c);
        if (p) return `card ${i + 1} (${c.word}): ${p}`;
      }
      return null;
    },
    temperature: 0.3,
  };
}

/** Learner writes a sentence with the word → AI checks it. */
export function checkSentence(word, meaning, sentence) {
  return {
    system: `You are a kind but exact English teacher.\n${LEARNER}\n${STYLE}`,
    user: `Target word: "${word}" (meaning: ${meaning}).
Learner's sentence: "${sentence}"

Check grammar, word choice and whether the target word is used correctly and naturally.
- correct: true only if the sentence is grammatical AND the target word is used correctly.
- usesWord: true if the target word (any form) is in the sentence.
- corrected: the corrected sentence (same as input if already correct).
- better: a more natural B2–C1 version of the same idea.
- explanationRu / explanationKz: 1–3 short sentences explaining the mistakes (or praise briefly if correct).
- errorType: main mistake category.`,
    schema: S('OBJECT', {
      properties: {
        correct: S('BOOLEAN'), usesWord: S('BOOLEAN'), corrected: STR, better: STR,
        explanationRu: STR, explanationKz: STR,
        errorType: S('STRING', { enum: ['none', 'vocab', 'tenses', 'articles', 'prepositions', 'word-order', 'agreement', 'word-forms', 'spelling', 'other'] }),
      },
      required: ['correct', 'usesWord', 'corrected', 'better', 'explanationRu', 'explanationKz', 'errorType'],
    }),
    temperature: 0.2,
  };
}

// ---------- Grammar ----------

/** One exercise. For mc/contrast: options + answer = exact text of the right option.
 *  For gap/correct/rewrite: answer = best answer, accepted = other correct variants. */
const EXERCISE = S('OBJECT', {
  properties: {
    type: S('STRING', { enum: ['mc', 'gap', 'correct', 'rewrite', 'contrast'] }),
    question: STR,
    options: STR_ARR,
    answer: STR,
    accepted: STR_ARR,
    explanationRu: STR,
    explanationKz: STR,
  },
  required: ['type', 'question', 'options', 'answer', 'accepted', 'explanationRu', 'explanationKz'],
});

const EXERCISE_RULES = `Exercise types:
- "mc": multiple choice. "question" has a gap "___". 3–4 "options"; "answer" is the exact text of the correct option.
- "contrast": choose between similar structures (e.g. "I have lived / I lived"). 2–4 options, "answer" = exact option text. The question may ask which sentence is correct or what the difference is.
- "gap": "question" has one gap "___" and the base word in brackets if needed, e.g. "She ___ (work) here since 2019." "answer" = words for the gap only. "options" = [].
- "correct": "question" is a sentence with ONE typical mistake. "answer" = the full corrected sentence. "options" = [].
- "rewrite": "question" = instruction + sentence, e.g. "Rewrite using the passive: People speak English here." "answer" = full rewritten sentence. "options" = [].
For gap/correct/rewrite put 1–4 other fully correct variants in "accepted" (contractions, alternative word order). For mc/contrast "accepted" = [].
explanationRu / explanationKz: 1–2 short sentences: why this answer is right (and why the typical wrong one is wrong).
Topics: everyday life and, for B1+ topics, typical IELTS themes (education, environment, technology, health, work, cities, society).`;

/**
 * Vocabulary limit for grammar material: the words must not be harder than the grammar.
 * A learner who studies an A2 topic must understand every word of the examples.
 */
function vocabRule(level) {
  if (level === 'A2') return `VOCABULARY LEVEL (strict): this is an A2 (elementary / pre-intermediate) topic.
- Use ONLY very common A1–A2 words: family, friends, home, school, work, food, shops, weather, sport, hobbies, travel, daily routine.
- Short simple sentences (5–12 words). No academic or IELTS vocabulary, no idioms, no phrasal verbs above A2, no rare words.
- If a word might be unknown to an A2 learner, replace it with an easier one. Ignore any other rule about "IELTS topics" or "academic" examples.`;
  if (level === 'B1') return `VOCABULARY LEVEL: this is a B1 (intermediate) topic.
- Use A1–B1 words only; everyday and simple study/work topics. Sentences up to about 15 words.
- Avoid B2/C1 academic vocabulary and idioms. The grammar must be the only new thing.`;
  return `VOCABULARY LEVEL: this is a ${level} topic. Use words up to B2; IELTS-style topics are fine, but avoid rare C1/C2 words.`;
}

/** Compact topic list for the model: "group: id, id, …" (ids are self-explanatory; about 3× fewer tokens than "id: title" lines). */
function topicIndex(topics) {
  const groups = {};
  for (const x of topics) (groups[x.group || 'other'] ||= []).push(x.id);
  return Object.entries(groups).map(([g, ids]) => `${g}: ${ids.join(', ')}`).join('\n');
}

function checkExercises(list) {
  for (const [i, e] of list.entries()) {
    if (e.type === 'mc' || e.type === 'contrast') {
      if (e.options.length < 2) return `exercise ${i} has no options`;
      if (!e.options.includes(e.answer)) return `exercise ${i}: answer is not one of the options`;
    } else if (!e.answer.trim()) return `exercise ${i}: empty answer`;
    if (e.type === 'gap' && !e.question.includes('___')) return `exercise ${i}: gap without ___`;
  }
  return null;
}

/** Full lesson for a topic: explanation, examples, 10 exercises, 5-question test. */
export function grammarLesson(topic) {
  return {
    system: `You are an experienced IELTS grammar teacher for Russian- and Kazakh-speaking students.\n${LEARNER}\n${STYLE}`,
    user: `Create a compact lesson on the grammar topic: "${topic.title}" (level ${topic.level}). ${topic.desc || ''}

1. explanation:
   - whenRu / whenKz: when to use it (2–4 short sentences).
   - formula: the form/pattern in English, e.g. "have/has + V3 (past participle)". Use new lines for several patterns.
   - mistakesRu / mistakesKz: 2–4 typical mistakes of Russian/Kazakh speakers, each as "❌ wrong → ✅ right — short reason".
   - tipRu: one short memory tip in Russian.
2. examples: 3–5 example sentences with ru and kz translation.
3. exercises: exactly 10, mixing all types (at least 3 mc, 2 gap, 2 correct, 1 rewrite, 2 contrast). Order from easier to harder.
4. test: exactly 5 new questions for a mini-test (types mc, gap or contrast), different from the exercises.

${EXERCISE_RULES}

${vocabRule(topic.level)}
The same vocabulary limit applies to the examples, exercises, test and the English parts of "mistakes".`,
    schema: S('OBJECT', {
      properties: {
        explanation: S('OBJECT', {
          properties: { whenRu: STR, whenKz: STR, formula: STR, mistakesRu: STR_ARR, mistakesKz: STR_ARR, tipRu: STR },
          required: ['whenRu', 'whenKz', 'formula', 'mistakesRu', 'mistakesKz', 'tipRu'],
        }),
        examples: S('ARRAY', { items: S('OBJECT', { properties: { en: STR, ru: STR, kz: STR }, required: ['en', 'ru', 'kz'] }) }),
        exercises: S('ARRAY', { items: EXERCISE }),
        test: S('ARRAY', { items: EXERCISE }),
      },
      required: ['explanation', 'examples', 'exercises', 'test'],
    }),
    check: (d) => {
      if (d.exercises.length < 8) return 'too few exercises';
      if (d.test.length < 4) return 'too few test questions';
      return checkExercises(d.exercises) || checkExercises(d.test);
    },
    temperature: 0.5,
  };
}

/**
 * A fresh practice set for a repeated topic: 10 exercises + a 5-question test, new sentences each round.
 * The round number is part of the prompt, so every round is a different shared answer (made once, served to all learners).
 */
const PRACTICE_THEMES = ['shopping and money', 'sport and health', 'travel and transport', 'school and university', 'work and jobs',
  'food and cooking', 'technology and the internet', 'nature and the environment', 'cities and buildings', 'film, music and art',
  'history and inventions', 'family and friends', 'science and medicine', 'news and media', 'weather and seasons', 'hobbies and free time'];

export function grammarPractice(topic, round, avoid = []) {
  // Different situations every round, and the questions of the previous set to stay away from.
  const themes = [0, 5, 11].map((k) => PRACTICE_THEMES[(round * 3 + k) % PRACTICE_THEMES.length]).join('; ');
  return {
    system: `You are an experienced IELTS grammar teacher for Russian- and Kazakh-speaking students.\n${LEARNER}\n${STYLE}`,
    user: `Grammar topic: "${topic.title}" (level ${topic.level}). ${topic.desc || ''}
The learner has already studied this topic. Write practice set number ${round + 1}: completely NEW sentences and situations (not the usual textbook examples), so a learner who repeats the topic never sees the same questions.
Take the situations mainly from these themes: ${themes}. Avoid the classic textbook sentences (e.g. "English is spoken…", "The house was built…").
${avoid.length ? `The learner has already done these questions. Do not repeat them or their sentences:\n${avoid.map((q) => `- ${q}`).join('\n')}\n\n` : ''}1. exercises: exactly 10, mixing all types (at least 3 mc, 2 gap, 2 correct, 1 rewrite, 2 contrast). Order from easier to harder.
2. test: exactly 5 questions for a mini-test (types mc, gap or contrast), different from the exercises.

${EXERCISE_RULES}

${vocabRule(topic.level)}`,
    schema: S('OBJECT', {
      properties: { exercises: S('ARRAY', { items: EXERCISE }), test: S('ARRAY', { items: EXERCISE }) },
      required: ['exercises', 'test'],
    }),
    check: (d) => {
      if (d.exercises.length < 8) return 'too few exercises';
      if (d.test.length < 4) return 'too few test questions';
      return checkExercises(d.exercises) || checkExercises(d.test);
    },
    temperature: 0.8,
  };
}

/** Spaced review: new exercises that target the same points as past mistakes. */
export function grammarReview(topic, mistakes) {
  return {
    system: `You are an IELTS grammar teacher.\n${LEARNER}\n${STYLE}`,
    user: `Topic: "${topic.title}" (${topic.level}).
The learner made these mistakes earlier:
${mistakes.map((m, i) => `${i + 1}. Question: ${m.question} | Correct answer: ${m.answer} | Learner answered: ${m.given || '(no answer)'}`).join('\n')}

Write exactly ${mistakes.length} NEW exercises, one for each mistake above and in the same order, that test the same grammar point with a different sentence.
Prefer types mc, gap and correct.

${EXERCISE_RULES}

${vocabRule(topic.level)}`,
    schema: S('OBJECT', { properties: { exercises: S('ARRAY', { items: EXERCISE }) }, required: ['exercises'] }),
    check: (d) => (d.exercises.length !== mistakes.length ? 'wrong number of exercises' : checkExercises(d.exercises)),
    temperature: 0.6,
  };
}

/** Placement test: 2 multiple-choice questions for each topic in the list. */
export function diagnostic(topics) {
  const ids = topics.map((t) => t.id);
  return {
    system: `You are an IELTS grammar examiner writing a placement test.\n${LEARNER}\n${STYLE}`,
    user: `Write a grammar diagnostic test: exactly 2 multiple-choice questions for EACH topic below (${topics.length * 2} questions in total).
Each question: one sentence with a gap "___", 3–4 options, exactly one correct. Distractors should be typical learner mistakes.
"topicId" must be the id from the list. "answer" = exact text of the correct option.
explanationRu: one short sentence why.

Topics:
${topics.map((t) => `- ${t.id}: ${t.title} (${t.level})`).join('\n')}`,
    schema: S('OBJECT', {
      properties: {
        questions: S('ARRAY', {
          items: S('OBJECT', {
            properties: { topicId: S('STRING', { enum: ids }), question: STR, options: STR_ARR, answer: STR, explanationRu: STR, explanationKz: STR },
            required: ['topicId', 'question', 'options', 'answer', 'explanationRu', 'explanationKz'],
          }),
        }),
      },
      required: ['questions'],
    }),
    check: (d) => {
      if (d.questions.length < topics.length) return 'too few questions';
      for (const q of d.questions) if (!q.options.includes(q.answer)) return 'answer not in options';
      return null;
    },
    temperature: 0.4,
  };
}

// ---------- Reading ----------

const WORDS_BY_LEVEL = { A2: '380–480', B1: '480–650', B2: '620–800', C1: '750–900' };
const TFNG = ['TRUE', 'FALSE', 'NOT GIVEN'];

/**
 * One request: estimate the original CEFR level, adapt/shorten the text to the
 * learner's level (facts from the source only), and write original IELTS-style questions.
 * Question types:
 *   tfng    – True / False / Not Given; options = ["TRUE","FALSE","NOT GIVEN"]
 *   mc      – multiple choice, 4 options
 *   gap     – sentence completion, NO MORE THAN TWO WORDS taken from the text
 *   heading – matching headings: one item per paragraph, same option list for all
 * paragraph = 0-based index of the paragraph with the answer; quote = exact words from it.
 */
export function readingSet({ title, paragraphs, level, siteName }) {
  return {
    system: `You are an IELTS Academic reading test writer and a careful editor.\n${LEARNER}\n${STYLE}`,
    user: `Source article (${siteName}): "${title}"
---
${paragraphs.join('\n\n')}
---

${readingTasks(level)}`,
    schema: READING_SET,
    check: readingCheck,
    temperature: 0.5,
  };
}

/**
 * Bank builder (tools/build-reading.mjs): several articles in ONE request, the same tasks for each one.
 * articles = [{ title, paragraphs, siteName }] → { texts: [readingSet answer, …] } in the same order.
 */
export function readingSets({ articles, level }) {
  const n = articles.length;
  return {
    system: `You are an IELTS Academic reading test writer and a careful editor.\n${LEARNER}\n${STYLE}`,
    user: `Below are ${n} source articles. Make a separate reading test from EACH of them.

${articles.map((a, i) => `ARTICLE ${i + 1} (${a.siteName}): "${a.title}"
---
${a.paragraphs.join('\n\n')}
---`).join('\n\n')}

For EACH article separately (use only the facts of that article):
${readingTasks(level)}

Return "texts": exactly ${n} objects, text 1 from ARTICLE 1, text 2 from ARTICLE 2${n > 2 ? ', and so on' : ''}.
Every text is complete and equally careful: the last one gets the same length, the same number of questions and the same quality of explanations as the first.`,
    schema: S('OBJECT', { properties: { texts: S('ARRAY', { items: READING_SET }) }, required: ['texts'] }),
    check: (d) => {
      if (d.texts.length !== n) return `expected ${n} texts, got ${d.texts.length}`;
      for (const [i, x] of d.texts.entries()) { const p = readingCheck(x) || readingBankProblem(x, level); if (p) return `text ${i + 1}: ${p}`; }
      return null;
    },
    temperature: 0.5,
  };
}

const contentWords = (s) => new Set(normText(s).split(' ').filter((w) => w.length > 3));
const quoteFound = (quote, para) => { const head = normText(quote).split(' ').slice(0, 6).join(' '); return !!head && normText(para).includes(head); };

/**
 * Fix proof quotes that are not in the passage (the model often copies them from the source article):
 * take the sentence of the passage that shares the most words with the quote. Heading quotes stay in
 * their own paragraph; other questions may move to another paragraph only on a very close match.
 * Changes `d` in place and returns how many quotes were fixed; quotes with no close sentence stay as they are.
 */
export function repairQuotes(d) {
  const sentences = d.paragraphs.map((p) => (p.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [p]).map((s) => s.trim()).filter(Boolean));
  let fixed = 0;
  for (const q of d.questions) {
    if (quoteFound(q.quote, d.paragraphs[q.paragraph])) continue;
    const want = contentWords(q.quote);
    if (want.size < 2) continue;
    const score = (s) => { const have = contentWords(s); let n = 0; for (const w of want) if (have.has(w)) n++; return n / want.size; };
    let best = null;
    sentences.forEach((list, pi) => list.forEach((s) => {
      const sc = score(s);
      const need = pi === q.paragraph ? 0.5 : 0.75;
      if (q.type === 'heading' && pi !== q.paragraph) return;
      if (sc >= need && (!best || sc > best.sc)) best = { s, pi, sc };
    }));
    if (best) { q.quote = best.s; q.paragraph = best.pi; fixed++; }
  }
  return fixed;
}

const normText = (s) => String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Stricter checks for texts that go into the bank (shown to every student): quotes really come from
 * the paragraph, gap answers are in the passage, all three TFNG answers and one heading per paragraph.
 */
// Shortest passage the bank accepts per level (only C1 so far: the model tends to over-shorten long passages).
const MIN_BANK_WORDS = { C1: 650 };

/**
 * Multiple choice where the right option gives itself away by length: clearly the longest
 * (3+ words longer than every wrong option and 1.6× their average). The bank had this in 8% of questions.
 */
export function mcLengthGiveaway(q) {
  const words = (s) => String(s).trim().split(/\s+/).length;
  const right = words(q.answer);
  const wrong = q.options.filter((o) => o !== q.answer).map(words);
  if (!wrong.length) return false;
  const avg = wrong.reduce((x, y) => x + y, 0) / wrong.length;
  return right - Math.max(...wrong) >= 3 && right >= 1.6 * avg;
}

export function readingBankProblem(d, level) {
  const words = d.paragraphs.join(' ').split(/\s+/).length;
  if (MIN_BANK_WORDS[level] && words < MIN_BANK_WORDS[level]) return `${level} passage too short (${words} words, need ${MIN_BANK_WORDS[level]}+)`;
  const paras = d.paragraphs.map(normText);
  const all = paras.join(' ');
  const qs = d.questions;
  const count = (t) => qs.filter((q) => q.type === t).length;
  if (count('tfng') !== 5 || count('mc') !== 3 || count('gap') !== 3) return `question mix tfng ${count('tfng')}, mc ${count('mc')}, gap ${count('gap')}`;
  if (count('heading') !== d.paragraphs.length) return `${count('heading')} headings for ${d.paragraphs.length} paragraphs`;
  for (const a of TFNG) if (!qs.some((q) => q.type === 'tfng' && q.answer === a)) return `no ${a} statement`;
  for (const [i, q] of qs.entries()) {
    if (!String(q.explanationRu || '').trim() || !/[а-яё]/i.test(q.explanationRu) || !String(q.explanationKz || '').trim()) return `question ${i + 1}: missing explanation`;
    if (q.type === 'mc' && q.options.length !== 4) return `question ${i + 1}: ${q.options.length} options`;
    if (q.type === 'mc' && mcLengthGiveaway(q)) return `question ${i + 1}: the correct option is much longer than the others`;
    if (q.type === 'gap') {
      if (q.answer.trim().split(/\s+/).length > 2) return `question ${i + 1}: gap answer longer than two words`;
      if (!all.includes(normText(q.answer))) return `question ${i + 1}: gap answer "${q.answer}" is not in the passage`;
    }
    const quote = normText(q.quote);
    // The quote must be in its paragraph (small differences in punctuation are fine): check its first 6 words.
    const head = quote.split(' ').slice(0, 6).join(' ');
    if (head && !(paras[q.paragraph] || '').includes(head)) return `question ${i + 1}: quote not found in paragraph ${q.paragraph + 1}`;
  }
  return null;
}

const READING_SET = S('OBJECT', {
  properties: {
    cefr: CEFR,
    title: STR,
    paragraphs: STR_ARR,
    questions: S('ARRAY', {
      items: S('OBJECT', {
        properties: {
          type: S('STRING', { enum: ['tfng', 'mc', 'gap', 'heading'] }),
          question: STR, options: STR_ARR, answer: STR, accepted: STR_ARR,
          paragraph: S('INTEGER'), quote: STR, explanationRu: STR, explanationKz: STR,
        },
        required: ['type', 'question', 'options', 'answer', 'accepted', 'paragraph', 'quote', 'explanationRu', 'explanationKz'],
      }),
    }),
  },
  required: ['cefr', 'title', 'paragraphs', 'questions'],
});

function readingCheck(d) {
  const n = d.paragraphs.length;
  if (n < 3 || n > 8) return 'wrong number of paragraphs';
  const words = d.paragraphs.join(' ').split(/\s+/).length;
  if (words < 200 || words > 1100) return 'passage length out of range';
  if (d.questions.length < 8) return 'too few questions';
  for (const [i, q] of d.questions.entries()) {
    if (q.paragraph < 0 || q.paragraph >= n) return `question ${i}: bad paragraph index`;
    if (q.type === 'tfng' && !TFNG.includes(q.answer)) return `question ${i}: bad TFNG answer`;
    if (q.type !== 'gap' && !q.options.includes(q.answer)) return `question ${i}: answer not in options`;
    if (q.type === 'gap' && (!q.question.includes('___') || !q.answer.trim())) return `question ${i}: bad gap`;
  }
  return null;
}

function readingTasks(level) {
  return `Tasks:
1. "cefr": estimate the CEFR level of the ORIGINAL article (A2, B1, B2, C1 or C2).
2. Rewrite it as a reading passage for a ${level} learner:
   - ${WORDS_BY_LEVEL[level] || '500–700'} words in ${level === 'C1' ? '5–7' : '4–6'} paragraphs ("paragraphs" array, plain text, no letters or headings).
   - Shorten and simplify where needed, but use ONLY facts that are in the source. Do not invent numbers, names or dates.
   - Keep an academic, neutral style. "title": a short title for the passage.${level === 'C1' ? `
   - C1 = the level of a real IELTS Academic passage: keep the academic vocabulary, complex sentences and hedging ("is thought to", "appears to"); do not simplify the ideas.
   - Length matters at C1: the passage MUST have 750–900 words (a real exam passage is this long). Keep almost all the facts, details and examples of the source; do not summarise it.` : ''}
3. "questions": original IELTS-style questions about YOUR passage, in this order:
   - 5 "tfng": statements in the order of the passage. Include at least one TRUE, one FALSE and one NOT GIVEN, in no fixed pattern
     (NOT GIVEN may be any statement, also the first one). options = ["TRUE","FALSE","NOT GIVEN"], answer = one of them.
     NOT GIVEN means the passage does not say it (not the same as FALSE).
   - 3 "mc": question + 4 options, answer = exact text of the correct option.
     All 4 options must look equally likely without reading the passage: the same length (within 2–3 words), the same grammar and the same
     level of detail. The correct option must not stand out as the longest or the most precise one; give the wrong options details too
     (names, numbers, reasons from the passage, but wrong). Do not copy the passage's words only into the correct option.
   - 3 "gap": a sentence that paraphrases the passage with one gap "___". answer = NO MORE THAN TWO WORDS copied exactly from the passage. options = []. accepted = other correct spellings (or []).
   - one "heading" item for EVERY paragraph, in paragraph order. question = "Paragraph" + letter (A, B, C…). options = the same list for all heading items: one correct heading per paragraph plus 2 extra distractors. answer = exact text of the correct heading.
     All headings are short noun phrases of similar length (3–8 words) and style; the 2 distractors are about the topic of the passage
     (a plausible but wrong main idea), not obviously off-topic. A heading sums up the main idea, it does not repeat the first sentence word for word.
   For every question:
   - "paragraph": 0-based index of the paragraph where the answer is.
   - "quote": the exact words (5–25 words) copied from that paragraph that prove the answer. For NOT GIVEN, quote the most related sentence.
     Copy the quote word for word from YOUR rewritten passage ("paragraphs"), never from the source article: the student sees only your passage.
   - "explanationRu" / "explanationKz": 1–2 short sentences why the answer is correct (for NOT GIVEN: what is missing in the text).
   - "accepted": [] unless type is "gap".${level === 'C1' ? `
   For C1 make the questions as hard as in the real exam: statements and options paraphrase the passage instead of repeating its words,
   wrong options are plausible (they use words from the passage but change the meaning), and FALSE vs NOT GIVEN needs careful reading.` : ''}`;
}

/** Tapped word in a reading text → short meaning in context. */
export function wordInContext(word, sentence) {
  return {
    system: `You are a concise bilingual dictionary for an IELTS learner.\n${LEARNER}\n${STYLE}`,
    user: `Word: "${word}"
Sentence: "${sentence}"

Give the dictionary form ("lemma", e.g. "increased" → "increase"), part of speech, CEFR level,
and the meaning IN THIS SENTENCE: "ru" and "kz" (1–3 words each), plus "noteRu": one short hint if useful (or "").`,
    schema: S('OBJECT', {
      properties: { lemma: STR, pos: STR, cefr: CEFR, ru: STR, kz: STR, noteRu: STR },
      required: ['lemma', 'pos', 'cefr', 'ru', 'kz', 'noteRu'],
    }),
    temperature: 0.2,
  };
}

// ---------- Writing (Task 2) ----------

export const ESSAY_TYPES = {
  opinion: 'Opinion (agree or disagree)',
  discussion: 'Discuss both views and give your opinion',
  advantages: 'Advantages and disadvantages',
  problem: 'Problem and solution (causes / effects / solutions)',
  twopart: 'Two-part question',
};

/** Three original IELTS Task 2 questions for a theme and essay type. */
export function essayTopics({ theme, type }) {
  return {
    system: `You write original IELTS Academic Writing Task 2 questions.\n${LEARNER}`,
    user: `Write 3 different, original IELTS Writing Task 2 questions.
Theme: ${theme}. Essay type: ${ESSAY_TYPES[type] || 'any'}.
Each "prompt" must look like a real exam question: 1–3 sentences of context and the exact task
(e.g. "To what extent do you agree or disagree?", "Discuss both views and give your own opinion.").
Do not copy published exam questions. "summaryRu": what the question asks, in one short Russian sentence.`,
    schema: S('OBJECT', {
      properties: { topics: S('ARRAY', { items: S('OBJECT', { properties: { prompt: STR, summaryRu: STR }, required: ['prompt', 'summaryRu'] }) }) },
      required: ['topics'],
    }),
    check: (d) => (d.topics.length < 1 ? 'no topics' : null),
    temperature: 0.9,
  };
}

/** How a real Task 2 question of each type ends (used to check the topic bank). */
const TYPE_ENDINGS = {
  opinion: /agree or disagree|your (own )?opinion|to what extent/i,
  discussion: /discuss both (these )?views|both views/i,
  advantages: /advantages?|disadvantages?|outweigh|positive or (a )?negative/i,
  problem: /problems?|causes?|solutions?|effects?|measures|solve|reasons?|dangers?|combat|tackle|address|overcome|consequences|impact/i,
  // Two questions: two question marks, or two parts joined by "and/or" ("Why …, and what …?").
  twopart: /\?[^?]*\?|\b(and|or)\s+(what|how|why|is|are|should|do|does|can|could|which|who|to what)\b[^?]*\?/i,
};

/** One essay question that looks broken or too short/long: a description, or null. */
export function essayTopicProblem(x, type) {
  const p = String(x.prompt || '').trim();
  if (p.length < 90 || p.length > 520) return `prompt length ${p.length}`;
  if (!/[а-яё]/i.test(x.summaryRu || '')) return 'summaryRu is not Russian';
  if (TYPE_ENDINGS[type] && !TYPE_ENDINGS[type].test(p)) return `does not read like a "${type}" question`;
  return null;
}

/**
 * Topic bank for tools/warm-cache.mjs: `n` questions of EVERY essay type for one theme in one request
 * (saved to data/writing/<theme>.json; the app shows 3 at a time and asks the AI only after the bank).
 */
export function essayTopicBank({ theme, n }) {
  const types = Object.keys(ESSAY_TYPES);
  return {
    system: `You write original IELTS Academic Writing Task 2 questions.\n${LEARNER}`,
    user: `Theme: ${theme}.
Write ${n} different, original IELTS Writing Task 2 questions for EACH of these ${types.length} essay types, in this order:
${types.map((k, i) => `${i + 1}. "${k}": ${ESSAY_TYPES[k]}`).join('\n')}

Return "sets": exactly ${types.length} objects in the order above, each with "type" (the key in quotes) and "topics": exactly ${n} questions.
Each "prompt" must look like a real exam question: 1–3 sentences of context and the exact task
(e.g. "To what extent do you agree or disagree?", "Discuss both views and give your own opinion.",
"Do the advantages outweigh the disadvantages?", "What are the causes of this problem and what measures could be taken?",
two-part: two direct questions). Do not copy published exam questions.
"summaryRu": what the question asks, in one short Russian sentence.

Quality rules for the whole list:
- All ${types.length * n} questions are different: different sub-topics of "${theme}", different situations and wording. No question repeats another in other words.
- The last question of the last type gets the same care as the first one: full exam wording, never shorter or simpler towards the end.`,
    schema: S('OBJECT', {
      properties: {
        sets: S('ARRAY', {
          items: S('OBJECT', {
            properties: {
              type: S('STRING', { enum: types }),
              topics: S('ARRAY', { items: S('OBJECT', { properties: { prompt: STR, summaryRu: STR }, required: ['prompt', 'summaryRu'] }) }),
            },
            required: ['type', 'topics'],
          }),
        }),
      },
      required: ['sets'],
    }),
    check: (d) => {
      if (d.sets.length !== types.length) return `expected ${types.length} sets, got ${d.sets.length}`;
      const seen = new Set();
      for (const [i, set] of d.sets.entries()) {
        if (set.type !== types[i]) return `set ${i + 1} is "${set.type}", expected "${types[i]}"`;
        if (set.topics.length !== n) return `${set.type}: ${set.topics.length} questions, expected ${n}`;
        for (const [j, x] of set.topics.entries()) {
          const p = essayTopicProblem(x, set.type);
          if (p) return `${set.type} #${j + 1}: ${p}`;
          const key = x.prompt.toLowerCase().replace(/[^a-z]/g, '').slice(0, 70);
          if (seen.has(key)) return `${set.type} #${j + 1}: repeats another question`;
          seen.add(key);
        }
      }
      return null;
    },
    temperature: 0.9,
  };
}

const ERROR_CATEGORIES = ['tenses', 'articles', 'prepositions', 'word-order', 'agreement', 'word-forms', 'vocab', 'verb-patterns',
  'modals', 'conditionals', 'passive', 'relative-clauses', 'linking', 'punctuation', 'spelling', 'academic-style', 'other'];
const BAND = S('OBJECT', { properties: { band: S('NUMBER'), commentRu: STR, commentKz: STR }, required: ['band', 'commentRu', 'commentKz'] });

/**
 * Examiner-style feedback on a Task 2 essay.
 * topics: [{id, title}] from the grammar catalog so each mistake can be linked to a topic for spaced review.
 */
export function essayFeedback({ prompt, essay, words, topics, guided = null }) {
  // Essay with help: the learner followed a plan for a target band; also return a corrected essay and a structure check.
  const target = guided ? Math.min(9, guided.level + 0.5) : 7;
  const schema = {
    criteria: S('OBJECT', { properties: { tr: BAND, cc: BAND, lr: BAND, gra: BAND }, required: ['tr', 'cc', 'lr', 'gra'] }),
    summaryRu: STR,
    strengthsRu: STR_ARR,
    errors: S('ARRAY', {
      items: S('OBJECT', {
        properties: {
          original: STR, correction: STR, explanationRu: STR, explanationKz: STR,
          category: S('STRING', { enum: ERROR_CATEGORIES }), topicId: STR, // one of the ids below or "none" (checked in the app)
        },
        required: ['original', 'correction', 'explanationRu', 'explanationKz', 'category', 'topicId'],
      }),
    }),
    upgrades: S('ARRAY', {
      items: S('OBJECT', {
        properties: { original: STR, better: STR, level: S('STRING', { enum: ['B2', 'C1'] }), noteRu: STR },
        required: ['original', 'better', 'level', 'noteRu'],
      }),
    }),
    improvedParagraph: S('OBJECT', {
      properties: { index: S('INTEGER'), original: STR, improved: STR, changesRu: STR_ARR },
      required: ['index', 'original', 'improved', 'changesRu'],
    }),
  };
  if (guided) {
    schema.correctedEssay = STR;
    schema.structure = S('ARRAY', {
      items: S('OBJECT', { properties: { part: STR, ok: S('BOOLEAN'), noteRu: STR }, required: ['part', 'ok', 'noteRu'] }),
    });
  }
  const guidedTask = guided ? `
The learner wrote this essay WITH HELP: essay type "${guided.typeTitle}", plan "${guided.planTitle}", target band ${guided.level}.
Planned paragraphs: ${guided.parts.join(' → ')}.
Also return:
- "correctedEssay": the whole essay with every language mistake fixed and the weak wording raised to about band ${target}.
  Keep the learner's ideas, arguments, examples and paragraph order; do not add new arguments. Paragraphs separated by an empty line.
- "structure": one item per planned paragraph, in order. "part" = the paragraph name as listed above,
  "ok" = true if the paragraph does its job in this plan (and the essay answers every part of the question),
  "noteRu" = one short sentence: what is good or what is missing (e.g. no clear opinion, no example, the second question is not answered).` : '';
  return {
    system: `You are an experienced IELTS Writing examiner and teacher. Use the official public IELTS Task 2 band descriptors
(Task Response, Coherence and Cohesion, Lexical Resource, Grammatical Range and Accuracy). Be honest and consistent; do not inflate bands.
${LEARNER}\n${STYLE}`,
    user: `Task 2 question:
"""${prompt}"""

Candidate's essay (${words} words${words < 250 ? ' — UNDER 250 WORDS, penalise Task Response as the descriptors require' : ''}):
"""${essay}"""

Return:
- "criteria": band 0–9 in steps of 0.5 for "tr", "cc", "lr", "gra", each with commentRu / commentKz (2–3 short sentences: main reason for the band and what to do to get +0.5).
- "summaryRu": 1–2 sentences overall.
- "strengthsRu": 2–3 short strengths.
- "errors": up to 12 most important language mistakes. "original" = the exact words copied from the essay (3–15 words),
  "correction" = the corrected version of the same fragment, "explanationRu" / "explanationKz" = one short sentence why,
  "category" = mistake type, "topicId" = the grammar topic from the list below that best matches the mistake, or "none" for vocabulary/spelling.
- "upgrades": 5–8 replacements of simple or repeated words/phrases with natural B2–C1 alternatives.
  "original" = exact words from the essay, "better" = the improved word or phrase (a short phrase, not a full sentence),
  "level" = "B2" or "C1", "noteRu" = when to use it.
- "improvedParagraph": choose the weakest body paragraph. "index" = its 0-based number among the essay paragraphs,
  "original" = that paragraph copied exactly, "improved" = the same ideas rewritten at Band ${target}+, "changesRu" = 2–3 short notes on what changed.${guidedTask}

Grammar topic ids by group (pick the best id for "topicId"):
${topicIndex(topics)}`,
    schema: S('OBJECT', { properties: schema, required: Object.keys(schema) }),
    check: (d) => {
      for (const k of ['tr', 'cc', 'lr', 'gra']) {
        const b = d.criteria[k].band;
        if (b < 0 || b > 9) return `band ${k} out of range`;
      }
      return null;
    },
    temperature: 0.3,
  };
}

// ---------- Speaking ----------

const SPEAK_CRIT = S('OBJECT', {
  properties: { fc: S('NUMBER'), lr: S('NUMBER'), gra: S('NUMBER'), p: S('NUMBER') },
  required: ['fc', 'lr', 'gra', 'p'],
});

const SPEAK_SYSTEM = `You are an experienced IELTS Speaking examiner and a supportive speaking coach.
Judge with the public IELTS Speaking band descriptors: Fluency and Coherence, Lexical Resource,
Grammatical Range and Accuracy, Pronunciation. Be honest; do not inflate bands. Judge only what you hear.
${LEARNER}\n${STYLE}`;

const speakQuestion = ({ part, question, cue }) => `IELTS Speaking Part ${part}. ${cue ? `Cue card: "${cue.task}" — points: ${cue.points.join('; ')}.` : `Examiner's question: "${question}"`}`;
const speakMetrics = (m) => `Measured on the device: answer length ${m.durationSec} s, speaking time ${m.speakingSec} s, ${m.pauses} pauses longer than 1.5 s (longest ${m.longestPauseSec} s).`;

/**
 * One spoken answer (audio) → transcript + feedback.
 * The model listens to the recording itself, so it can judge pronunciation, pauses and fillers.
 * metrics: measured on the device (duration, speaking time, long pauses).
 */
export function speakingAnswer({ part, question, cue, targetBand, metrics, mode, topics }) {
  return {
    system: SPEAK_SYSTEM,
    user: `${speakQuestion({ part, question, cue })}
Candidate's target band: ${targetBand}.
${speakMetrics(metrics)}

Listen to the attached recording of the candidate's answer and return:
${speakFields({ part, targetBand, mode })}

Grammar topic ids by group (pick the best id for "topicId"):
${topicIndex(topics)}`,
    schema: SPEAK_ANSWER,
    check: (d) => {
      for (const k of ['fc', 'lr', 'gra', 'p']) if (d.estimate[k] < 0 || d.estimate[k] > 9) return 'estimate out of range';
      return null;
    },
    temperature: 0.2,
  };
}

/**
 * Several spoken answers of a Speaking test in one request (exam mode: no model answers).
 * items: [{ part, question, cue, metrics }]. The recordings are attached in the same order,
 * each after a "Recording #n" label (see js/speaking/state.js analyzeGroup).
 */
export function speakingAnswers({ items, targetBand, topics }) {
  return {
    system: SPEAK_SYSTEM,
    user: `Candidate's target band: ${targetBand}.
Below are ${items.length} answers from one IELTS Speaking test. After this text you will find ${items.length} recordings,
each one labelled "Recording #n". Judge every recording on its own, only by what you hear in it.

${items.map((it, i) => `#${i + 1} ${speakQuestion(it)}\n${speakMetrics(it.metrics)}`).join('\n\n')}

Return "answers": exactly ${items.length} objects, in the same order (#1 first). For each recording:
${speakFields({ mode: 'test' })}

Grammar topic ids by group (pick the best id for "topicId"):
${topicIndex(topics)}`,
    schema: S('OBJECT', { properties: { answers: S('ARRAY', { items: SPEAK_ANSWER }) }, required: ['answers'] }),
    check: (d) => {
      if (d.answers.length !== items.length) return `expected ${items.length} answers, got ${d.answers.length}`;
      for (const a of d.answers) for (const k of ['fc', 'lr', 'gra', 'p']) if (a.estimate[k] < 0 || a.estimate[k] > 9) return 'estimate out of range';
      return null;
    },
    temperature: 0.2,
  };
}

/** What to return for one spoken answer (shared by the single and the group request). */
function speakFields({ part, targetBand, mode }) {
  return `- "transcript": exactly what the candidate said, word for word, INCLUDING fillers (um, uh, er, like, you know) and repetitions. Do NOT correct grammar. Write "" if there is no speech.
- "onTopic": true if the answer addresses the question.
- "fillers": filler words/sounds used and how many times.
- "pronunciation": up to 5 words or sounds that were unclear or wrongly stressed: "word", "issueRu" (what was wrong, e.g. stress on the wrong syllable, the "th" sound), "tipRu" (how to say it). Use [] if pronunciation was clear.
- "errors": up to 6 most important grammar or word-choice mistakes: "original" (exact words from the transcript), "correction", "explanationRu", "explanationKz", "category", "topicId" (grammar topic from the list, or "none").
- "upgrades": up to 4 simple words/phrases from the answer with natural B2–C1 alternatives ("original", "better", "level" B2/C1, "noteRu").
- "estimate": a rough band for THIS answer only for fc, lr, gra, p (0–9, steps of 0.5).
- "feedbackRu" / "feedbackKz": 2–3 short sentences: what was good and the single most important thing to improve.
- "tipRu": one concrete tip for the next answer (for example: add a reason with "because" and an example).
- "modelAnswer": ${mode === 'practice' ? `a natural model answer to the same question at about band ${Math.min(9, targetBand + 0.5)}, ${part === 2 ? '170–220 words, covering every point on the card' : part === 3 ? '70–110 words' : '35–60 words'}, sounding like spoken English (contractions, simple linking).` : '"" (empty string).'}`;
}

const SPEAK_ANSWER = S('OBJECT', {
  properties: {
    transcript: STR,
    onTopic: S('BOOLEAN'),
    fillers: S('ARRAY', { items: S('OBJECT', { properties: { word: STR, count: S('INTEGER') }, required: ['word', 'count'] }) }),
    pronunciation: S('ARRAY', { items: S('OBJECT', { properties: { word: STR, issueRu: STR, tipRu: STR }, required: ['word', 'issueRu', 'tipRu'] }) }),
    errors: S('ARRAY', { items: S('OBJECT', {
      properties: { original: STR, correction: STR, explanationRu: STR, explanationKz: STR, category: S('STRING', { enum: ERROR_CATEGORIES }), topicId: STR },
      required: ['original', 'correction', 'explanationRu', 'explanationKz', 'category', 'topicId'] }) }),
    upgrades: S('ARRAY', { items: S('OBJECT', { properties: { original: STR, better: STR, level: S('STRING', { enum: ['B2', 'C1'] }), noteRu: STR }, required: ['original', 'better', 'level', 'noteRu'] }) }),
    estimate: SPEAK_CRIT,
    feedbackRu: STR, feedbackKz: STR, tipRu: STR, modelAnswer: STR,
  },
  required: ['transcript', 'onTopic', 'fillers', 'pronunciation', 'errors', 'upgrades', 'estimate', 'feedbackRu', 'feedbackKz', 'tipRu', 'modelAnswer'],
});

/** Whole test (text only): transcripts + per-answer notes → final bands for the four criteria. */
export function speakingReport({ answers, targetBand }) {
  return {
    system: `You are an experienced IELTS Speaking examiner. Use the public IELTS Speaking band descriptors.
Base the bands on ALL answers together, the way a real examiner does. Be honest and consistent.
${LEARNER}\n${STYLE}`,
    user: `Candidate's target band: ${targetBand}.
Below are the candidate's answers with the transcripts (fillers kept) and notes from listening to each recording.

${answers.map((a, i) => `#${i + 1} Part ${a.part} — Q: ${a.question}
Transcript: ${a.transcript || '(no speech)'}
Notes: ${a.notes}`).join('\n\n')}

Return:
- "criteria": "fc", "lr", "gra", "p" — each with "band" (0–9, steps of 0.5), "commentRu" and "commentKz" (2–3 short sentences: why this band and what to do for +0.5).
- "summaryRu": 2 short sentences overall.
- "strengthsRu": 2–3 short strengths.
- "prioritiesRu": the 3 most important things to practise next, each one short and concrete.`,
    schema: S('OBJECT', {
      properties: {
        criteria: S('OBJECT', { properties: { fc: BAND, lr: BAND, gra: BAND, p: BAND }, required: ['fc', 'lr', 'gra', 'p'] }),
        summaryRu: STR, strengthsRu: STR_ARR, prioritiesRu: STR_ARR,
      },
      required: ['criteria', 'summaryRu', 'strengthsRu', 'prioritiesRu'],
    }),
    check: (d) => {
      for (const k of ['fc', 'lr', 'gra', 'p']) { const b = d.criteria[k].band; if (b < 0 || b > 9) return 'band out of range'; }
      return null;
    },
    temperature: 0.2,
  };
}

/** Practice helper for Part 2: a short plan and topic vocabulary for a cue card. */
export function speakingPlan({ cue, targetBand }) {
  return {
    system: `You are an IELTS Speaking coach.\n${LEARNER}\n${STYLE}`,
    user: `Cue card: "${cue.task}" — points: ${cue.points.join('; ')}.
Help the candidate (target band ${targetBand}) prepare in 1 minute:
- "plan": 4 very short notes in English (2–6 words each), one per point on the card, with a concrete idea they could use.
- "vocabulary": 6 useful words or phrases (B2–C1) for this card, with "ru" translation.
- "tipRu": one short tip for this card.`,
    schema: S('OBJECT', {
      properties: {
        plan: STR_ARR,
        vocabulary: S('ARRAY', { items: S('OBJECT', { properties: { en: STR, ru: STR }, required: ['en', 'ru'] }) }),
        tipRu: STR,
      },
      required: ['plan', 'vocabulary', 'tipRu'],
    }),
    temperature: 0.6,
  };
}

const VOCAB_ITEM = S('OBJECT', { properties: { en: STR, ru: STR }, required: ['en', 'ru'] });
const hasRu = (s) => /[а-яё]/i.test(String(s || ''));

/** A list of {en, ru} pairs that is too short, has empty or repeated items: a description, or null. */
export function vocabProblem(list, min) {
  if (list.length < min) return `only ${list.length} items`;
  const seen = new Set();
  for (const v of list) {
    if (!String(v.en || '').trim() || !hasRu(v.ru)) return `empty or non-Russian item "${v.en}"`;
    const k = v.en.trim().toLowerCase();
    if (seen.has(k)) return `"${v.en}" twice`;
    seen.add(k);
  }
  return null;
}

/**
 * Speaking topic words for SEVERAL topics in one request (tools/warm-cache.mjs → data/speaking/vocab.json).
 * Same content as speakingVocab() for each topic. topics = [{ title, questions }].
 */
export function speakingVocabBank(topics) {
  const n = topics.length;
  return {
    system: `You are an IELTS Speaking coach.\n${LEARNER}\n${STYLE}`,
    user: `Here are ${n} IELTS Speaking topics with example questions:
${topics.map((tp, i) => `${i + 1}. "${tp.title}": ${tp.questions.slice(0, 3).join(' | ')}`).join('\n')}

For EACH topic give 8 natural words or short phrases (B1+ to C1) a candidate could use when talking about it,
each with a Russian translation "ru".
Return "items": exactly ${n} objects in the same order, each with "topic" (the title exactly as written above) and "vocabulary" (8 items).
Never skip or reorder topics. The last topic gets the same care as the first: 8 useful, topic-specific items, no generic filler words.`,
    schema: S('OBJECT', {
      properties: { items: S('ARRAY', { items: S('OBJECT', { properties: { topic: STR, vocabulary: S('ARRAY', { items: VOCAB_ITEM }) }, required: ['topic', 'vocabulary'] }) }) },
      required: ['items'],
    }),
    check: (d) => {
      if (d.items.length !== n) return `expected ${n} topics, got ${d.items.length}`;
      for (const [i, it] of d.items.entries()) {
        if (it.topic.trim().toLowerCase() !== topics[i].title.trim().toLowerCase()) return `topic ${i + 1} is "${it.topic}", expected "${topics[i].title}"`;
        const p = vocabProblem(it.vocabulary, 7);
        if (p) return `${it.topic}: ${p}`;
      }
      return null;
    },
    temperature: 0.5,
  };
}

/**
 * Part 2 plan for ONE cue card at every target band in one request (tools/warm-cache.mjs → data/speaking/plans.json).
 * Same content as speakingPlan() for each band.
 */
export function speakingPlanBank({ cue, bands }) {
  return {
    system: `You are an IELTS Speaking coach.\n${LEARNER}\n${STYLE}`,
    user: `Cue card: "${cue.task}" — points: ${cue.points.join('; ')}.
Help a candidate prepare in 1 minute. Make one version for EACH target band, in this order: ${bands.join(', ')}.
For each band:
- "plan": 4 very short notes in English (2–6 words each), one per point on the card, with a concrete idea they could use.
- "vocabulary": 6 useful words or phrases for this card, with "ru" translation. Match the band: simpler and safer for lower bands, more precise and idiomatic (C1) for higher bands.
- "tipRu": one short tip for this card at this band.
Return "plans": exactly ${bands.length} objects, each with "band" (the number) and the fields above. Every version is complete — the last one gets the same care as the first.`,
    schema: S('OBJECT', {
      properties: {
        plans: S('ARRAY', {
          items: S('OBJECT', {
            properties: { band: S('NUMBER'), plan: STR_ARR, vocabulary: S('ARRAY', { items: VOCAB_ITEM }), tipRu: STR },
            required: ['band', 'plan', 'vocabulary', 'tipRu'],
          }),
        }),
      },
      required: ['plans'],
    }),
    check: (d) => {
      if (d.plans.length !== bands.length) return `expected ${bands.length} plans, got ${d.plans.length}`;
      for (const [i, p] of d.plans.entries()) {
        if (p.band !== bands[i]) return `plan ${i + 1} is band ${p.band}, expected ${bands[i]}`;
        if (p.plan.length !== 4 || p.plan.some((x) => !x.trim() || x.split(/\s+/).length > 9)) return `band ${p.band}: plan should be 4 short notes`;
        const v = vocabProblem(p.vocabulary, 6);
        if (v) return `band ${p.band}: ${v}`;
        if (!hasRu(p.tipRu)) return `band ${p.band}: tipRu is not Russian`;
      }
      return null;
    },
    temperature: 0.6,
  };
}

/** Practice helper: useful topic vocabulary shown next to the questions. */
export function speakingVocab({ topicTitle, questions }) {
  return {
    system: `You are an IELTS Speaking coach.\n${LEARNER}\n${STYLE}`,
    user: `Speaking topic: "${topicTitle}". Example questions: ${questions.slice(0, 3).join(' | ')}
Give 8 natural words or short phrases (B1+ to C1) a candidate could use when talking about this topic,
each with a Russian translation "ru".`,
    schema: S('OBJECT', {
      properties: { vocabulary: S('ARRAY', { items: S('OBJECT', { properties: { en: STR, ru: STR }, required: ['en', 'ru'] }) }) },
      required: ['vocabulary'],
    }),
    temperature: 0.5,
  };
}
