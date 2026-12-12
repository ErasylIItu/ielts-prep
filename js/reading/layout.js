// How a reading text's questions are shown: the order of the questions and of their options.
// The AI leaves hints in its own order (checked on the bank, 365 texts, 2026-12-11):
//   - matching headings: 71% of the right headings stood at the same place as their paragraph,
//     and the 2 extra headings were almost always the last two;
//   - multiple choice: the right option was B in 57% of questions and D in under 1%;
//   - TFNG: the 1st statement was almost never NOT GIVEN, the 3rd was NOT GIVEN in 67%.
// So the options are shuffled here and the answers are checked by value (state.js isRight), never by position.
// Pure module (no DOM, no storage): also used by tools to check the bank.

/** Small seeded random generator (mulberry32 over a string hash): the same seed → the same order. */
export function seeded(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let x = Math.imul(h ^ (h >>> 15), 1 | h);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rnd = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Order for one attempt. Seed = text id + attempt number: reopening the text shows the same order,
 * every new attempt ("Try again") a new one.
 * - Questions of each type follow the passage (as in the exam): sorted by paragraph, and the order of
 *   questions about the same paragraph is random, so the AI's answer pattern (e.g. NOT GIVEN third) is gone.
 * - Multiple choice: options shuffled. TFNG keeps TRUE / FALSE / NOT GIVEN (the exam order).
 * - Matching headings: one shuffled list for all paragraphs.
 * Returns { order: question indexes, options: index → options to show, headings: the shared heading list }.
 */
export function layout(text) {
  const rnd = seeded(`${text.id}:${text.attempts || 0}`);
  const qs = text.questions;
  const key = shuffle(qs.map((_, i) => i), rnd);
  const rank = new Map(key.map((i, k) => [i, k]));
  const order = qs.map((_, i) => i).sort((a, b) => (qs[a].paragraph - qs[b].paragraph) || (rank.get(a) - rank.get(b)));
  const headings = shuffle([...new Set(qs.filter((q) => q.type === 'heading').flatMap((q) => q.options))], rnd);
  const options = qs.map((q) => (q.type === 'mc' ? shuffle(q.options, rnd) : q.type === 'heading' ? headings : q.options));
  return { order, options, headings };
}
