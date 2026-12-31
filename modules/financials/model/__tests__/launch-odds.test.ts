import { describe, expect, it } from 'vitest';
import * as z from '@/shared/lib/zod';
import file from '../launch-odds-table.json';
import words from '../launch-odds-words.json';
import { LAUNCH_ODDS } from '../launch-odds-data';
import {
  COUNTED_QUESTIONS,
  askedQuestions,
  companyAnswers,
  countedText,
  knownAnswers,
  launchOdds,
  testedText,
  unanswered,
  withAnswer,
  wordsText,
  type LaunchOddsPoints,
  type LaunchOddsTable,
  type LaunchReference,
} from '../launch-odds';

/** The odds by the answers alone. */
const oddsFor = (table: LaunchOddsTable, answers: LaunchReference['answers']) => launchOdds(table, { answers });

const outcome = (points: Record<string, number[]>, base: number, extra: Partial<LaunchOddsPoints> = {}): LaunchOddsPoints => ({ base, average: 0.5, names: 100, filed: [2004, 2010], points, ...extra });

/** Two product types and two histories, small enough to add up by hand. */
const SMALL: LaunchOddsTable = {
  version: 'small',
  questions: [
    { id: 'productType', label: 'Product type', about: 'name', answers: [{ id: '3', label: 'Cosmetics' }, { id: '7', label: 'Machines' }] },
    { id: 'filedBefore', label: 'Trademarks filed before', about: 'company', answers: [{ id: '0', label: 'None' }, { id: '5-19', label: '5 to 19' }] },
  ],
  launch: outcome({ productType: [0.1, -0.3], filedBefore: [-0.1, 0.4] }, 0.2),
  survival: outcome({ productType: [0, Math.log(3)], filedBefore: [0, 0] }, 0),
  counted: [
    ['3', '5-19', 4809, 2247],
    ['3', '0', 30, 12],
    ['7', '0', 29, 12],
  ],
  described: { words: { wine: [40, -10], bar: [-20, 30], glass: [10, 0], cooky: [50, 50], keg: [70, null], ale: [null, 20] }, same: { booze: 'wine', ale: 'bar' } },
};

describe('launchOdds', () => {
  it('adds the base and the points of each answer: 0.2 + 0.1 + 0.4 is 0.7, which is odds of 67%', () => {
    const odds = oddsFor(SMALL, { productType: '3', filedBefore: '5-19' })!;
    expect(odds.launch).toBeCloseTo(0.668188, 6);
    expect(odds.survival).toBe(0.5);
    // 0.2 - 0.3 - 0.1 is -0.2; and points of ln 3 are odds of 3 to 1.
    const machines = oddsFor(SMALL, { productType: '7', filedBefore: '0' })!;
    expect(machines.launch).toBeCloseTo(0.450166, 6);
    expect(machines.survival).toBeCloseTo(0.75, 12);
  });

  it('adds the points of a pair of answers, by the first question and then the second', () => {
    const table = { ...SMALL, launch: { ...SMALL.launch, pairs: [{ questions: ['productType', 'filedBefore'] as [string, string], points: [[0, 0.3], [-0.8, 0]] }] } };
    // 0.7 + 0.3 is 1, and -0.2 - 0.8 is -1.
    expect(oddsFor(table, { productType: '3', filedBefore: '5-19' })!.launch).toBeCloseTo(0.731059, 6);
    expect(oddsFor(table, { productType: '7', filedBefore: '0' })!.launch).toBeCloseTo(0.268941, 6);
    expect(oddsFor(table, { productType: '3', filedBefore: '0' })!.launch).toBeCloseTo(oddsFor(SMALL, { productType: '3', filedBefore: '0' })!.launch, 12);
  });

  it('is null until every question has an answer the table knows', () => {
    expect(oddsFor(SMALL, {})).toBeNull();
    expect(oddsFor(SMALL, { productType: '3' })).toBeNull();
    const gone = { productType: '99', filedBefore: '0', aQuestionOfAnOlderTable: 'yes' };
    expect(oddsFor(SMALL, gone)).toBeNull();
    expect(unanswered(SMALL, gone)).toEqual(['Product type']);
    expect(knownAnswers(SMALL, gone)).toEqual({ filedBefore: '0' });
  });
});

describe('the words of a description', () => {
  const answers = { productType: '7', filedBefore: '0' };
  // The answers alone give -0.2 for the launch and ln 3 for staying.
  const added = (what: string) => {
    const { launch, survival } = launchOdds(SMALL, { answers, what })!;
    return [Math.log(launch / (1 - launch)) + 0.2, Math.log(survival / (1 - survival)) - Math.log(3)];
  };

  it.each([
    ['Wine', 0.4, -0.1],
    ['wine glasses', 0.5 / Math.SQRT2, -0.1 / Math.SQRT2],
    ['wine, wines and WINE', 0.4, -0.1],
    ['Wïne', 0.4, -0.1],
    ['cookies and bars', 0.3 / Math.SQRT2, 0.8 / Math.SQRT2],
    ['booze', 0.4, -0.1],
    // A word learned for one outcome only is no word for the other, or stands for another there.
    ['wine keg', 1.1 / Math.SQRT2, -0.1],
    ['ale', -0.2, 0.2],
    ['constructor of nothing it knows', 0, 0],
    ['', 0, 0],
  ])('adds the words of "%s" over the root of how many there are', (what, launch, survival) => {
    const [forLaunch, forSurvival] = added(what);
    expect(forLaunch).toBeCloseTo(launch, 10);
    expect(forSurvival).toBeCloseTo(survival, 10);
  });

  it('says which words count, as they were typed', () => {
    expect(wordsText(SMALL, 'Booze in shiny glasses')).toBe('Words that count: booze, glasses');
    expect(wordsText(SMALL, 'a keg of ale')).toBe('Words that count: keg, ale');
    expect(wordsText(SMALL, 'shiny')).toBe('None of these words count');
    expect(wordsText(SMALL, ' 12 ')).toBeNull();
    expect(wordsText(SMALL)).toBeNull();
  });
});

describe('questions that another answer settles', () => {
  const record = { id: 'record', label: 'Record', about: 'company' as const, answers: [{ id: 'none', label: 'None yet' }, { id: 'half', label: 'Half' }], skippedBy: { question: 'filedBefore', answer: '0' } };
  const table = { ...SMALL, questions: [...SMALL.questions, record] };
  const asked = (given: LaunchReference['answers']) => askedQuestions(table, given).map(({ id }) => id);

  it('are not asked, take their first answer, and are open again when that answer changes', () => {
    expect(asked({})).toEqual(['productType', 'filedBefore', 'record']);
    const none = withAnswer(table, { productType: '3', record: 'half' }, 'filedBefore', '0');
    expect(none).toEqual({ productType: '3', filedBefore: '0', record: 'none' });
    expect(asked(none)).toEqual(['productType', 'filedBefore']);
    expect(withAnswer(table, none, 'filedBefore', '5-19')).toEqual({ productType: '3', filedBefore: '5-19' });
  });

  it('are answered from the answer that skips them, whatever is stored for them', () => {
    const points = { ...table, launch: outcome({ ...SMALL.launch.points, record: [1, 0] }, 0.2), survival: outcome({ ...SMALL.survival.points, record: [0, 0] }, 0) };
    const given = { productType: '3', filedBefore: '0' };
    expect(knownAnswers(points, given)).toEqual({ ...given, record: 'none' });
    expect(knownAnswers(points, { ...given, record: 'half' })).toEqual({ ...given, record: 'none' });
    expect(unanswered(points, given)).toEqual([]);
    expect(oddsFor(points, given)).toEqual(oddsFor(points, { ...given, record: 'none' }));
    expect(unanswered(points, { ...given, filedBefore: '5-19' })).toEqual(['Record']);
  });

  it('keep their answer when it changes between two others', () => {
    const given = { filedBefore: '5-19', record: 'half' };
    expect(withAnswer(table, given, 'productType', '7')).toEqual({ ...given, productType: '7' });
    expect(withAnswer(table, given, 'filedBefore', '20-99')).toEqual({ ...given, filedBefore: '20-99' });
  });
});

describe('testedText', () => {
  const answers = { productType: '43', filedBefore: '500+' };
  it('says in one sentence where the odds were far off, for the outcome that was', () => {
    expect(testedText(LAUNCH_ODDS, answers, 'survival')).toBe(
      'When tested, this was about 10 points too low for companies with 500 or more earlier filings, and about 10 points too high for restaurants and hotels',
    );
    expect(testedText(LAUNCH_ODDS, { ...answers, filedBefore: '0' }, 'survival')).toBe('When tested, this was about 10 points too high for restaurants and hotels');
    expect(testedText(LAUNCH_ODDS, answers, 'launch')).toBeNull();
    expect(testedText(LAUNCH_ODDS, {}, 'survival')).toBeNull();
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
    const older = reference('2026-11-01T00:00:00.000Z', { productType: '3', filedBefore: '0' });
    const latest = reference('2026-12-01T00:00:00.000Z', { productType: '7', filedBefore: '5-19', gone: 'x' });
    expect(companyAnswers(SMALL, [latest, older])).toEqual({ filedBefore: '5-19' });
    expect(companyAnswers(SMALL, [])).toEqual({});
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
    questions: z.array(z.strictObject({
      id: z.string().min(1),
      label: z.string().min(1),
      about: z.enum(['company', 'name']),
      answers: z.array(z.strictObject({ id: z.string().min(1), label: z.string().min(1) })).min(2),
      skippedBy: z.strictObject({ question: z.string(), answer: z.string() }).exactOptional(),
    })).min(1),
    launch: Points,
    survival: Points,
    counted: z.array(z.tuple([z.string(), z.string(), count, count])),
    described: z.strictObject({ words: z.record(z.string().regex(/^[a-z]{2,}$/), z.tuple([z.int().nullable(), z.int().nullable()])), same: z.record(z.string(), z.string()) }),
  });
  const { questions, counted } = LAUNCH_ODDS;
  const idsOf = (question: string) => questions.find(({ id }) => id === question)?.answers.map(({ id }) => id) ?? [];

  it('has the shape the code takes it to have', () => {
    const parsed: LaunchOddsTable = Table.parse({ ...file, described: words });
    expect(parsed).toEqual(LAUNCH_ODDS);
  });

  it('names each question once, and each answer of a question once', () => {
    expect(new Set(questions.map(({ id }) => id)).size).toBe(questions.length);
    for (const { id, answers } of questions) expect(new Set(answers.map((answer) => answer.id)).size, id).toBe(answers.length);
  });

  it('asks the questions the code knows by name', () => {
    expect(questions.map(({ id }) => id)).toEqual(expect.arrayContaining([...COUNTED_QUESTIONS]));
  });

  it('gives odds to a second project of a company with no earlier filing, once every question it is asked has an answer', () => {
    const first = Object.fromEntries(questions.map(({ id, answers }) => [id, answers[0]!.id]));
    const start = knownAnswers(LAUNCH_ODDS, companyAnswers(LAUNCH_ODDS, [{ answers: first, launch: 0.5, survival: 0.5, version: '1', at: '2026-12-01T00:00:00.000Z' }]));
    const answers = askedQuestions(LAUNCH_ODDS, start).reduce((given, { id, answers: [one] }) => withAnswer(LAUNCH_ODDS, given, id, one!.id), start);
    expect(start['filedBefore']).toBe('0');
    expect(unanswered(LAUNCH_ODDS, answers)).toEqual([]);
    expect(oddsFor(LAUNCH_ODDS, answers)).not.toBeNull();
  });

  it('skips a question by an answer another one has', () => {
    for (const { id, skippedBy } of questions) {
      if (skippedBy) expect(idsOf(skippedBy.question), id).toContain(skippedBy.answer);
    }
  });

  it('counts "wine bars" by its words, and an everyday word by the one it stands for', () => {
    expect(wordsText(LAUNCH_ODDS, 'wine bars')).toBe('Words that count: wine, bars');
    const { same, words: known } = LAUNCH_ODDS.described;
    for (const [typed, listed] of Object.entries(same)) {
      expect(known, typed).toHaveProperty(listed);
    }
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
    const [low, high] = [Math.min, Math.max].map((best) => oddsFor(LAUNCH_ODDS, pick(best))![name]);
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(LAUNCH_ODDS[name].average);
    expect(high).toBeGreaterThan(LAUNCH_ODDS[name].average);
    expect(high).toBeLessThan(1);
  });

  it('counts names by answers the questions have, no more reaching the market than were filed', () => {
    const [types, histories] = COUNTED_QUESTIONS.map(idsOf);
    for (const [type, before, filed, launched] of counted) {
      expect(types).toContain(type);
      expect(histories).toContain(before);
      expect(launched).toBeLessThanOrEqual(filed);
    }
    expect(new Set(counted.map(([type, before]) => `${type} ${before}`)).size).toBe(counted.length);
  });
});
