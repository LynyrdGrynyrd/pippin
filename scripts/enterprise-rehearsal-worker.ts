/** Child of enterprise-rehearsal.ts only. The parent stops this process inside the final transaction. */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { isDeepStrictEqual } from 'node:util';
import { BASE_VERSION_HEADER } from '@/composition/data/api/base-version';
import { createApiDAL } from '@/composition/data/dal-api';
import { createDrizzleDAL } from '@/composition/data/dal-server';
import { demoSnapshot, ReplaceAllSnapshotSchema } from '@/composition/data/replace-all-snapshot';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { auditScope } from '@/db/audit';
import { getDb, getDbClient, type Db } from '@/db/client';
import type { AuditPage } from '@/db/audit-history';
import { runMigrations } from '@/db/migrate';
import { newProject, PrismProjectSchema, settleProject, type PrismProject } from '@/modules/projects/model';
import { createInvite } from '@/platform/auth/invites';
import { INVITE_HEADER } from '@/platform/auth/invite-header';

const EDITORS = 200;
const PROJECTS = 1000;
const SHARED = 40;

function seed() {
  const snapshot = ReplaceAllSnapshotSchema.parse(demoSnapshot(MATERIALS_SET));
  const now = '2026-01-01T00:00:00.000Z';
  while (snapshot.projects.length < PROJECTS) {
    const i = snapshot.projects.length;
    const project = newProject({
      id: 'rehearsal-' + i, name: 'Synthetic project ' + i, portfolioId: snapshot.portfolio.id,
      stage: 'development', gateNumber: 3, innovationType: 'incremental', processVariant: 'full',
      trackType: 'commercial', financials: MATERIALS_SET.projects[i % MATERIALS_SET.projects.length]!.financials,
      sponsor: '', lead: '', description: '',
    }, now);
    snapshot.projects.push(settleProject(project, project, now));
  }
  return ReplaceAllSnapshotSchema.parse(snapshot);
}

async function editor(db: Db, i: number) {
  const { auth } = await import('@/platform/auth/auth');
  assert(auth);
  const headers = new Headers();
  if (i > 0) headers.set(INVITE_HEADER, (await createInvite(db, 'director', null)).token);
  const response = await auth.api.signUpEmail({
    body: { name: 'Editor ' + i, email: 'editor-' + i + '@example.test', password: randomBytes(24).toString('hex') },
    headers, asResponse: true,
  });
  assert(response.ok, 'Could not create a local fixture');
  const cookie = response.headers.getSetCookie().map((entry) => entry.split(';')[0]).join('; ');
  assert(cookie);
  const { user } = await response.json() as { user: { id: string } };
  return { cookie, id: user.id };
}

/** Loopback HTTP transport to the app's authenticated handlers. No public listener or Next build. */
async function listen() {
  const { GET, PATCH } = await import('@/app/api/dal/projects/[id]/route');
  const server = createServer(async (incoming, outgoing) => {
    try {
      const id = incoming.url?.match(/^\/api\/dal\/projects\/([\w-]+)$/)?.[1];
      const method = incoming.method;
      assert(id && (method === 'GET' || method === 'PATCH'));
      const request = new Request('http://127.0.0.1' + incoming.url, {
        method,
        headers: {
          cookie: incoming.headers.cookie ?? '',
          'content-type': 'application/json',
          [BASE_VERSION_HEADER]: String(incoming.headers[BASE_VERSION_HEADER] ?? ''),
        },
        ...(method === 'PATCH' ? { body: await text(incoming) } : {}),
      });
      const handle = method === 'PATCH' ? PATCH : GET;
      const response = await handle(request, { params: Promise.resolve({ id }) });
      outgoing.writeHead(response.status, { 'content-type': 'application/json' });
      outgoing.end(await response.text());
    } catch {
      outgoing.writeHead(500).end();
    }
  });
  // A slow wave may leave a previous editor's connection idle while SQLite serializes writes.
  server.keepAliveTimeout = 60_000;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  return 'http://127.0.0.1:' + address.port + '/api/dal/projects/';
}

function append(project: PrismProject, tag: string) {
  const now = new Date(Math.max(Date.now(), Date.parse(project.updatedAt) + 1)).toISOString();
  return settleProject({ ...project, tags: [...project.tags, tag] }, project, now);
}

/** Verify the same tags and audit actors through a director's normal project list and audit pages. */
async function readBack(origin: string, cookie: string, expected: string[]) {
  async function get<T>(path: string): Promise<T> {
    const response = await fetch(origin + '/api/dal/' + path, { headers: { cookie }, redirect: 'error' });
    assert.equal(response.status, 200, 'Readback failed');
    return response.json();
  }
  const projects = await get<PrismProject[]>('projects');
  assert.equal(projects.length, PROJECTS);
  const tags = savedEdits(projects);
  assert(isDeepStrictEqual(tags.sort(), expected), 'Project list does not match acknowledged edits');
  const audits: string[] = [];
  let cursor: number | null = null;
  do {
    const page: AuditPage = await get<AuditPage>('audit' + (cursor === null ? '' : '?before=' + cursor));
    for (const event of page.entries) {
      if (event.action !== 'update' || event.entity !== 'projects') continue;
      assert(event.fields.split(',').includes('tags'));
      audits.push(event.recordId + '/' + event.actor);
    }
    assert(page.next === null || cursor === null || page.next < cursor, 'Audit pagination did not advance');
    cursor = page.next;
  } while (cursor !== null);
  assert(isDeepStrictEqual(audits.sort(), expected), 'Audit pages do not match acknowledged edits');
  return { httpEdits: tags.length, httpAuditUpdates: audits.length };
}

function savedEdits(projects: PrismProject[]) {
  return projects.flatMap((p) => p.tags.filter((tag) => tag.startsWith('edit-')).map((tag) => p.id + '/' + tag.slice(5)));
}

/** Only this isolated worker acts as the browser. Drop one reply after the server has committed. */
async function loseAcknowledgment(endpoint: string, origin: string, projectId: string, editor: { id: string; cookie: string }) {
  const uri = endpoint + projectId;
  const transport = globalThis.fetch;
  const methods: string[] = [];
  const dropped: RequestInit[] = [];
  const projects = createApiDAL().projects;
  const tag = 'receipt-' + editor.id;
  let change: PrismProject;
  try {
    globalThis.fetch = async (path, init) => {
      assert(path === '/api/dal/projects/' + projectId, 'Unexpected project request');
      methods.push(init?.method ?? 'GET');
      const headers = new Headers(init?.headers);
      headers.set('cookie', editor.cookie);
      headers.set('origin', origin);
      const request: RequestInit = { ...init, headers, redirect: 'error' };
      const response = await transport(uri, request);
      if (init?.method !== 'PATCH') return response;
      assert(response.status === 200 && (await response.json()).ok, 'The response-loss edit did not commit');
      dropped.push(request);
      throw new TypeError('Simulated response loss');
    };
    const base = await projects.get(projectId);
    assert(base && base.id === projectId && !base.tags.includes(tag), 'Expected a project without a recovery marker');
    change = append(base, tag);
    await projects.update(projectId, change);
  } finally {
    globalThis.fetch = transport;
  }
  assert.deepEqual(methods, ['GET', 'PATCH', 'GET'], 'The API client should reconcile the missing reply by reading once');
  assert.equal(dropped.length, 1);
  // Repeat the exact request on its original base, independently of the client that reconciled it.
  const retry = await transport(uri, dropped[0]!);
  assert.equal(retry.status, 409, 'The stale retry was not refused');
  const current = PrismProjectSchema.parse((await retry.json()).current);
  assert(current.id === projectId && current.updatedAt === change.updatedAt && isDeepStrictEqual(current.tags, change.tags),
    'The stale retry did not return the committed edit and all prior tags');
  return { repliesLost: dropped.length, staleRetryStatus: retry.status };
}

async function run() {
  assert(process.send && process.env.NODE_ENV === 'test', 'Run scripts/enterprise-rehearsal.ts instead');
  process.once('disconnect', () => process.exit(1));
  const url = process.env.PIPPIN_DB;
  assert(url?.startsWith('file:') && !existsSync(url.slice(5)), 'A fresh database is required');
  await runMigrations();
  const db = getDb()!;
  const dal = createDrizzleDAL(db);
  const data = seed();
  await dal.replaceAll(data);
  const editors = [];
  for (let i = 0; i < EDITORS; i++) {
    editors.push(await editor(db, i));
    if (editors.length % 50 === 0) console.log('Local editors ready', editors.length);
  }
  assert.equal(new Set(editors.map((editor) => editor.id)).size, EDITORS);
  const production = process.argv.includes('--production');
  const origin = process.env.BETTER_AUTH_URL!;
  if (production) {
    const serving = once(process, 'message');
    process.send('seeded');
    assert.equal((await serving)[0], 'serve');
  }
  const endpoint = production ? origin + '/api/dal/projects/' : await listen();
  console.log('Running authenticated project edits on loopback');
  const expected: string[] = [];
  let conflicts = 0;
  const start = performance.now();

  // A barrier makes all five members of each group read the same version before any can save.
  for (let round = 0; round <= PROJECTS / EDITORS; round++) {
    const changes = await Promise.all(editors.map(async ({ cookie, id }, i) => {
      const index = round < PROJECTS / EDITORS ? round * EDITORS + i : EDITORS + (i + 1) % SHARED;
      const projectId = data.projects[index]!.id;
      const uri = endpoint + projectId;
      const response = await fetch(uri, { headers: { cookie }, redirect: 'error' });
      assert.equal(response.status, 200, 'Could not load a project');
      const base = PrismProjectSchema.parse(await response.json());
      assert.equal(base.id, projectId);
      return { cookie, id, uri, base };
    }));
    await Promise.all(changes.map(async ({ cookie, id, uri, base }) => {
      for (let attempt = 0; attempt < EDITORS / SHARED; attempt++) {
        const response = await fetch(uri, {
          method: 'PATCH', redirect: 'error',
          headers: { cookie, origin, 'content-type': 'application/json', [BASE_VERSION_HEADER]: base.updatedAt },
          body: JSON.stringify(append(base, 'edit-' + id)),
        });
        const body = await response.json();
        if (response.status === 200 && body.ok) {
          expected.push(base.id + '/' + id);
          return;
        }
        assert.equal(response.status, 409, 'Project write failed');
        conflicts++;
        const current = PrismProjectSchema.parse(body.current);
        assert.equal(current.id, base.id);
        assert.notEqual(current.updatedAt, base.updatedAt);
        base = current;
      }
      assert.fail('Write attempts exhausted');
    }));
    console.log('Acknowledged project edits', expected.length);
  }
  const elapsedMs = Math.round(performance.now() - start);
  expected.sort();
  assert.equal(new Set(expected).size, PROJECTS + EDITORS);
  const projects = await dal.projects.list();
  assert.equal(projects.length, PROJECTS);
  const saved = savedEdits(projects);
  assert(isDeepStrictEqual(saved.sort(), expected), 'A confirmed edit is missing or duplicated');
  const rows = await getDbClient()!.execute("SELECT recordId, actor FROM auditEvents WHERE entity='projects' AND action='update'");
  const audits = rows.rows.map((event) => event['recordId'] + '/' + event['actor']);
  assert(isDeepStrictEqual(audits.sort(), expected), 'An edit was missing, duplicated or attributed to the wrong actor in the audit log');

  const http = production ? await readBack(origin, editors[0]!.cookie, expected) : {};
  // The final project was last changed by a different editor. Keep this probe outside the timed workload.
  const recovery = await loseAcknowledgment(endpoint, origin, data.projects.at(-1)!.id, editors[0]!);
  const ready = once(process, 'message');
  process.send({ editors: editors.length, projects: projects.length, edits: saved.length, audited: audits.length, conflicts, elapsedMs, ...http, ...recovery });
  assert.equal((await ready)[0], 'begin');
  await auditScope.run({ actor: editors[0]!.id }, () => db.transaction(async (tx) => {
    const transaction = createDrizzleDAL(tx);
    const project = projects[0]!;
    await transaction.projects.update(project.id, append(project, 'interrupted'), project.updatedAt);
    assert((await transaction.projects.get(project.id))?.tags.includes('interrupted'));
    process.send!('before commit');
    await new Promise<never>(() => {});
  }));
}

run().catch((error: unknown) => {
  // An underlying database or auth error can contain query values and session details.
  const frame = error instanceof Error ? error.stack?.match(/enterprise-rehearsal-worker\.ts:\d+[:\d]*/)?.[0] : undefined;
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.name : undefined;
  console.error(error instanceof assert.AssertionError ? error.message : 'The rehearsal worker failed', {
    type: error instanceof Error ? error.name : 'unknown', frame, cause,
  });
  process.exit(1);
});
