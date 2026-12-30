import { describe, expect, it } from 'vitest';
import * as z from '@/shared/lib/zod';
import file from '../launch-odds-table.json';
import { LAUNCH_ODDS } from '../launch-odds-data';
import {
  COMPANY_QUESTIONS,
  COUNTED_QUESTIONS,
  companyAnswers,
  countedText,
  knownAnswers,
  launchOdds,
  unanswered,
  type LaunchOddsPoints,
  type LaunchOddsTable,
  type LaunchReference,
} from '../launch-odds';

const outcome = (points: Record<string, number[]>, base: number, extra: Partial<LaunchOddsPoints> = {}): LaunchOddsPoints => ({ base, average: 0.5, names: 100, filed: [2004, 2010], points, ...extra });

/** Two product types and two histories, small enough to add up by hand. */
const SMALL: LaunchOddsTable = {
  version: 'small',
  questions: [
    { id: 'productType', label: 'Product type', answers: [{ id: '3', label: 'Cosmetics' }, { id: '7', label: 'Machines' }] },
    { id: 'filedBefore', label: 'Trademarks filed before', answers: [{ id: '0', label: 'None' }, { id: '5-19', label: '5 to 19' }] },
  ],
  launch: outcome({ productType: [0.1, -0.3], filedBefore: [-0.1, 0.4] }, 0.2),
  survival: outcome({ productType: [0, Math.log(3)], filedBefore: [0, 0] }, 0),
  counted: [
    ['3', '5-19', 4809, 2247, 1414, 715],
    ['3', '0', 30, 12, 20, 10],
    ['7', '0', 29, 12, 20, 10],
  ],
};

describe('launchOdds', () => {
  it('adds the base and the points of each answer: 0.2 + 0.1 + 0.4 is 0.7, which is odds of 67%', () => {
    const odds = launchOdds(SMALL, { productType: '3', filedBefore: '5-19' })!;
    expect(odds.launch).toBeCloseTo(0.668188, 6);
    expect(odds.survival).toBe(0.5);
    // 0.2 - 0.3 - 0.1 is -0.2; and points of ln 3 are odds of 3 to 1.
    const machines = launchOdds(SMALL, { productType: '7', filedBefore: '0' })!;
    expect(machines.launch).toBeCloseTo(0.450166, 6);
    expect(machines.survival).toBeCloseTo(0.75, 12);
  });

  it('adds the points of a pair of answers, by the first question and then the second', () => {
    const table = { ...SMALL, launch: { ...SMALL.launch, pairs: [{ questions: ['productType', 'filedBefore'] as [string, string], points: [[0, 0.3], [-0.8, 0]] }] } };
    // 0.7 + 0.3 is 1, and -0.2 - 0.8 is -1.
    expect(launchOdds(table, { productType: '3', filedBefore: '5-19' })!.launch).toBeCloseTo(0.731059, 6);
    expect(launchOdds(table, { productType: '7', filedBefore: '0' })!.launch).toBeCloseTo(0.268941, 6);
    expect(launchOdds(table, { productType: '3', filedBefore: '0' })!.launch).toBeCloseTo(launchOdds(SMALL, { productType: '3', filedBefore: '0' })!.launch, 12);
  });

  it('is null until every question has an answer the table knows', () => {
    expect(launchOdds(SMALL, {})).toBeNull();
    expect(launchOdds(SMALL, { productType: '3' })).toBeNull();
    const gone = { productType: '99', filedBefore: '0', aQuestionOfAnOlderTable: 'yes' };
    expect(launchOdds(SMALL, gone)).toBeNull();
    expect(unanswered(SMALL, gone)).toEqual(['Product type']);
    expect(knownAnswers(SMALL, gone)).toEqual({ filedBefore: '0' });
  });
});

describe('countedText', () => {
  it('gives the counts behind the odds, for 30 names or more', () => {
    expect(countedText(SMALL, { productType: '3', filedBefore: '5-19' })).toBe('2,247 of 4,809 names for cosmetics, from companies with 5 to 19 earlier filings, reached the market');
    expect(countedText(SMALL, { productType: '3', filedBefore: '0' })).toBe('12 of 30 names for cosmetics, from companies with no earlier filings, reached the market');
    expect(countedText(SMALL, { productType: '7', filedBefore: '0' })).toBeNull();
    expect(countedText(SMALL, { productType: '7', filedBefore: '5-19' })).toBeNull();
    expect(countedText(SMALL, {})).toBeNull();
  });
});

describe('companyAnswers', () => {
  const reference = (at: string, answers: LaunchReference['answers']): LaunchReference => ({ answers, launch: 0.5, survival: 0.5, version: '1', at });

  it('takes what describes the company from the latest reference, and nothing about the product', () => {
    const older = reference('2026-11-01T00:00:00.000Z', { productType: '3', company: 'us-llc', filedBefore: '0', launchRecord: 'none' });
    const latest = reference('2026-12-01T00:00:00.000Z', { productType: '7', company: 'us-company', filedBefore: '5-19', name: 'new' });
    expect(companyAnswers([latest, older])).toEqual({ company: 'us-company', filedBefore: '5-19' });
    expect(companyAnswers([])).toEqual({});
  });
});

// The file is replaced when the odds are learned again, and nothing reads its shape at run time.
describe('launch-odds-table.json', () => {
  const Points = z.strictObject({
    base: z.number(),
    average: z.number().gt(0).lt(1),
    names: z.int().positive(),
    filed: z.tuple([z.int(), z.int()]),
    points: z.record(z.string(), z.array(z.number())),
    pairs: z.array(z.strictObject({ questions: z.tuple([z.string(), z.string()]), points: z.array(z.array(z.number())) })).exactOptional(),
  });
  const count = z.int().nonnegative();
  const Table = z.strictObject({
    version: z.string().min(1),
    questions: z.array(z.strictObject({ id: z.string().min(1), label: z.string().min(1), answers: z.array(z.strictObject({ id: z.string().min(1), label: z.string().min(1) })).min(2) })).min(1),
    launch: Points,
    survival: Points,
    counted: z.array(z.tuple([z.string(), z.string(), count, count, count, count])),
  });
  const { questions, counted } = LAUNCH_ODDS;
  const idsOf = (question: string) => questions.find(({ id }) => id === question)?.answers.map(({ id }) => id) ?? [];

  it('has the shape the code takes it to have', () => {
    const parsed: LaunchOddsTable = Table.parse(file);
    expect(parsed).toEqual(LAUNCH_ODDS);
  });

  it('names each question once, and each answer of a question once', () => {
    expect(new Set(questions.map(({ id }) => id)).size).toBe(questions.length);
    for (const { id, answers } of questions) expect(new Set(answers.map((answer) => answer.id)).size, id).toBe(answers.length);
  });

  it('asks the questions the code knows by name', () => {
    expect(questions.map(({ id }) => id)).toEqual(expect.arrayContaining([...COUNTED_QUESTIONS, ...COMPANY_QUESTIONS]));
  });

  it.each(['launch', 'survival'] as const)('has one point for each answer in %s, and for each pair of them', (name) => {
    const { points, pairs = [], filed } = LAUNCH_ODDS[name];
    expect(Object.keys(points).sort()).toEqual(questions.map(({ id }) => id).sort());
    for (const { id, answers } of questions) expect(points[id], id).toHaveLength(answers.length);
    for (const { questions: [first, second], points: each } of pairs) {
      expect(idsOf(first).length * idsOf(second).length, `${first} and ${second}`).toBeGreaterThan(0);
      expect(each.map((row) => row.length), `${first} and ${second}`).toEqual(idsOf(first).map(() => idsOf(second).length));
    }
    expect(filed[0]).toBeLessThanOrEqual(filed[1]);
  });

  it.each(['launch', 'survival'] as const)('gives odds between 0 and 1 for the lowest and the highest answers of %s', (name) => {
    const pick = (best: (...points: number[]) => number) =>
      Object.fromEntries(questions.map(({ id, answers }) => {
        const each = LAUNCH_ODDS[name].points[id]!;
        return [id, answers[each.indexOf(best(...each))]!.id];
      }));
    const [low, high] = [Math.min, Math.max].map((best) => launchOdds(LAUNCH_ODDS, pick(best))![name]);
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(LAUNCH_ODDS[name].average);
    expect(high).toBeGreaterThan(LAUNCH_ODDS[name].average);
    expect(high).toBeLessThan(1);
  });

  it('counts names by answers the questions have, no more reaching the market than were filed', () => {
    const [types, histories] = COUNTED_QUESTIONS.map(idsOf);
    for (const [type, before, filed, launched, registered, stillRegistered] of counted) {
      expect(types).toContain(type);
      expect(histories).toContain(before);
      expect(launched).toBeLessThanOrEqual(filed);
      expect(stillRegistered).toBeLessThanOrEqual(registered);
    }
    expect(new Set(counted.map(([type, before]) => `${type} ${before}`)).size).toBe(counted.length);
  });
});
