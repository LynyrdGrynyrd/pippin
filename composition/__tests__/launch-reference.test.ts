import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DataAccessLayer } from '@/composition/data/dal';
import { localStorageDAL } from '@/composition/data/dal-client';
import { createDrizzleDAL } from '@/composition/data/dal-server';
import { exportToJson, importFromJson } from '@/composition/data/import-export';
import { resetDALForTests, setDAL } from '@/composition/store/dal-provider';
import { useStore } from '@/composition/store';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import * as dbSchema from '@/db/schema';
import { currentMonteCarlo, unconfirmedEcvInputs, type LaunchReference } from '@/modules/financials/model';
import { gateSnapshot } from '@/modules/gates/model/decision-outcome';
import { rankByProductivityIndex } from '@/modules/portfolio/model/portfolio-analytics';
import { generatePrismPrompt } from '@/modules/prism/model';
import { chancesUntouched, noRank } from '@/modules/projects/model';
import { flushQueuedPrismProjectWrites, resetPrismProjectWriteQueueForTests } from '@/modules/projects/state/prism-project-write';

const REFERENCE: LaunchReference = {
  answers: { productType: '3', company: 'us-llc', filedBefore: '5-19' },
  launch: 0.6512,
  survival: 0.4817,
  version: '1',
  at: '2026-12-30T12:00:00.000Z',
};

const stored = () => useStore.getState().prismProjects.find(({ id }) => id === 'proj-1')!;
const save = (launchReference: LaunchReference | undefined) => useStore.getState().updateFinancials('proj-1', { launchReference });

describe('a launch reference saved with a project', () => {
  beforeEach(() => {
    resetDALForTests();
    resetPrismProjectWriteQueueForTests();
  });

  it('changes no result: not the ECV, the PI, a chance, when they were entered, the rank or what a gate freezes', () => {
    const range = { type: 'triangular' as const, min: 0.4, mode: 0.6, max: 0.8 };
    const monteCarlo = { config: { iterations: 100, pcDistribution: range, pdDistribution: range, pvDistribution: range }, gateNumber: 3, ecv: 1_112_500, p10: 1, p50: 2, p90: 3, mean: 2, probabilityPositive: 0.5, computedAt: '2026-12-01T00:00:00.000Z' };
    useStore.setState({ prismProjects: [makeProject({ financials: { ...makeProject().financials, monteCarlo } }), makeProject({ id: 'other' })] });
    // Settled once, as every project is once it is edited.
    useStore.getState().updateFinancials('proj-1', { probabilitiesSetAt: '2026-12-01T00:00:00.000Z' });
    const read = () => {
      const project = stored();
      const { launchReference: _reference, ...financials } = project.financials;
      return {
        financials,
        rank: rankByProductivityIndex(useStore.getState().prismProjects),
        noRank: noRank(project),
        snapshot: gateSnapshot(project, '2026-12-31T00:00:00.000Z'),
        prompt: generatePrismPrompt(project),
        untouched: chancesUntouched(project.financials),
        unconfirmed: unconfirmedEcvInputs(project.financials, 3),
        monteCarlo: currentMonteCarlo(project.financials, 3),
      };
    };
    const before = read();
    expect(before.financials).toMatchObject({ ecv: 1_112_500, probabilityCommercialSuccess: 0.6, probabilitiesSetAt: '2026-12-01T00:00:00.000Z' });
    expect(before.monteCarlo).toBeDefined();

    save(REFERENCE);
    expect(stored().financials.launchReference).toEqual(REFERENCE);
    expect(read()).toEqual(before);

    save(undefined);
    expect(stored().financials).not.toHaveProperty('launchReference');
    expect(read()).toEqual(before);
  });
});

describe('a launch reference in storage', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pippin-reference-'));
  const client = createClient({ url: `file:${path.join(dir, 'reference.db')}` });
  beforeAll(async () => {
    await migrate(drizzle(client, { schema: dbSchema }), { migrationsFolder: path.resolve(process.cwd(), 'drizzle') });
  });
  afterAll(() => {
    client.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const dals: [string, () => DataAccessLayer][] = [
    ['browser', () => localStorageDAL],
    ['DB', () => createDrizzleDAL(drizzle(client, { schema: dbSchema }))],
  ];
  it.each(dals)('comes back after a reload in %s mode, and once removed leaves no key', async (_mode, make) => {
    resetPrismProjectWriteQueueForTests();
    const dal = make();
    setDAL(dal);
    await dal.projects.create(makeProject());
    const reload = async () => {
      expect(await flushQueuedPrismProjectWrites()).toBe(true);
      useStore.setState({ prismProjects: [] });
      await useStore.getState().loadPrismData();
      return stored().financials;
    };
    await useStore.getState().loadPrismData();

    save(REFERENCE);
    expect((await reload()).launchReference).toEqual(REFERENCE);
    save(undefined);
    expect(await reload()).not.toHaveProperty('launchReference');
    resetDALForTests();
  });

  it('goes out in a JSON export and comes back in', () => {
    const project = makeProject({ financials: { ...makeProject().financials, launchReference: REFERENCE } });
    const json = exportToJson({ projects: [project], ideas: [], portfolio: null, gateReviews: [], postLaunchReviews: [], scenarios: [], objectives: [], scorecards: [] });
    expect(importFromJson(json)).toMatchObject({ data: { projects: [project] } });
  });
});
