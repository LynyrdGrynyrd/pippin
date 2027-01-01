# Check a backup before a restore rehearsal

Use a checkout of the Pippin release that made the backup and a supported Node.js version. Make a [standalone team backup](self-hosting.md#back-up) and keep the original private. Run this check on a closed local copy. Never point it at a running service's database or remove SQLite sidecars to force a pass.

```sh
node scripts/operations-readiness.mjs /private/rehearsal/backup.db
```

The command requires one explicit local file. It ignores server settings, opens the backup read-only in SQLite immutable mode and makes no network requests. It builds a separate, empty reference database in memory from this checkout's migrations. It neither replaces nor migrates the supplied backup.

The command prints one JSON object to standard output. It reports check names, outcomes, migration counts when available and a fixed message. It omits paths, account details, rows and raw database errors.

| Check | What passes |
| --- | --- |
| backup | A regular file without a WAL, shared memory or journal sidecar. The file identity, size and modification time remain stable during inspection. |
| integrity | SQLite reports a successful full integrity check. |
| migrations | The recorded migration timestamps match this release's journal in full. |
| schema | Application tables, indexes, views and triggers match the SQL definitions in a fresh database. SQLite internals and Drizzle bookkeeping are excluded. |
| foreignKeys | SQLite reports no broken foreign key references. |
| director | At least one account has the director role. |

**Exit 1** means a check failed. Later checks are marked `skipped`. Check file provenance and release compatibility before making a fresh copy. An older schema, a local schema customization or different SQL formatting can fail the strict comparison even if data is recoverable.

**Exit 0** means `ready-for-rehearsal`. The report always says `"restored": false`. It cannot confirm that a manually copied file contains the latest writes, that users can sign in, that portfolio records decode correctly or that a backup is authentic. Restore a disposable copy on an isolated service, verify accounts, permissions and portfolio history against an independent inventory, and record the recovery time. Follow the [team recovery procedure](self-hosting.md) before any production restore.
