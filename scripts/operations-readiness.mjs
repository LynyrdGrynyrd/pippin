#!/usr/bin/env node
// Check one closed SQLite backup against this checkout. Never infer a target from server settings.
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const steps = {
  backup: 'Supply one closed local backup file without SQLite sidecars.',
  integrity: 'SQLite could not verify the backup. Check the source and make another backup.',
  migrations: 'Check that this Pippin release and the backup have the same migration history.',
  schema: 'The database schema could not be matched to the release migrations.',
  foreignKeys: 'SQLite could not confirm the references between records.',
  director: 'The backup must contain a director account.',
};

function standalone(file) {
  return !!file && !/^(?:[a-z]+:|[/\\]{2})/i.test(file) && lstatSync(file).isFile() &&
    !['-wal', '-shm', '-journal'].some((suffix) => existsSync(file + suffix));
}

function schema(db) {
  // Deployments can add Drizzle's migration lock index when the app first starts.
  return db.prepare(`SELECT type, name, sql FROM sqlite_schema
    WHERE name NOT GLOB 'sqlite_*' AND name NOT IN ('__drizzle_migrations', '__drizzle_migrations_once')
    ORDER BY type, name`).all();
}

/** Rebuild the reference schema from the shipped SQL in memory. Never execute SQL supplied by the backup. */
function matchesSchema(db, folder, entries) {
  const reference = new DatabaseSync(':memory:');
  try {
    for (const { tag } of entries) reference.exec(readFileSync(join(folder, tag + '.sql'), 'utf8'));
    return JSON.stringify(schema(reference)) === JSON.stringify(schema(db));
  } finally {
    reference.close();
  }
}

function inspect(args) {
  const checks = Object.fromEntries(Object.keys(steps).map((name) => [name, 'skipped']));
  let step;
  const report = { status: 'failed', restored: false, checks };
  function fail() {
    checks[step] = 'fail';
    return { ...report, message: steps[step] };
  }
  function start(name) {
    if (step) checks[step] = 'pass';
    step = name;
  }

  let db;
  try {
    start('backup');
    const [file] = args;
    if (args.length !== 1 || !standalone(file)) return fail();
    const original = lstatSync(file, { bigint: true });
    const url = pathToFileURL(file);
    // SQLite can create a shared-memory file even for a read-only connection. Immutable mode
    // prevents that, but ignores the WAL, so this command only accepts a standalone backup.
    url.search = 'mode=ro&immutable=1';
    db = new DatabaseSync(url.href, { readOnly: true });
    start('integrity');
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF;');
    if (db.prepare('PRAGMA integrity_check(1)').get().integrity_check !== 'ok') return fail();

    start('migrations');
    const folder = join(import.meta.dirname, '..', 'drizzle');
    const { entries } = JSON.parse(readFileSync(join(folder, 'meta', '_journal.json'), 'utf8'));
    const applied = db.prepare('SELECT created_at FROM __drizzle_migrations ORDER BY created_at').all();
    report.migrations = { applied: applied.length, expected: entries.length };
    if (!entries.length || entries.length !== applied.length ||
      entries.some(({ when }, i) => when !== Number(applied[i].created_at))) return fail();

    start('schema');
    if (!matchesSchema(db, folder, entries)) return fail();
    start('foreignKeys');
    if (db.prepare('PRAGMA foreign_key_check').get()) return fail();
    start('director');
    if (!db.prepare("SELECT 1 FROM user WHERE role = 'director' LIMIT 1").get()) return fail();

    start('backup');
    const end = lstatSync(file, { bigint: true });
    if (!standalone(file) || end.ino !== original.ino || end.size !== original.size || end.mtimeNs !== original.mtimeNs) return fail();
    checks.backup = 'pass';
    return { ...report, status: 'ready-for-rehearsal', message: 'Restore a copy in isolation and verify sign-in and application data.' };
  } catch {
    // Database errors may include paths, schema text or values. Emit only the failed check.
    return fail();
  } finally {
    db?.close();
  }
}

const report = inspect(process.argv.slice(2));
console.log(JSON.stringify(report));
if (report.status === 'failed') process.exitCode = 1;
