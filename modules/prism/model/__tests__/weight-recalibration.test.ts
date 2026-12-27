import { describe, expect, it } from 'vitest';
import { MIN_BUCKET, calculateWeightRecalibration, type HistoricalScore } from '../weight-recalibration';

function group(year: string, PA: number, count: number, hits: number): HistoricalScore[] {
  return Array.from({ length: count }, (_, i) => ({
    year, met: i < hits,
    mainScores: { PA, MA: 10 - PA, LMS: 5, LTS: 5, CNL: 5, TF: 5, EF: 5 },
  }));
}
const pa = (rows: HistoricalScore[]) => calculateWeightRecalibration(rows).criteria.find((c) => c.criterionId === 'PA')!;
const polarized = (n: number, high: number, low: number) => [...group('2020', 8, n, high), ...group('2020', 2, n, low)];

describe('PRISM evidence from approval snapshots', () => {
  it('withholds all seven weights without evidence', () => {
    const result = calculateWeightRecalibration([]);
    expect(result.reviewedProjectCount).toBe(0);
    expect(result.criteria).toHaveLength(7);
    expect(result.criteria.every((c) => c.suggestedWeight === null && c.predictiveAccuracy === null)).toBe(true);
  });
  it('uses inclusive tails and excludes the middle', () => {
    const at = (score: number) => pa(group('2020', score, 1, 1));
    expect(at(7)).toMatchObject({ highBucketSize: 1, highHits: 1, lowBucketSize: 0 });
    expect(at(6.9).sampleSize).toBe(0);
    expect(at(4)).toMatchObject({ lowBucketSize: 1, lowHits: 1 });
    expect(at(4.1).sampleSize).toBe(0);
  });
  it('withholds small or nonoverlapping samples', () => {
    expect(pa(polarized(MIN_BUCKET - 1, 9, 0))).toMatchObject({ predictiveAccuracy: null, suggestedWeight: null });
    expect(pa([...group('2019', 8, 20, 20), ...group('2020', 3, 20, 0)]).withheld).toMatch(/No approval year/);
    expect(pa([...group('2019', 8, 20, 20), ...group('2020', 3, 20, 0), ...polarized(1, 1, 0)]).withheld).toMatch(/pairs/);
  });
  it('raises, lowers or keeps a supported weight and preserves the total without altering withheld rows', () => {
    const rows = polarized(10, 10, 0);
    expect(pa(rows).suggestedWeight).toBeGreaterThan(2.8);
    expect(pa(polarized(10, 0, 10)).suggestedWeight).toBeLessThan(2.8);
    expect(pa(polarized(10, 5, 5)).suggestedWeight).toBeCloseTo(2.8);
    const { criteria } = calculateWeightRecalibration(rows);
    expect(criteria.reduce((n, c) => n + (c.suggestedWeight ?? c.currentWeight), 0)).toBeCloseTo(10);
    expect(criteria.find((r) => r.criterionId === 'EF')!.suggestedWeight).toBeNull();
    expect(pa(rows.map((x) => ({ ...x, mainScores: { ...x.mainScores, MA: 5 } }))).suggestedWeight).toBeNull();
  });
  it('withholds a 30 point pooled advantage that reverses in both years', () => {
    const row = pa([...group('2019', 3, 36, 12), ...group('2019', 8, 4, 1), ...group('2023', 3, 4, 4), ...group('2023', 8, 36, 27)]);
    expect(row.predictiveAccuracy).toBeCloseTo(0.3);
    expect(row.adjusted).toBeCloseTo(-1 / 6);
    expect(row.withheld).toMatch(/reverses/);
    expect(row.suggestedWeight).toBeNull();
  });
});
