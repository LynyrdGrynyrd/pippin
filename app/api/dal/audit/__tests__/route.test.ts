// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { getDb, getDbClient } from '@/db/client';
import { runMigrations } from '@/db/migrate';
import { auditEvents } from '@/db/schema';
import { GET } from '../route';

vi.mock('@/platform/auth/auth-session', () => ({
  getAuthenticatedUser: async () => ({ userId: 'director1', role: 'director' }),
}));

const dir = mkdtempSync(join(tmpdir(), 'pippin-history-'));
const read = (query: string) => GET(new Request('http://localhost/api/dal/audit?' + query));

beforeAll(async () => {
  vi.stubEnv('PIPPIN_DB', 'file:' + join(dir, 'sample.db'));
  await runMigrations();
  const at = Date.parse('2024-02-29T00:00:00Z');
  const update = { actor: 'Kai', entity: 'projects', action: 'update', recordId: 'film', fields: 'lead', at };
  const session = { ...update, entity: 'session', fields: '', recordId: 'session1' };
  await getDb()!.insert(auditEvents).values([
    { ...update, at: at - 1 },
    ...Array.from({ length: 50 }, (_, i) => ({ ...update, at: at + i })),
    { ...update, at: at + 86_399_999 },
    { ...update, at: at + 86_400_000 },
    { ...update, actor: 'Other' },
    { ...update, recordId: 'another' },
    { ...update, action: 'create' },
    { ...update, action: 'delete' },
    { ...update, entity: 'gateReviews', action: 'create', recordId: 'gate1' },
    { ...session, action: 'create' },
    { ...session, action: 'delete' },
  ]);
});

afterAll(() => {
  getDbClient()?.close();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

it('filters before paginating, including both edges of one UTC day', async () => {
  const query = 'event=update&record=film&actor=Kai&from=2024-02-29&through=2024-02-29';
  const response = await read(query);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const { entries, next } = await response.json();
  expect(entries).toHaveLength(50);
  expect(entries[0].at).toBe(Date.parse('2024-02-29T23:59:59.999Z'));
  expect(next).toBe(entries.at(-1).id);
  const older = await (await read(query + '&before=' + next)).json();
  expect(older.entries).toHaveLength(1);
  expect(older.entries[0].at).toBe(Date.parse('2024-02-29T00:00:00Z'));
  expect(older.next).toBeNull();
});

it.each([
  ['sign-in', ['session1']],
  ['session-end', ['session1']],
  ['create', ['gate1', 'film']],
  ['delete', ['film']],
  ['gate-review', ['gate1']],
] as const)('distinguishes %s events', async (event, ids) => {
  const { entries } = await (await read('actor=Kai&event=' + event)).json();
  expect(entries.map((entry: { recordId: string }) => entry.recordId)).toEqual(ids);
  if (event === 'sign-in') expect(entries[0].action).toBe('create');
  if (event === 'session-end') expect(entries[0].action).toBe('delete');
});

it.each([
  'from=2023-02-29', 'through=0027-01-01', 'through=2026-04-31', 'from=2026-03-02&through=2026-03-01',
  'event=unknown', 'event=create&event=delete', 'actor=%20', 'actor=' + 'x'.repeat(257), 'before=1e1', 'record=film&record=gate1',
])('rejects invalid or ambiguous filters %s', async (query) => {
  expect((await read(query)).status).toBe(400);
});
