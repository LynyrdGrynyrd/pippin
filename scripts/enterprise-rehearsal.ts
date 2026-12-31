/**
 * Run from the repository root with npx tsx scripts/enterprise-rehearsal.ts.
 * Both databases are disposable. Never forward the operator's environment to the server or admin tool.
 */
import assert from 'node:assert/strict';
import { fork, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { createClient } from '@libsql/client';

function admin(command: 'backup' | 'restore', db: string, input?: Buffer) {
  const result = spawnSync(process.execPath, ['scripts/team-admin.mjs', command], {
    env: { NODE_ENV: 'test', PIPPIN_DB: db },
    maxBuffer: 128 * 1024 * 1024,
    ...(input ? { input } : {}),
  });
  assert.equal(result.status, 0, 'team-admin ' + command + ' failed');
  return result.stdout;
}

/** Check every application table, including auth, migrations and audit history. Never print any rows. */
async function inventory(url: string) {
  const client = createClient({ url });
  try {
    const query = async (sql: string) => (await client.execute(sql)).rows;
    assert.equal((await query('PRAGMA integrity_check'))[0]?.[0], 'ok');
    assert.equal((await query('PRAGMA foreign_key_check')).length, 0);
    const schema = await query("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name");
    const tables = schema.filter((row) => row['type'] === 'table');
    const contents = new Map<string, string[]>();
    for (const table of tables) {
      const name = String(table['name']);
      const rows = await query('SELECT * FROM "' + name.replaceAll('"', '""') + '"');
      contents.set(name, rows.map((row) => JSON.stringify(row)).sort());
    }
    assert.equal(contents.get('user')?.length, 200);
    assert.equal(contents.get('projects')?.length, 1000);
    assert.equal(contents.get('auditContext')?.length, 0);
    return { schema, contents };
  } finally {
    client.close();
  }
}

async function rehearse(folder: string) {
  const db = 'file:' + join(folder, 'team.db');
  const restored = 'file:' + join(folder, 'restored.db');
  const worker = fork('scripts/enterprise-rehearsal-worker.ts', [], {
    execArgv: ['--import', 'tsx'],
    env: {
      NODE_ENV: 'test', PIPPIN_DB: db, NEXT_PUBLIC_AUTH_ENABLED: 'true',
      BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
      BETTER_AUTH_URL: 'http://127.0.0.1', PIPPIN_OWNER_EMAIL: 'editor-0@example.test',
    },
  });
  const exit = once(worker, 'exit');
  const next = async () => {
    const result = await Promise.race([once(worker, 'message'), exit.then(() => null)]);
    assert(result, 'The rehearsal server exited before finishing');
    return result[0];
  };
  const timeout = setTimeout(() => worker.kill('SIGKILL'), 600_000);
  try {
    const run = await next();
    assert.equal(run.edits, 1200);
    assert(run.conflicts >= 160);
    const expected = await inventory(db);
    const started = next();
    worker.send('begin');
    assert.equal(await started, 'before commit');
    worker.kill('SIGKILL');
    assert.equal((await exit)[1], 'SIGKILL');
    assert(isDeepStrictEqual(await inventory(db), expected), 'A committed row changed or an interrupted write survived');
    const copy = admin('backup', db);
    admin('restore', restored, copy);
    assert(isDeepStrictEqual(await inventory(restored), expected), 'The restored database differs from the live database');
    console.log('PASS', { ...run, tablesRestored: expected.contents.size, backupBytes: copy.length, interruptedWriteRolledBack: true });
  } finally {
    clearTimeout(timeout);
    if (worker.exitCode === null && worker.signalCode === null) worker.kill('SIGKILL');
    await exit;
  }
}

const folder = mkdtempSync(join(tmpdir(), 'pippin-rehearsal-'));
rehearse(folder).finally(() => rmSync(folder, { force: true, recursive: true }));
