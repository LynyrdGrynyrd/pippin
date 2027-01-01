/**
 * Run from the repository root with npx tsx scripts/enterprise-rehearsal.ts.
 * Both databases are disposable. Never forward the operator's environment to the server or admin tool.
 */
import assert from 'node:assert/strict';
import { fork, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { createClient } from '@libsql/client';
import { checkBuild, choosePort, host, ready, stop } from './enterprise-team-server';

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
    // A separate edit lost its acknowledgment. Check the marker and its actor again on each restored copy.
    const updates = await query("SELECT count(*) FROM auditEvents WHERE entity='projects' AND action='update'");
    assert.equal(updates[0]?.[0], 1201, 'Expected one project update beyond the load run');
    const receipts = await query(`
      SELECT count(*) FROM projects AS p
      JOIN auditEvents AS event ON event.recordId = p.id
      JOIN json_each(p.tags) AS tag ON tag.value = 'receipt-' || event.actor
      WHERE event.entity='projects' AND event.action='update' AND instr(',' || event.fields || ',', ',tags,') > 0`);
    assert.equal(receipts[0]?.[0], 1, 'Expected exactly one recovered tag and matching audit entry');
    return { schema, contents };
  } finally {
    client.close();
  }
}

async function rehearse(folder: string) {
  const db = 'file:' + join(folder, 'team.db');
  const restored = 'file:' + join(folder, 'restored.db');
  const { values } = parseArgs({ options: { production: { type: 'boolean', default: false } } });
  const build = resolve('.next/standalone');
  if (values.production) await checkBuild(build);
  const port = values.production ? await choosePort() : null;
  const origin = 'http://' + host + (port ? ':' + port : '');
  const env = {
    PIPPIN_DB: db, NEXT_PUBLIC_AUTH_ENABLED: 'true', BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'), PIPPIN_OWNER_EMAIL: 'editor-0@example.test',
  };
  const worker = fork('scripts/enterprise-rehearsal-worker.ts', port ? ['--production'] : [], {
    execArgv: ['--import', 'tsx'], env: { ...env, NODE_ENV: 'test' },
  });
  let server: ChildProcess | undefined;
  const exit = once(worker, 'exit');
  const next = async () => {
    const result = await Promise.race([once(worker, 'message'), exit.then(() => null)]);
    assert(result, 'The rehearsal server exited before finishing');
    return result[0];
  };
  const interrupt = () => {
    process.exitCode = 1;
    if (worker.exitCode === null && worker.signalCode === null) worker.kill('SIGKILL');
  };
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  const timeout = setTimeout(interrupt, 600_000);
  try {
    // Seed first. Only the production process serves requests in this mode.
    if (port) {
      assert.equal(await next(), 'seeded');
      server = spawn(process.execPath, [join(build, 'server.js')], {
        stdio: 'ignore',
        env: { ...env, NODE_ENV: 'production', HOSTNAME: host, PORT: String(port), NEXT_TELEMETRY_DISABLED: '1' },
      });
      await ready(server, origin);
      worker.send('serve');
    }
    const run = await next();
    if (port) {
      await stop(server);
      assert.equal(run.httpEdits, 1200);
      assert.equal(run.httpAuditUpdates, 1200);
    }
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
    console.log('PASS', {
      transport: port ? 'Next.js' : 'handler', ...run, tablesRestored: expected.contents.size, backupBytes: copy.length,
      recoveredEditRestored: true, interruptedWriteRolledBack: true,
    });
  } finally {
    clearTimeout(timeout);
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
    if (worker.exitCode === null && worker.signalCode === null) worker.kill('SIGKILL');
    await exit;
    await stop(server);
  }
}

const folder = mkdtempSync(join(tmpdir(), 'pippin-rehearsal-'));
rehearse(folder).finally(() => rmSync(folder, { force: true, recursive: true }));
