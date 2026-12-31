// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const root = mkdtempSync(path.join(tmpdir(), 'pippin-readiness-'));
const template = path.join(root, 'template.db');
let file: string;
function check(...args: string[]) {
  const result = spawnSync(process.execPath, ['scripts/operations-readiness.mjs', ...args], {
    encoding: 'utf8', env: { NODE_ENV: 'test', PIPPIN_DB: `file:${template}` },
  });
  const output = result.stdout + result.stderr;
  expect(output).not.toContain(root);
  expect(output).not.toContain('example.test');
  expect(output).not.toContain('Sample name');
  return { code: result.status, report: JSON.parse(result.stdout) };
}

beforeAll(async () => {
  const db = createClient({ url: `file:${template}` });
  try {
    await migrate(drizzle(db), { migrationsFolder: 'drizzle' });
    await db.execute("INSERT INTO user (id, name, email, emailVerified, role, createdAt, updatedAt) VALUES ('a', 'Sample name', 'sample@example.test', 0, 'director', 0, 0)");
  } finally {
    db.close();
  }
});
beforeEach(() => {
  file = path.join(mkdtempSync(path.join(root, 'case-')), 'review copy.db');
  copyFileSync(template, file);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('operations readiness', () => {
  it('reads a closed backup without writing it or creating SQLite sidecars', () => {
    const before = readFileSync(file);
    expect(check(file)).toMatchObject({
      code: 0,
      report: { status: 'ready-for-rehearsal', restored: false,
        checks: { integrity: 'pass', migrations: 'pass', schema: 'pass', foreignKeys: 'pass', director: 'pass' } },
    });
    expect(readFileSync(file)).toEqual(before);
    expect(readdirSync(path.dirname(file))).toEqual([path.basename(file)]);
  });

  it('accepts the standalone copy made by the existing team backup command', () => {
    const backup = spawnSync(process.execPath, ['scripts/team-admin.mjs', 'backup'], {
      env: { NODE_ENV: 'test', PIPPIN_DB: 'file:' + template }, maxBuffer: 5_000_000,
    });
    expect(backup.status).toBe(0);
    writeFileSync(file, backup.stdout);
    expect(check(file)).toMatchObject({ code: 0, report: { status: 'ready-for-rehearsal', restored: false } });
  }, 20000);

  it('requires an explicit local file and never creates a missing one or falls back to PIPPIN_DB', () => {
    const missing = path.join(root, 'missing.db');
    for (const args of [[], ['https://example.test/backup.db'], [missing], [root]]) {
      expect(check(...args)).toMatchObject({ code: 1, report: { status: 'failed', checks: { backup: 'fail', integrity: 'skipped' } } });
    }
    expect(existsSync(missing)).toBe(false);
  });

  it('refuses a backup with sidecars and a damaged database', () => {
    for (const suffix of ['-wal', '-shm', '-journal']) {
      writeFileSync(file + suffix, '');
      expect(check(file)).toMatchObject({ code: 1, report: { checks: { backup: 'fail' } } });
      rmSync(file + suffix);
    }
    writeFileSync(file, 'Sample name');
    expect(check(file)).toMatchObject({ code: 1, report: { checks: { integrity: 'fail', schema: 'skipped' } } });
  });

  it.each([
    ['migrations', "INSERT INTO __drizzle_migrations(hash, created_at) VALUES ('unknown', 9999999999999)"],
    ['migrations', 'DELETE FROM __drizzle_migrations WHERE created_at = (SELECT min(created_at) FROM __drizzle_migrations)'],
    ['schema', 'DROP TRIGGER audit_projects_update'],
    ['schema', 'ALTER TABLE projects RENAME COLUMN lead TO oldLead'],
    ['director', "UPDATE user SET role = 'viewer'"],
    ['foreignKeys', "PRAGMA foreign_keys=OFF; INSERT INTO session (id, token, userId, createdAt, updatedAt, expiresAt) VALUES ('orphan', 'fictional', 'missing', 0, 0, 0)"],
  ])('rejects a copy that fails %s', async (name, sql) => {
    const client = createClient({ url: `file:${file}`, concurrency: 1 });
    try {
      await client.executeMultiple(sql);
    } finally {
      client.close();
    }
    expect(check(file)).toMatchObject({ code: 1, report: { status: 'failed', restored: false, checks: { [name]: 'fail' } } });
  });
});
