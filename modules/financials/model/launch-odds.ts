/**
 * "Names like this one": what became of real product names like a project's. Of the US trademark filings made
 * before a product was on sale (intent to use), how many names were put to use, and how many of the ones registered
 * were still registered 7.5 years later. The odds come from a table of points per answer, learned from those filings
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
  caveat: 'This counts names put to use, not products that made money.',
  accuracy: 'How accurate is this?',
} as const;

/** What a project keeps of it: the answers, and the odds as they stood that day, to compare with what the project did. */
export const LaunchReferenceSchema = z.object({
  /** The answer given to each question, by their ids in the table. */
  answers: z.record(z.string(), z.string()),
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

/** The points one outcome's odds add up from. */
export interface LaunchOddsPoints {
  base: number;
  /** The share of all the names it was learned on. */
  average: number;
  names: number;
  /** The first and the last year those names were filed. */
  filed: [from: number, to: number];
  /** By question, one for each of its answers, in their order. */
  points: Record<string, number[]>;
  /** What two answers add together, by the first question's answer and then the second's. */
  pairs?: { questions: [string, string]; points: number[][] }[];
}

/** The shape of launch-odds-table.json; a test reads the file against it. */
export interface LaunchOddsTable {
  version: string;
  questions: { id: string; label: string; answers: { id: string; label: string }[] }[];
  launch: LaunchOddsPoints;
  survival: LaunchOddsPoints;
  counted: [productType: string, filedBefore: string, filed: number, launched: number, registered: number, stillRegistered: number][];
}

/** The two questions `counted` has a row for each pair of answers to. */
export const COUNTED_QUESTIONS = ['productType', 'filedBefore'] as const;

/** The questions about the company, whose answers hold for its other projects too. */
export const COMPANY_QUESTIONS = ['company', 'filedBefore', 'launchRecord'] as const;

/** Fewer names than this say nothing about their kind. */
export const MIN_COUNTED = 30;

/** The answers the table still has. One it no longer knows is a question nobody has answered. */
export function knownAnswers({ questions }: LaunchOddsTable, given: LaunchAnswers): LaunchAnswers {
  return Object.fromEntries(
    questions.flatMap(({ id, answers }) => answers.filter((answer) => answer.id === given[id]).map((answer) => [id, answer.id])),
  );
}

/** The labels of the questions still without an answer. */
export function unanswered(table: LaunchOddsTable, given: LaunchAnswers): string[] {
  const known = knownAnswers(table, given);
  return table.questions.filter(({ id }) => known[id] === undefined).map(({ label }) => label);
}

/**
 * The odds (0-1) for these answers: a logistic of the base, each answer's points and those of each pair. Null until
 * every question has an answer.
 */
export function launchOdds(table: LaunchOddsTable, given: LaunchAnswers): Pick<LaunchReference, 'launch' | 'survival'> | null {
  const places = new Map(table.questions.map(({ id, answers }) => [id, answers.findIndex((answer) => answer.id === given[id])]));
  if ([...places.values()].includes(-1)) return null;
  const oddsOf = ({ base, points, pairs = [] }: LaunchOddsPoints) => {
    const singles = Object.entries(points).map(([id, each]) => each[places.get(id)!]!);
    const together = pairs.map(({ questions: [first, second], points: each }) => each[places.get(first)!]![places.get(second)!]!);
    return 1 / (1 + Math.exp(-[...singles, ...together].reduce((sum, point) => sum + point, base)));
  };
  return { launch: oddsOf(table.launch), survival: oddsOf(table.survival) };
}

/** "2,247 of 4,809 names for cosmetics and cleaning products, ...": the names behind the odds, by the two answers they are counted for. Null when they are too few. */
export function countedText({ questions, counted }: LaunchOddsTable, given: LaunchAnswers): string | null {
  const [type, before] = COUNTED_QUESTIONS;
  const row = counted.find(([productType, filedBefore]) => productType === given[type] && filedBefore === given[before]);
  if (!row || row[2] < MIN_COUNTED) return null;
  const labelOf = (question: string) => {
    const label = questions.find(({ id }) => id === question)?.answers.find(({ id }) => id === given[question])?.label ?? '';
    return label.charAt(0).toLowerCase() + label.slice(1);
  };
  const filings = labelOf(before);
  return LAUNCH_REFERENCE_TEXT.counted(row[3].toLocaleString('en-US'), row[2].toLocaleString('en-US'), labelOf(type), filings === 'none' ? 'no' : filings);
}

/** What the latest of these references says of the company, to start a new one from. */
export function companyAnswers(references: readonly LaunchReference[]): LaunchAnswers {
  const latest = references.toSorted((a, b) => a.at.localeCompare(b.at)).at(-1)?.answers ?? {};
  return Object.fromEntries(COMPANY_QUESTIONS.flatMap((id) => (latest[id] === undefined ? [] : [[id, latest[id]]])));
}
