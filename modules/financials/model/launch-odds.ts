/**
 * "Names like this one": what became of real product names like a project's. Of the US trademark filings made
 * before a product was on sale (intent to use) and allowed by the trademark office, how many names were put to use, and
 * how many of those were still registered 7.5 years later. The odds come from a table of points per answer, learned from those filings
 * by the scripts in `scripts/launch-odds/`; launch-odds-table.json carries its version and the years it was learned on.
 *
 * A Pippin model, not Cooper's, and a reference only. It says that a name was used, not that the product met its
 * objectives (Pc), so nothing fills a field from it and no result reads it.
 */

import * as z from '@/shared/lib/zod';

/** The words the reference is shown in, all in one place. */
export const LAUNCH_REFERENCE_TEXT = {
  title: 'Names like this one',
  launch: 'reached the market',
  survival: 'of those were still registered 7.5 years later',
  average: (percent: string) => `all names: ${percent}`,
  counted: (reached: string, names: string, productType: string, filings: string) =>
    `${reached} of ${names} names for ${productType}, from companies with ${filings} earlier filings, reached the market`,
  tested: (misses: readonly string[]) => `When tested, this was ${misses.join(', and ')}`,
  miss: (points: number, way: 'low' | 'high', names: string) => `about ${points} points too ${way} for ${names}`,
  caveat: 'Of names the US trademark office allowed. It counts names put to use, not products that made money.',
  accuracy: 'How accurate is this?',
  what: 'What it is, in a few words (optional)',
  known: (words: readonly string[]) => (words.length > 0 ? `Words that count: ${words.join(', ')}` : 'None of these words count'),
} as const;

/** What a project keeps of it: the answers, and the odds as they stood that day, to compare with what the project did. */
export const LaunchReferenceSchema = z.object({
  /** The answer given to each question, by their ids in the table. */
  answers: z.record(z.string(), z.string()),
  /** What the product is, in the person's words; absent when they gave none. */
  what: z.string().max(200).exactOptional(),
  /** The odds shown when it was saved (0-1): that the name reaches the market, and that it is then still registered. */
  launch: z.number().min(0).max(1),
  survival: z.number().min(0).max(1),
  /** The version of the table the odds came from. */
  version: z.string(),
  /** When it was saved (ISO 8601). */
  at: z.string(),
});
export type LaunchReference = z.output<typeof LaunchReferenceSchema>;
export type LaunchAnswers = LaunchReference['answers'];
type Given = Pick<LaunchReference, 'answers' | 'what'>;

/** The points one outcome's odds add up from. */
export interface LaunchOddsPoints {
  base: number;
  /** The share of all names that did, as it stood when the odds were learned: they are set to it. */
  average: number;
  names: number;
  /** The first and the last year those names were filed. */
  filed: [from: number, to: number];
  /** By question, one for each of its answers, in their order. */
  points: Record<string, number[]>;
  /** What two answers add together, by the first question's answer and then the second's. */
  pairs?: { questions: [string, string]; points: number[][] }[];
}

/** What the words of a description add to the odds. */
export interface LaunchWords {
  /** By word, in the singular: hundredths of a point for each outcome, null for one it was not learned for. */
  words: Record<string, [launch: number | null, survival: number | null]>;
  /** An everyday word, and the word of the filings that stands for it where it has no points of its own. */
  same: Record<string, string>;
}

/** The shape of launch-odds-table.json, with launch-odds-words.json as `described`; a test reads the files against it. */
export interface LaunchOddsTable {
  version: string;
  questions: {
    id: string;
    label: string;
    about: 'company' | 'name';
    answers: { id: string; label: string }[];
    /** With this answer to another question it has one possible answer, its first, and is not asked. */
    skippedBy?: { question: string; answer: string };
  }[];
  launch: LaunchOddsPoints;
  survival: LaunchOddsPoints;
  /** Names filed in years old enough to know, and how many of them launched. */
  counted: [productType: string, filedBefore: string, filed: number, launched: number][];
  described: LaunchWords;
}

/** The two questions `counted` has a row for each pair of answers to. */
export const COUNTED_QUESTIONS = ['productType', 'filedBefore'] as const;

/** Fewer names than this say nothing about their kind. */
export const MIN_COUNTED = 30;

/** The answers the table still has, and the one answer to each question they skip. One it no longer knows is a question nobody has answered. */
export function knownAnswers({ questions }: LaunchOddsTable, given: LaunchAnswers): LaunchAnswers {
  return Object.fromEntries(
    questions.flatMap(({ id, answers, skippedBy }) => {
      const skipped = skippedBy !== undefined && given[skippedBy.question] === skippedBy.answer;
      const known = skipped ? answers[0] : answers.find((answer) => answer.id === given[id]);
      return known ? [[id, known.id]] : [];
    }),
  );
}

/** The questions still to ask after these answers. */
export function askedQuestions({ questions }: LaunchOddsTable, given: LaunchAnswers): LaunchOddsTable['questions'] {
  return questions.filter(({ skippedBy }) => !skippedBy || given[skippedBy.question] !== skippedBy.answer);
}

/** The answers with one more, which answers the questions it skips and leaves open those it no longer does. */
export function withAnswer({ questions }: LaunchOddsTable, given: LaunchAnswers, question: string, answer: string): LaunchAnswers {
  const next = { ...given, [question]: answer };
  for (const { id, answers, skippedBy } of questions) {
    if (skippedBy?.question !== question) continue;
    if (answer === skippedBy.answer) next[id] = answers[0]!.id;
    else if (given[question] === skippedBy.answer) delete next[id];
  }
  return next;
}

/** The labels of the questions still without an answer. */
export function unanswered(table: LaunchOddsTable, given: LaunchAnswers): string[] {
  const known = knownAnswers(table, given);
  return table.questions.filter(({ id }) => known[id] === undefined).map(({ label }) => label);
}

/** "batteries" battery, "watches" watch, "bars" bar, "glass" glass: the rule the word list was made with. */
function singular(word: string): string {
  if (word.length > 4 && /ies?$/.test(word)) return word.replace(/ies?$/, 'y');
  if (word.length > 4 && /(ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  return word.length > 3 && /[^sui]s$/.test(word) ? word.slice(0, -1) : word;
}

const OUTCOMES = { launch: 0, survival: 1 } as const;

/** The words of a description that have points for this outcome, as the list has them, each with the points and the word as it was typed. */
function countedWords({ described: { words, same } }: LaunchOddsTable, what: string, outcome: keyof typeof OUTCOMES): { typed: string; points: number }[] {
  const pointsOf = (word: string | undefined) => (word !== undefined && Object.hasOwn(words, word) ? words[word]![OUTCOMES[outcome]] : null);
  const found = new Map<string, { typed: string; points: number }>();
  // "café" is cafe: the filings have no accents.
  for (const typed of what.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z]+/g) ?? []) {
    const word = singular(typed);
    const listed = pointsOf(word) === null && Object.hasOwn(same, word) ? same[word]! : word;
    const points = pointsOf(listed);
    if (points !== null && !found.has(listed)) found.set(listed, { typed, points });
  }
  return [...found.values()];
}

/** Says which words of a description the odds count. Null without one. */
export function wordsText(table: LaunchOddsTable, what = ''): string | null {
  if (!/[a-z]/i.test(what)) return null;
  const counted = new Set((['launch', 'survival'] as const).flatMap((outcome) => countedWords(table, what, outcome).map(({ typed }) => typed)));
  return LAUNCH_REFERENCE_TEXT.known([...counted]);
}

/**
 * The odds (0-1) for these answers: a logistic of the base, each answer's points, those of each pair, and what the
 * description's words add. Null until every question has an answer; the description may be missing.
 */
export function launchOdds(table: LaunchOddsTable, { answers: given, what = '' }: Given): Pick<LaunchReference, 'launch' | 'survival'> | null {
  const known = knownAnswers(table, given);
  const places = new Map(table.questions.map(({ id, answers }) => [id, answers.findIndex((answer) => answer.id === known[id])]));
  if ([...places.values()].includes(-1)) return null;
  const oddsOf = (outcome: keyof typeof OUTCOMES) => {
    const { base, points, pairs = [] } = table[outcome];
    const singles = Object.entries(points).map(([id, each]) => each[places.get(id)!]!);
    const together = pairs.map(({ questions: [first, second], points: each }) => each[places.get(first)!]![places.get(second)!]!);
    // Over the root of how many there are: a sum would count a long description for too much, a mean a single word.
    const words = countedWords(table, what, outcome);
    const said = words.length > 0 ? words.reduce((sum, word) => sum + word.points, 0) / 100 / Math.sqrt(words.length) : 0;
    return 1 / (1 + Math.exp(-[...singles, ...together, said].reduce((sum, point) => sum + point, base)));
  };
  return { launch: oddsOf('launch'), survival: oddsOf('survival') };
}

/** The label of the answer given to a question, as it reads inside a sentence. */
function labelOf(questions: LaunchOddsTable['questions'], given: LaunchAnswers, question: string): string {
  const label = questions.find(({ id }) => id === question)?.answers.find(({ id }) => id === given[question])?.label ?? '';
  return label.charAt(0).toLowerCase() + label.slice(1);
}

/**
 * The answers whose names the final scoring found 10 points off or more, on 500 names or more, so that a person sees it beside the
 * odds and not only on the Launch odds page. A test there holds this list to its numbers.
 */
export const LAUNCH_MISSES: readonly { outcome: 'launch' | 'survival'; question: (typeof COUNTED_QUESTIONS)[number]; answer: string; points: number; way: 'low' | 'high' }[] = [
  { outcome: 'survival', question: 'filedBefore', answer: '500+', points: 10, way: 'low' },
  { outcome: 'survival', question: 'productType', answer: '43', points: 10, way: 'high' },
];

/** What the final scoring found wrong with one of the odds for names with these answers, in one sentence; null for none. */
export function testedText({ questions }: LaunchOddsTable, given: LaunchAnswers, outcome: 'launch' | 'survival'): string | null {
  const misses = LAUNCH_MISSES.filter((miss) => miss.outcome === outcome && given[miss.question] === miss.answer).map(({ question, points, way }) => {
    const label = labelOf(questions, given, question);
    return LAUNCH_REFERENCE_TEXT.miss(points, way, question === 'productType' ? label : `companies with ${label} earlier filings`);
  });
  return misses.length > 0 ? LAUNCH_REFERENCE_TEXT.tested(misses) : null;
}

/** "2,247 of 4,809 names for cosmetics and cleaning products, ...": the names behind the odds, by the two answers they are counted for. Null when they are too few. */
export function countedText({ questions, counted }: LaunchOddsTable, given: LaunchAnswers): string | null {
  const [type, before] = COUNTED_QUESTIONS;
  const row = counted.find(([productType, filedBefore]) => productType === given[type] && filedBefore === given[before]);
  if (!row || row[2] < MIN_COUNTED) return null;
  const filings = labelOf(questions, given, before);
  return LAUNCH_REFERENCE_TEXT.counted(row[3].toLocaleString('en-US'), row[2].toLocaleString('en-US'), labelOf(questions, given, type), filings === 'none' ? 'no' : filings);
}

/** What the latest of these references says of the company, which holds for its other projects too, to start a new one from. */
export function companyAnswers({ questions }: LaunchOddsTable, references: readonly LaunchReference[]): LaunchAnswers {
  const latest = references.toSorted((a, b) => a.at.localeCompare(b.at)).at(-1)?.answers ?? {};
  return Object.fromEntries(questions.flatMap(({ id, about }) => (about === 'name' || latest[id] === undefined ? [] : [[id, latest[id]]])));
}
