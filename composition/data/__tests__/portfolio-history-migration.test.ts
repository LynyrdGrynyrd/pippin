// @vitest-environment node
import { describe, expect, it, onTestFinished } from 'vitest';
import { DEFAULT_PORTFOLIO_SETTINGS, makeEmptyPortfolio } from '@/modules/portfolio/model/prism-portfolio';
import type { PortfolioSnapshot, SnapshotItem } from '@/modules/portfolio/model/snapshot-schema';
import { createDrizzleDAL } from '../dal-server';
import { encodeRecord } from '../db-codec/codec';
import { portfolioCodec } from '../db-codec/portfolio';
import { exportToJson, importFromJson } from '../import-export';
import { openOlderDatabase } from './older-database';

const MIGRATION = '0066_separate_portfolio_history';
const portfolio = makeEmptyPortfolio(DEFAULT_PORTFOLIO_SETTINGS);
const item: SnapshotItem = {
  id: 'a', name: 'Film', stage: 'development', status: 'active', gate: 3,
  ecv: 150.75, remaining: 25, unit: 'dollars', inputs: { probabilityCommercialSuccess: 0.65 }, warnings: [],
  budgets: [{ stage: 'Development', plan: 60, estimate: 50, spent: 25, remaining: 25 }],
};
// Deliberately neither date nor id order. An empty portfolio has no value, while a valued project can have zero.
const captures: PortfolioSnapshot[] = [
  {
    id: 'z', label: 'Review', capturedAt: '2026-02-01T00:00:00.000Z',
    items: [
      item,
      { ...item, id: 'b', ecv: -30, warnings: ['Unconfirmed 50%'] },
      { ...item, id: 'c', ecv: null, warnings: ['Missing cost'] },
    ],
  },
  { id: 'a', label: 'Empty', capturedAt: '2026-01-01T00:00:00.000Z', items: [] },
  { id: 'm', label: 'Zero', capturedAt: '2026-03-01T00:00:00.000Z', items: [{ ...item, ecv: 0 }] },
];

async function seeded(snapshots: string | null, migration = MIGRATION) {
  const older = await openOlderDatabase(migration);
  onTestFinished(() => older.close());
  await older.insertOlderRow('portfolios', { ...encodeRecord(portfolioCodec, portfolio), snapshots });
  return older;
}

describe(`migration ${MIGRATION}`, () => {
  it('keeps the order, financial details and summaries through a settings change and a JSON backup', async () => {
    const older = await seeded(JSON.stringify(captures));
    await older.migrateToCurrent();
    const records = createDrizzleDAL(older.db).portfolio;
    const index = [
      { id: 'z', label: 'Review', capturedAt: captures[0]!.capturedAt, count: 3, value: 120.75, valued: 2, provisional: 1 },
      { id: 'a', label: 'Empty', capturedAt: captures[1]!.capturedAt, count: 0, value: null, valued: 0, provisional: 0 },
      { id: 'm', label: 'Zero', capturedAt: captures[2]!.capturedAt, count: 1, value: 0, valued: 1, provisional: 0 },
    ];
    expect(await records.overview()).toStrictEqual({ ...portfolio, snapshotIndex: index });
    expect(await records.get()).toStrictEqual({ ...portfolio, snapshots: captures });
    const edited = { ...portfolio, settings: { ...portfolio.settings, gridlockThreshold: 13 }, updatedAt: new Date().toISOString() };
    await records.upsert(edited, portfolio.updatedAt);

    expect(await records.overview()).toStrictEqual({ ...edited, snapshotIndex: index });
    expect(await records.snapshot('z')).toStrictEqual(captures[0]);
    expect((await older.client.execute('SELECT snapshots FROM portfolios')).rows[0]?.['snapshots']).toBe('[]');
    const full = await records.get();
    expect(full).toStrictEqual({ ...edited, snapshots: captures });
    const backup = exportToJson({
      portfolio: full, projects: [], ideas: [], gateReviews: [], postLaunchReviews: [], scenarios: [], objectives: [], scorecards: [],
    });
    expect(importFromJson(backup)).toMatchObject({ data: { portfolio: full }, notes: [] });
  });

  it.each([
    ['before the column', '0065_add_portfolio_snapshots', null],
    ['absent history', MIGRATION, null],
    ['empty history', MIGRATION, '[]'],
  ] as const)('preserves the backup shape for %s', async (_case, migration, stored) => {
    const older = await seeded(stored, migration);
    await older.migrateToCurrent();
    const records = createDrizzleDAL(older.db).portfolio;
    expect(await records.overview()).toStrictEqual({ ...portfolio, snapshotIndex: [] });
    const edited = { ...portfolio, updatedAt: new Date().toISOString(), settings: { ...portfolio.settings, gridlockThreshold: 7 } };
    await records.upsert(edited, portfolio.updatedAt);
    expect(await records.get()).toStrictEqual(stored === null ? edited : { ...edited, snapshots: [] });
  });

  it.each([
    ['a truncated array', JSON.stringify(captures).slice(0, -1)],
    ['duplicate capture ids', JSON.stringify([...captures, captures[0]])],
  ])('leaves the original data intact on %s', async (_case, damaged) => {
    const older = await seeded(damaged);
    await expect(older.migrateToCurrent()).rejects.toThrow();
    expect((await older.client.execute('SELECT snapshots FROM portfolios')).rows[0]?.['snapshots']).toBe(damaged);
  });

  it('refuses a partial backup if the middle capture has become unreadable', async () => {
    const older = await seeded(JSON.stringify(captures));
    await older.migrateToCurrent();
    await older.client.execute("UPDATE portfolioSnapshots SET capture = '{}' WHERE id = 'a'");
    const records = createDrizzleDAL(older.db).portfolio;
    await expect(records.get()).rejects.toThrow();
    await expect(records.snapshot('a')).rejects.toThrow();
    expect(await records.snapshot('m')).toStrictEqual(captures[2]);
  });

  it('refuses a valid-looking snapshot with fewer project rows than its timeline entry', async () => {
    const older = await seeded(JSON.stringify(captures));
    await older.migrateToCurrent();
    await older.client.execute("UPDATE portfolioSnapshots SET capture = json_set(capture, '$.items', json('[]')) WHERE id = 'z'");
    const records = createDrizzleDAL(older.db).portfolio;
    await expect(records.get()).rejects.toThrow();
    await expect(records.snapshot('z')).rejects.toThrow();
  });
});
