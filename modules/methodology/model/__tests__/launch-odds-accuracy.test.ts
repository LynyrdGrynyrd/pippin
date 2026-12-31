import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAUNCH_MISSES, type LaunchOddsTable } from '@/modules/financials/model';
import scores from '../launch-odds-accuracy.json';
import {
  errorAgainst,
  errorTitle,
  farOff,
  LAUNCH_ODDS_ACCURACY,
  LaunchOddsAccuracySchema,
  missText,
  NO_SCORES,
  overallMiss,
  tenthsTitle,
  weakGroups,
  weakTitle,
  wholePercent,
  inYears,
  newestYearText,
  offByFew,
  yearsText,
  type OddsGroup,
} from '../launch-odds-accuracy';

const group = (label: string, forecast: number, observed: number, gain = 0.05): OddsGroup => ({
  label, names: 500, forecast, observed, gainOnAverage: gain, gainOnProductType: 0.05,
});

const TABLE = join(__dirname, '..', '..', '..', 'financials', 'model', 'launch-odds-table.json');

describe('launch-odds-accuracy.json', () => {
  it('has the shape the page reads, and nothing beside it', () => {
    expect(LaunchOddsAccuracySchema.safeParse(scores).error).toBeUndefined();
    expect(LaunchOddsAccuracySchema.safeParse({ ...scores, status: 'draft' }).success).toBe(false);
    expect(LaunchOddsAccuracySchema.safeParse({ ...scores, extra: 1 }).success).toBe(false);
  });

  it.each(['launch', 'survival'] as const)('adds up for %s', (target) => {
    const { periods, groups } = LAUNCH_ODDS_ACCURACY[target];
    const all = periods.reduce((sum, { names }) => sum + names, 0);
    expect(all).toBeGreaterThan(0);
    for (const { names, observed, forecast, brier, against, tenths } of periods) {
      expect(tenths).toHaveLength(10);
      expect(tenths.reduce((sum, tenth) => sum + tenth.names, 0)).toBe(names);
      expect(tenths.map((tenth) => tenth.forecast)).toEqual(tenths.map((tenth) => tenth.forecast).toSorted((a, b) => a - b));
      const mean = (key: 'forecast' | 'observed') => tenths.reduce((sum, tenth) => sum + tenth.names * tenth[key], 0) / names;
      expect(mean('observed')).toBeCloseTo(observed, 3);
      expect(mean('forecast')).toBeCloseTo(forecast, 3);
      for (const other of Object.values(against)) expect(1 - brier / other.brier).toBeCloseTo(other.gain, 3);
    }
    expect(groups.yearFiled.map(({ label }) => Number(label))).toEqual(periods.flatMap(({ filed }) => filed).toSorted((a, b) => a - b));
    for (const key of ['filedBefore', 'where', 'yearFiled'] as const) {
      expect(groups[key].reduce((sum, { names }) => sum + names, 0)).toBe(all);
    }
    // Certification marks have no product type.
    expect(groups.productType).toHaveLength(45);
    expect(groups.productType.reduce((sum, { names }) => sum + names, 0)).toBeLessThanOrEqual(all);
  });
});

describe('the average shown beside the odds', () => {
  it('is the one in the table the app loads', () => {
    const table = JSON.parse(readFileSync(TABLE, 'utf8')) as LaunchOddsTable;
    for (const outcome of ['launch', 'survival'] as const) expect(LAUNCH_ODDS_ACCURACY[outcome].shownAverage).toBe(table[outcome].average);
  });
});

describe('the misses shown beside the odds', () => {
  it('are the groups the scoring found 10 points off or more, on 500 names or more', () => {
    const { questions } = JSON.parse(readFileSync(TABLE, 'utf8')) as Pick<LaunchOddsTable, 'questions'>;
    const found = (['launch', 'survival'] as const).flatMap((outcome) =>
      (['filedBefore', 'productType'] as const).flatMap((question) =>
        LAUNCH_ODDS_ACCURACY[outcome].groups[question]
          .map((g) => ({ g, miss: wholePercent(g.observed) - wholePercent(g.forecast) }))
          .filter(({ g, miss }) => g.names >= 500 && Math.abs(miss) >= 10)
          .map(({ g, miss }) => ({
            outcome,
            question,
            answer: questions.find(({ id }) => id === question)?.answers.find(({ label }) => label === g.label)?.id,
            points: Math.abs(miss),
            way: miss > 0 ? 'low' : 'high',
          })),
      ),
    );
    expect(LAUNCH_MISSES).toEqual(found);
  });
});

describe('what the page says of the scores', () => {
  it('names the years', () => {
    expect(yearsText([2017, 2016])).toBe('2016 and 2017');
    expect(yearsText([2018, 2019, 2020, 2021])).toBe('2018 to 2021');
    expect(yearsText([2013])).toBe('2013');
    expect([[2018, 2019], [2018, 2019, 2020], [2013]].map(inYears)).toEqual(['in 2018 and 2019', 'from 2018 to 2020', 'in 2013']);
  });

  it('gives a gap as the difference of the two percents shown', () => {
    expect(missText({ forecast: 0.43862, observed: 0.45385 })).toBe('1 point too low');
    expect(missText({ forecast: 0.59, observed: 0.51 })).toBe('8 points too high');
    expect(missText({ forecast: 0.504, observed: 0.496 })).toBe('right');
  });

  it('names the newest year when it is off by 3 points or more', () => {
    expect(newestYearText([group('2020', 0.5, 0.6), group('2021', 0.53, 0.49)])).toBe('For names filed in 2021 the odds were 4 points too high. Rates move, so they need learning again.');
    expect(newestYearText([group('2020', 0.5, 0.6), group('2021', 0.53, 0.51)])).toBeNull();
    expect(newestYearText([])).toBeNull();
  });

  it('titles the tenths by the first and the last', () => {
    const tenths = [{ names: 1, forecast: 0.2, observed: 0.25 }, { names: 1, forecast: 0.5, observed: 0.5 }, { names: 1, forecast: 0.8, observed: 0.71 }];
    expect(tenthsTitle({ tenths }, 'reached the market')).toBe(
      '71% of the tenth with the best odds reached the market, and 25% of the tenth with the worst',
    );
    expect(tenthsTitle({ tenths: [] }, 'reached the market')).toBe(NO_SCORES);
  });

  it('claims a difference from an average only when the range leaves out 0', () => {
    expect(errorAgainst({ gain: 0.046, range: [0.044, 0.048] })).toBe('5% less error than');
    expect(errorAgainst({ gain: -0.08, range: [-0.1, -0.06] })).toBe('8% more error than');
    expect(errorAgainst({ gain: 0.02, range: [-0.01, 0.05] })).toBe('about the same error as');
    expect(errorAgainst({ gain: 0.004, range: [0.001, 0.007] })).toBe('about the same error as');
    const against = { average: { brier: 0.25, gain: 0.05, range: [0.04, 0.06] as [number, number] }, productType: { brier: 0.24, gain: -0.03, range: [-0.04, -0.02] as [number, number] } };
    expect(errorTitle({ against })).toBe('The odds made 5% less error than the plain average, and 3% more error than the average by product type');
  });

  it('lists the five furthest off and every product type an average does as well for', () => {
    const groups = [
      group('Close', 0.5, 0.51), group('Level', 0.5, 0.5, 0.004), group('Worse', 0.5, 0.52, -0.2),
      group('Off 6', 0.5, 0.56), group('Off 9', 0.5, 0.41), group('Off 3', 0.5, 0.53), group('Off 5', 0.5, 0.55), group('Off 4', 0.5, 0.46),
    ];
    expect(weakGroups(groups).map(({ label }) => label)).toEqual(['Off 9', 'Off 6', 'Off 5', 'Off 4', 'Off 3', 'Worse', 'Level']);
    expect(weakTitle('Launch', groups)).toBe('Launch: no better than an average for 2 of 8 product types, and furthest off for off 9');
    expect(weakTitle('Launch', [group('Close', 0.5, 0.51), { ...group('Few', 0.5, 0.8), names: 80 }])).toBe(
      'Launch: better than both averages for every product type, and furthest off for close',
    );
    expect(weakTitle('Launch', [])).toBe(NO_SCORES);
  });

  it('lists every product type off by more than 5 points on enough names', () => {
    const far = Array.from({ length: 7 }, (_, i) => group(`Off ${i}`, 0.5, 0.6 + i / 100));
    const few = { ...group('Few names', 0.5, 0.58), names: 400 };
    expect(weakGroups([...far, few, group('Off by 5', 0.5, 0.54)])).toHaveLength(7);
    expect([...far, few, { ...few, observed: 0.54 }].filter(offByFew)).toEqual([few]);
    // Every one of them 10 points low or more is mostly one miss: the odds as a whole were too low.
    expect(overallMiss(far)).toBeCloseTo(0.13);
    expect(far.filter((g) => farOff(g, overallMiss(far)))).toHaveLength(0);
    expect(overallMiss([])).toBe(0);
  });
});
