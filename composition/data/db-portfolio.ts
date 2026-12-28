import type { ResultSet } from '@libsql/client';
import { and, eq, sql } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import type * as schema from '@/db/schema';
import { portfolios, portfolioSnapshots as history } from '@/db/schema';
import type { Portfolio, PortfolioView } from '@/modules/portfolio/model/prism-portfolio';
import { snapshotSummary } from '@/modules/portfolio/model/portfolio-snapshot';
import { PortfolioSnapshotSchema, SnapshotSummarySchema, type SnapshotChange, type PortfolioSnapshot } from '@/modules/portfolio/model/snapshot-schema';
import { RefusedWrite } from './api/refused-write';
import { decodeRow, encodeRecord } from './db-codec/codec';
import { portfolioCodec } from './db-codec/portfolio';

type Database = BaseSQLiteDatabase<'async', ResultSet, typeof schema>;

function historyRow(portfolioId: string, capture: PortfolioSnapshot) {
  return { portfolioId, id: capture.id, capture: JSON.stringify(capture), summary: JSON.stringify(snapshotSummary(capture)) };
}

/** Reject a damaged row instead of returning an apparently complete timeline or backup. */
function decode<T extends { id: string }>(schema: { parse(input: unknown): T }, row: { id: string; text: string }): T {
  const result = schema.parse(JSON.parse(row.text));
  if (row.id !== result.id) throw new Error('Portfolio history is inconsistent.');
  return result;
}

function verifiedCapture(row: { id: string; summary: string; capture: string | null }) {
  const saved = decode(SnapshotSummarySchema, { id: row.id, text: row.summary });
  if (!row.capture) throw new Error('Missing portfolio snapshot.');
  const capture = decode(PortfolioSnapshotSchema, { id: row.id, text: row.capture });
  const actual = snapshotSummary(capture);
  // Migration 0066 sums legacy amounts in SQLite. Allow for floating point summation order.
  const consistentValue = saved.value === actual.value || (saved.value !== null && actual.value !== null &&
    Math.abs(saved.value - actual.value) <= 0.001 + Math.abs(actual.value) * 1e-12);
  if (!consistentValue || saved.count !== actual.count || saved.valued !== actual.valued ||
      saved.provisional !== actual.provisional || saved.capturedAt !== actual.capturedAt || saved.label !== actual.label) {
    throw new Error('Portfolio snapshot and timeline disagree.');
  }
  return capture;
}

export function portfolioRecords(db: Database, noteUnread: () => void) {
  /** A single statement gives settings and the timeline at exactly the same version. */
  async function read(index: boolean): Promise<PortfolioView | null> {
    const rows = await db.select({
      portfolio: portfolios, id: history.id, summary: history.summary,
      capture: index ? sql<null>`NULL` : history.capture,
    }).from(portfolios).leftJoin(history, eq(history.portfolioId, portfolios.id)).orderBy(sql`${history}.rowid`);
    if (!rows[0]) return null;
    const portfolio = decodeRow(portfolioCodec, rows[0].portfolio);
    if (!portfolio) {
      noteUnread();
      return null;
    }
    const entries = rows.flatMap(({ id, summary, capture }) => id === null || summary === null ? [] : [{ id, summary, capture }]);
    if (index) {
      const { snapshots: _marker, ...fields } = portfolio;
      return { ...fields, snapshotIndex: entries.map(({ id, summary }) => decode(SnapshotSummarySchema, { id, text: summary })) };
    }
    if (entries.length || portfolio.snapshots) portfolio.snapshots = entries.map(verifiedCapture);
    return portfolio;
  }

  async function write(portfolio: Portfolio, mode: 'create' | 'save', base?: string | null, change?: SnapshotChange) {
    const { snapshots, ...settings } = portfolio;
    await db.transaction(async (tx) => {
      const [stored] = await tx.select().from(portfolios);
      const same = stored?.id === portfolio.id && (stored.updatedAt === null || (typeof base === 'string' && stored.updatedAt === Date.parse(base)));
      if (stored && (mode === 'create' || (base !== undefined && !same))) {
        throw new RefusedWrite(409, 'The record changed since it was loaded', decodeRow(portfolioCodec, stored) ?? undefined);
      }
      // Empty list vs absent matters to older exports. All project bodies live in the child rows.
      const row = encodeRecord(portfolioCodec, settings);
      row.snapshots = change || snapshots ? '[]' : stored?.snapshots ?? null;
      const { id, ...values } = row;
      await tx.insert(portfolios).values(row).onConflictDoUpdate({ target: portfolios.id, set: values });

      if (change && 'add' in change) {
        const added = await tx.insert(history).values(historyRow(id, change.add)).onConflictDoNothing();
        if (!added.rowsAffected) throw new RefusedWrite(409, 'This snapshot already exists.');
      } else if (change) {
        const deleted = await tx.delete(history).where(and(eq(history.portfolioId, id), eq(history.id, change.remove)));
        if (!deleted.rowsAffected) throw new RefusedWrite(409, 'Snapshot no longer exists.');
      } else if (snapshots) {
        // Full writes (import, Undo and legacy clients) must also be atomic.
        await tx.delete(history).where(eq(history.portfolioId, id));
        for (const capture of snapshots) await tx.insert(history).values(historyRow(id, capture));
      }
    });
  }

  return {
    get: () => read(false),
    overview: () => read(true),
    async snapshot(id: string) {
      const [row] = await db.select().from(history).where(eq(history.id, id));
      return row ? verifiedCapture(row) : null;
    },
    createFromBrowser: (portfolio: Portfolio) => write(portfolio, 'create'),
    upsert: (portfolio: Portfolio, base?: string | null, change?: SnapshotChange) => write(portfolio, 'save', base, change),
  };
}
