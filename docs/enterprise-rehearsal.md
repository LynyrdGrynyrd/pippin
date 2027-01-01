# Team database load and recovery rehearsal

Run `npx tsx scripts/enterprise-rehearsal.ts` from the repository root with the project dependencies installed. Allow a few minutes for the disposable sign-ins, edits and restore. The command exits with a failure if a check fails or times out.

The command creates a private temporary directory for two local SQLite files and removes it on exit. The worker gets a fresh test environment, a one-use secret and fictional data. It ignores your database and credentials. No public listener, mail service, external provider or operator account is needed. Use a machine that permits loopback HTTP and stopping a child process with SIGKILL.

## Exercise the Next.js server

To run the 200-client workload through the production team server, prepare an auth-enabled build from the same checkout. Use a clean standalone directory without environment files. The command takes no site URL.

```sh
NEXT_PUBLIC_AUTH_ENABLED=true npm run build
node scripts/standalone-assets.mjs
npx tsx scripts/enterprise-rehearsal.ts --production
```

The worker creates the local sessions before the parent starts the server. All project reads and writes then pass through Next.js on a temporary loopback port. A director reads the project list and every page of audit history through the API. The command compares the tags, project IDs and actors with the acknowledged edits and the direct database checks. Expect 1,200 each for `httpEdits` and `httpAuditUpdates`. The server stops before the separate interrupted transaction and restore drill.

## What runs

1. Apply the current migrations. Load the materials demo plus generated projects through the server data access layer. Create 200 distinct local director sessions through Better Auth, using the first owner and 199 invites in this scratch database.
2. Send five waves of 200 concurrent reads and edits to cover 1,000 projects. By default, the HTTP adapter in `scripts/enterprise-rehearsal-worker.ts` calls Pippin’s real GET and PATCH handlers, including session lookup, role checks, version checks, audit triggers and file-backed transactions.
3. Have the 200 editors work on 40 shared projects, five editors per project. Every editor reads before any of them writes. Each adds an identifiable tag to the project through the normal project calculation path. After a 409 conflict, the simulated client reapplies just its own tag to the newly returned version and retries. This retry strategy is specific to adding independent tags.
4. Match each of the 1,200 acknowledged edits to exactly one saved tag and one audit update with the right project and actor.
5. Make one additional edit through the browser's API data layer in the isolated worker. After the server commits, the test transport discards the successful response. Require Pippin to recover by reading the project again. Independently repeat the original PATCH with its old base version. Require HTTP 409 and check that the returned project still has the new tag and every previous tag.
6. Verify database integrity and foreign keys. Check for exactly 1,201 project updates, with one matching tag and audit entry for the extra edit. Keep the schema and every application table’s rows in memory for comparison.
7. Write another change in a transaction and read it back inside that transaction. Stop the child process before it can commit. Reopen SQLite and verify that the schema and rows still match the last committed state.
8. Run `scripts/team-admin.mjs` to back up the recovered database and restore it into a fresh file. Check integrity, foreign keys and the schema again. Repeat the tag and audit checks on both the reopened and restored databases. Compare every restored application row, including authentication, project data, audit history and migrations.

The summary reports counts, conflict retries, elapsed milliseconds for the edit workload, restored tables and backup bytes. The extra edit is outside the 1,200-edit workload and its timings. A successful recovery reports `repliesLost` of 1, `staleRetryStatus` of 409 and `recoveredEditRestored` of true. Timing excludes setup and recovery. It depends on the machine and other running jobs. Keep the actual backup and database files out of logs.

### Limits of the database rehearsal

This exercises one local company on one server process with synthetic users. The default adapter skips the Next.js proxy. Both modes use HTTP clients on loopback. Neither covers TLS, browser rendering or external identity providers. The response loss is simulated after commit with no intervening writer. It does not cover a continued outage, a delayed commit or a colleague editing before the client reads again. The separate interruption happens inside an actual database transaction after the HTTP workload, before commit. Arbitrary simultaneous field edits, multiple hosts and power failures remain untested. A production restore also needs the corresponding deployment configuration and secrets kept separately. Company isolation, outside review and real customer migration remain independent checks.

## Concurrent edits in the production team UI

Run this separate check with Chromium installed for Playwright, or set `PLAYWRIGHT_CHROMIUM_PATH` to a local Chromium executable. From the checkout root, prepare a production team build and its static files. Skip the first two commands if those files are ready.

```sh
NEXT_PUBLIC_AUTH_ENABLED=true npm run build
node scripts/standalone-assets.mjs
npx tsx scripts/enterprise-browser-rehearsal.ts
npx tsx scripts/enterprise-browser-rehearsal.ts --pairs 2 --projects 1000
```

The default is two pairs of editors and 20 projects. Choose 1 to 8 pairs and at least one project per pair, up to 1,000. Each editor needs a Chromium profile with the portfolio open. Start small on a machine with limited memory. To reuse a separate trusted copy of the same build, pass `--build-dir` and the directory containing `server.js`, `public`, `.next/static` and `drizzle`. Keep environment files out of the build.

The script starts the standalone Next.js server on loopback with its own secret, temporary SQLite file and fictional owner. It accepts no server URL. It removes the database and its backups on exit. Allow up to ten minutes. All profiles share one host, so the rehearsal waits eleven seconds after every third registration before inviting another editor. This leaves the normal sign-up limit in effect and keeps setup outside the timed editing rounds. The invite and import steps use the signed-in director’s normal API. Each editor signs up through the form in a separate browser profile.

1. Each pair opens one shared project. One editor changes Lead and the other changes Sponsor. Everyone finishes typing before anyone clicks Save. The check requires both saves to start from the same version, one HTTP 409 and a successful retry by Pippin. It reads both values back.
2. Both editors now propose different sponsors. The script checks that the losing editor sees the saved sponsor alongside their own unsaved text. It reads back the winning value and checks the audit history before that editor explicitly combines the two names and saves again.
3. Each accepted edit must have one audit entry matching its project, actor and changed field. The two refusals per pair must add none. The script checks for unexpected browser errors, allowing the expected HTTP 409 diagnostics and the form’s refused save.
4. The script closes every profile and restarts the production server on the same database. The owner signs in with a fresh profile. The script compares all project data and each shared project’s audit history with the pre-restart records, then reopens the forms and checks both fields.

The summary counts browser editors, shared projects, retries, conflict resolutions and acknowledged edits. The elapsed time covers both editing rounds and the intervening checks. This is a small browser concurrency check on one machine. The 200-editor database run above uses a different client and workload. Neither run measures service capacity for a paying customer.
