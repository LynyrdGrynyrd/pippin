import { expect, it } from 'vitest';
import { ProjectFinancialsSchema } from '@/modules/financials/model';
import { EVEN_PROBABILITIES, newFinancials } from '@/modules/projects/model';

it('retains the selected source and the competing number across financials validation', () => {
  const source = { field: 'development_cost', label: 'Development cost', file: 'plan.csv', location: 'C2', raw: '$120,000', value: '120000', selected: true };
  const importEvidence = [source, { ...source, file: 'minutes.txt', location: 'Line 5', raw: '105000', value: '105000', selected: false }];
  const financials = { ...newFinancials(0, EVEN_PROBABILITIES), devCost: 120000, importEvidence };
  expect(ProjectFinancialsSchema.parse(financials)).toMatchObject({ importEvidence });
});
