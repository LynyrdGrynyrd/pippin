import { describe, expect, it } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { sourceComparison } from '../source-comparison';
import { exportedCell } from '../project-csv';
import type { PrismProject } from '../prism-project';

function source(field: string, value: string, selected = true) {
  return { field, value, selected, label: field, raw: value, file: 'Estimates.csv', location: 'D2' };
}

function project(importEvidence: NonNullable<PrismProject['financials']['importEvidence']>, overrides: Partial<PrismProject['financials']> = {}) {
  return makeProject({ financials: { ...makeProject().financials, importEvidence, ...overrides } });
}

describe('sourceComparison', () => {
  it('counts each field once and compares only the chosen reading, even if a rejected one now matches', () => {
    const entries = [
      source('development_cost', '600000', false), source('development_cost', '610000'),
      { ...source('development_cost', '610000'), file: 'Minutes.txt' },
      source('lead', 'John Lead'), source('lead', 'Another person', false),
    ];
    const result = sourceComparison(project(entries));
    expect(result).toMatchObject({ total: 2, changed: 1, blank: 0, unavailable: 0 });
    expect(result.fields).toMatchObject([
      { field: 'development_cost', status: 'changed', current: '600000', sources: entries.slice(0, 3) },
      { field: 'lead', status: 'same', current: 'John Lead' },
    ]);
    expect(sourceComparison(makeProject())).toMatchObject({ total: 0, changed: 0, blank: 0, unavailable: 0 });
  });

  it('compares input precision without changing CSV precision, including normalized percentages', () => {
    const entries = [
      { ...source('prob_commercial_success', '0.612345'), raw: '61.2345%' },
      { ...source('development_cost', '120.004'), raw: '$120.004' }, source('payoff_pv', '1200.4'),
    ];
    const initial = project(entries, { probabilityCommercialSuccess: 0.612345, devCost: 120.004, pv: 1200.4 });
    const edited = project(entries, { probabilityCommercialSuccess: 0.612344, devCost: 120.003, pv: 1200.3 });
    for (const p of [initial, edited]) expect(entries.map(({ field }) => exportedCell(p, field))).toEqual(['0.6123', '120', '1200']);
    expect(sourceComparison(initial).changed).toBe(0);
    expect(sourceComparison(edited).changed).toBe(3);
  });

  it('ignores CSV line ending normalization and conversion noise in percentages', () => {
    const entries = [
      source('description', 'Trial\r\nLot 2'),
      { ...source('prob_commercial_success', String(58.2 / 100)), raw: '58.2%' },
    ];
    const result = sourceComparison({ ...project(entries, { probabilityCommercialSuccess: 0.582 }), description: 'Trial\nLot 2' });
    expect(result).toMatchObject({ total: 2, changed: 0, unavailable: 0 });
  });

  it('distinguishes cleared values from an entered zero or confirmed even chance', () => {
    const entries = [source('development_cost', '0'), source('prob_validation', '0.5'), source('payoff_pv', '0')];
    const blank = { devCost: 0, probabilityValidationSuccess: 0.5, cashFlows: [], pv: 0 };
    expect(sourceComparison(project(entries, blank))).toMatchObject({ changed: 3, blank: 3 });
    expect(sourceComparison(project(entries, {
      ...blank, zeroCosts: ['devCost'], probabilityEntries: { probabilityValidationSuccess: 0.5 }, cashFlows: [{ year: 0, amount: 0 }],
    }))).toMatchObject({ changed: 0, blank: 0, unavailable: 0 });
  });

  it('never assumes an ambiguous date, unknown or derived field, or an inconsistent selection has changed', () => {
    const result = sourceComparison(project([
      source('start_date', '3/4/2027'), source('target_launch_date', '2027-05-01'), source('unsupported', '1'),
      source('ECV', '10'), source('validation_cost', '200', false), source('prob_development', 'unreadable'),
      source('lead', 'Mike'), source('lead', 'Lin'),
    ]));
    expect(result).toMatchObject({ total: 7, changed: 1, blank: 1, unavailable: 6 });
  });
});
