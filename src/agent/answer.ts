export interface Passage {
  slug: string;
  title: string;
  category: string;
  body: string;
  score: number;
}

const STOP = new Set(
  "a an and are as at be by can do does for from how i if in is it me my of on or our the to was what when where which who why will with you your have has had many much any some long take takes get tell please want need".split(
    " ",
  ),
);

export const terms = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !STOP.has(w));

/** "invoice" and "invoices" count as the same word. */
const shares = (word: string, words: readonly string[]): boolean =>
  words.some((w) => w.startsWith(word) || word.startsWith(w));

/** True when a passage shares at least half of the question's words, so it is worth quoting. */
export function isRelevant(question: string, passage: Passage): boolean {
  const asked = terms(question);
  const found = terms(`${passage.title} ${passage.body}`);
  const hits = asked.filter((w) => shares(w, found));
  return asked.length > 0 && hits.length * 2 >= asked.length;
}

const sentences = (body: string): string[] =>
  body
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

/** The sentences of the best passages that share the most words with the question, in reading order. */
export function extractAnswer(
  question: string,
  passages: readonly Passage[],
  maxSentences = 3,
): string {
  const want = terms(question);
  const scored = passages.slice(0, 2).flatMap((p) =>
    sentences(p.body).map((text, index) => ({
      text,
      index,
      slug: p.slug,
      hits: terms(text).filter((w) => shares(w, want)).length,
    })),
  );
  const best = scored
    .filter((s) => s.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, maxSentences)
    .sort((a, b) => (a.slug === b.slug ? a.index - b.index : 0));
  const first = passages[0];
  if (best.length > 0) return best.map((s) => s.text).join(" ");
  return first ? (sentences(first.body)[0] ?? first.body) : "";
}
