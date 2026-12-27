import { describe, expect, it } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { capturePortfolio, comparePortfolios, snapshotTotals } from '../portfolio-snapshot';
import { DEFAULT_PORTFOLIO_SETTINGS, makeEmptyPortfolio, PortfolioSchema } from '../prism-portfolio';

const base = makeProject().financials;
const captured = '2026-01-01T00:00:00.000Z';
const capture = (financials = base, id = 'PCR') => capturePortfolio([makeProject({ id, financials })], 'Review', id, captured);

describe('portfolio history', () => {
  it('keeps an approved budget revision visible even if ECV is unchanged, including a JSON round trip', () => {
    const f = { ...base, commercializationCost: 750000, plannedCostByStage: { launch: 450000 }, actualCostByStage: { launch: 300000 } };
    const before = capture(f);
    f.plannedCostByStage.launch = 950000;
    const stored = PortfolioSchema.parse(JSON.parse(JSON.stringify({ ...makeEmptyPortfolio(DEFAULT_PORTFOLIO_SETTINGS), snapshots: [before] })));
    const diff = comparePortfolios(stored.snapshots![0]!, capture(f));
    expect(diff.ecvChange).toBe(0);
    expect(diff.changes[0]?.revisions).toEqual([{
      prior: { stage: 'Launch', plan: 450000, estimate: 750000, spent: 300000, remaining: 450000 },
      next: { stage: 'Launch', plan: 950000, estimate: 750000, spent: 300000, remaining: 450000 },
      was: 300000, now: -200000,
    }]);
  });
  it('shows a provisional change but excludes it from the matched total on either side', () => {
    const f = { ...base, probabilityDevelopmentSuccess: 0.5, probabilityValidationSuccess: 0.7, commercializationCost: 1500000 };
    const before = capture(f);
    const after = capture({ ...f, commercializationCost: 500000, probabilityEntries: { probabilityDevelopmentSuccess: 0.5 } });
    expect(snapshotTotals(before).provisional).toBe(1);
    expect(snapshotTotals(after).provisional).toBe(0);
    expect(comparePortfolios(before, after).changes[0]!.delta).toBeCloseTo(350000);
    expect(comparePortfolios(before, after).ecvChange).toBeNull();
    expect(comparePortfolios(after, before).ecvChange).toBeNull();
  });
  it('distinguishes a blank from an explicit zero and new projects from growth', () => {
    const blank = capture({ ...base, validationCost: 0 });
    expect(snapshotTotals(blank)).toMatchObject({ value: null, valued: 0 });
    const free = capture({ ...base, validationCost: 0, zeroCosts: ['validationCost'] }, 'new');
    expect(snapshotTotals(free).valued).toBe(1);
    expect(comparePortfolios(blank, free)).toMatchObject({ added: 1, removed: 1, comparable: 0, ecvChange: null });
  });
});
