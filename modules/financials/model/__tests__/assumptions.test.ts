import { describe, expect, it } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { importProjectsFromCsv } from '@/composition/data/csv-import';
import { exportProjectsToCsv } from '@/modules/projects/model/project-csv';
import { probabilityPatch, probabilitySensitivity, unconfirmedEcvInputs } from '../assumptions';
import { ProjectFinancialsSchema } from '../project-financials';

describe('financial evidence', () => {
  const f = { ...makeProject().financials, probabilityDevelopmentSuccess: 0.5, probabilityValidationSuccess: 0.5 };
  it('keeps 50% provisional on other fields after saving', () => {
    const saved = ProjectFinancialsSchema.parse({ ...f, ...probabilityPatch(f, { probabilityValidationSuccess: 0.5 }) });
    expect(unconfirmedEcvInputs(saved, 3)).toEqual(['Pd']);
    expect(unconfirmedEcvInputs(saved, 4)).toEqual([]);
    expect(unconfirmedEcvInputs({ ...f, probabilitiesSetAt: 'yesterday' }, 3)).toEqual(['Pd', 'Pv']);
  });

  it('round-trips intentional even odds separately from a blank', () => {
    const row = (csv: string) => {
      const data = importProjectsFromCsv(csv, 'p', 0.05);
      if (!('projects' in data)) throw new Error(JSON.stringify(data));
      return data.projects[0]!;
    };
    const saved = row(exportProjectsToCsv([row('name,prob_development,prob_validation\nTest,50%,')]));
    expect(unconfirmedEcvInputs(saved.financials, 3)).toEqual(['Pv', 'Pc']);
  });

  it('respects spent stages, a flat result, and the gate formula', () => {
    const [row] = probabilitySensitivity({ ...f, pv: 1e6 }, 5);
    expect(row).toMatchObject({ symbol: 'Pc', slope: 1e6, breakEven: 0.5 });
    expect(row!.low).toBeCloseTo(50_000);
    expect(probabilitySensitivity({ ...f, pv: 0 }, 5)[0]).toMatchObject({ breakEven: null, range: 'Always negative' });
    expect(probabilitySensitivity(f, 1)).toEqual([]);
  });
});
