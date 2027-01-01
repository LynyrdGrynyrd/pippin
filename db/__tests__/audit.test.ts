// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { expect, it, vi } from 'vitest';
import { settings } from '../schema';
import { getDb, getDbClient } from '../client';
import { runMigrations } from '../migrate';
import { auditScope } from '../audit';
import { auditHistory } from '../audit-history';

it('attributes simultaneous edits to the right people, omits values and rolls back failed writes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pippin-log-'));
  vi.stubEnv('PIPPIN_DB', 'file:' + join(dir, 'sample.db'));
  try {
    await runMigrations();
    const db = getDb()!;
    await Promise.all(['Ada', 'Kai'].map((actor) => auditScope.run({ actor }, async () => {
      await db.insert(settings).values({ id: actor, key: actor, value: 'private' });
      await db.transaction(async (tx) => {
        await tx.update(settings).set({ value: 'revised' }).where(eq(settings.id, actor));
      });
    })));
    await expect(auditScope.run({ actor: 'Mia' }, () => db.transaction(async (tx) => {
      await tx.delete(settings);
      throw new Error('roll back');
    }))).rejects.toThrow('roll back');
    const client = getDbClient()!;
    expect((await client.execute('select * from auditContext')).rows).toHaveLength(0);
    const { rows } = await client.execute('select actor, recordId, action, fields from auditEvents order by id');
    expect(rows).toHaveLength(4);
    const history = await auditHistory(db, { record: 'Kai' });
    expect(history.entries.map(({ actor }) => actor)).toEqual(['Kai', 'Kai']);
    const previous = await auditHistory(db, { before: history.entries[0]!.id, record: 'Kai' });
    expect(previous.entries.map(({ action }) => action)).toEqual(['create']);
    for (const actor of ['Ada', 'Kai']) {
      expect(rows.filter((r) => r['actor'] === actor)).toEqual([
        { actor, recordId: actor, action: 'create', fields: '' },
        { actor, recordId: actor, action: 'update', fields: 'value' },
      ]);
    }
    await expect(client.execute('DELETE FROM auditEvents')).rejects.toThrow(/append.only/);
  } finally {
    getDbClient()?.close();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
});
