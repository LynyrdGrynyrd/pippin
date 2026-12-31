# Team database load and recovery rehearsal

Run `npx tsx scripts/enterprise-rehearsal.ts` from the repository root with the project dependencies installed. Allow a few minutes for the disposable sign-ins, edits and restore. The command exits with a failure if a check fails or times out.

The command creates a private temporary directory for two local SQLite files and removes it on exit. The worker gets a fresh test environment, a one-use secret and fictional data. It ignores your database and credentials. No public listener, mail service, external provider or operator account is needed. Use a machine that permits loopback HTTP and stopping a child process with SIGKILL.

## What runs

1. Apply the current migrations. Load the materials demo plus generated projects through the server data access layer. Create 200 distinct local director sessions through Better Auth, using the first owner and 199 invites in this scratch database.
2. Send five waves of 200 concurrent reads and edits to cover 1,000 projects. The HTTP adapter in `scripts/enterprise-rehearsal-worker.ts` calls Pippin’s real GET and PATCH handlers, including session lookup, role checks, version checks, audit triggers and file-backed transactions.
3. Have the 200 editors work on 40 shared projects, five editors per project. Every editor reads before any of them writes. Each adds an identifiable tag to the project through the normal project calculation path. After a 409 conflict, the simulated client reapplies just its own tag to the newly returned version and retries. This retry strategy is specific to adding independent tags.
4. Match each of the 1,200 acknowledged edits to exactly one saved tag and one audit update with the right project and actor. Verify the database’s integrity and foreign keys. Keep the schema and every application table’s rows in memory for comparison.
5. Write another change in a transaction and read it back inside that transaction. Stop the child process before it can commit. Reopen SQLite and verify that the schema and rows still match the last committed state.
6. Run `scripts/team-admin.mjs` to back up the recovered database and restore it into a fresh file. Check integrity, foreign keys and the schema again. Compare every restored application row, including authentication, project data, audit history and migrations.

The summary reports counts, conflict retries, elapsed milliseconds for the edit workload, restored tables and backup bytes. Timing excludes setup and recovery. It depends on the machine and other running jobs. Keep the actual backup and database files out of logs.

## Limits

This exercises one local company on one server process with synthetic users. The HTTP adapter skips the Next.js proxy, TLS, browsers and external identity providers. The interruption happens inside an actual database transaction after the HTTP workload, before commit. The test does not establish behavior under a lost network acknowledgment, arbitrary simultaneous field edits, multiple hosts or a power failure. A production restore also needs the corresponding deployment configuration and secrets kept separately. Company isolation, outside review and real customer migration remain independent checks.
