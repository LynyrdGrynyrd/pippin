// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { getDb, getDbClient } from '@/db/client';
import { runMigrations } from '@/db/migrate';
import { account, auditEvents, session, user, verification } from '@/db/schema';
import { subjectKey } from '@/platform/auth/company';
import { createPasswordLink, setMemberRole } from '@/platform/auth/members';
import { GET as discover } from '@/app/api/scim/v2/[...discovery]/route';
import { GET, PATCH, POST } from '@/app/api/scim/v2/Users/[[...id]]/route';

const dir = mkdtempSync(join(tmpdir(), 'pippin-profile-'));
const issuer = 'https://directory.example.test';
const root = 'https://pilot.example.test/api/scim/v2/';
const headers = { authorization: 'Bearer ' + randomBytes(32).toString('hex'), 'content-type': 'application/scim+json' };
const context = (id?: string) => ({ params: Promise.resolve(id ? { id: [id] } : {}) });
const now = new Date();

beforeAll(async () => {
  vi.stubEnv('PIPPIN_DB', 'file:' + join(dir, 'sample.db'));
  vi.stubEnv('PIPPIN_OIDC_ISSUER', issuer);
  vi.stubEnv('PIPPIN_OIDC_CLIENT_ID', 'pilot');
  vi.stubEnv('PIPPIN_OIDC_CLIENT_SECRET', randomBytes(32).toString('hex'));
  vi.stubEnv('PIPPIN_DIRECTORY_TOKEN', headers.authorization.slice('Bearer '.length));
  await runMigrations();
  await getDb()!.insert(user).values({ id: 'owner', role: 'director', name: 'Owner', email: 'owner@example.test', createdAt: now, updatedAt: now });
});

afterAll(() => {
  getDbClient()?.close();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

async function provision(name: string): Promise<string> {
  const response = await POST(new Request(root + 'Users', {
    headers, method: 'POST', body: JSON.stringify({ userName: name + '@example.test', externalId: name, displayName: name }),
  }), context());
  expect(response.status).toBe(201);
  return (await response.json()).id;
}

const change = (id: string, ...operations: unknown[]) => PATCH(new Request(root + 'Users/' + id, {
  headers, method: 'PATCH', body: JSON.stringify({ Operations: operations }),
}), context(id));

const read = (id: string) => GET(new Request(root + 'Users/' + id, { headers }), context(id));
const filter = (value: string) => GET(new Request(root + 'Users?filter=' + encodeURIComponent(value), { headers }), context());

it('renames a member in one audited change and retires the old sign-ins and password links', async () => {
  const db = getDb()!;
  const id = await provision('Kai');
  await setMemberRole(db, 'owner', id, 'evaluator');
  await db.update(user).set({ emailVerified: true }).where(eq(user.id, id));
  await db.insert(session).values({
    id: 'active', userId: id, token: randomBytes(32).toString('hex'), createdAt: now, updatedAt: now,
    expiresAt: new Date(now.getTime() + 60_000),
  });
  expect(await createPasswordLink(db, 'owner', id)).toHaveProperty('expiresAt');
  const edits = [
    { op: 'Replace', path: 'displayName', value: ' Kai Lee ' },
    { op: 'replace', path: 'username', value: 'Kai.Lee@example.test' },
  ];
  const renamed = await change(id, ...edits);
  expect(renamed.status).toBe(200);
  const resource = { id, userName: 'kai.lee@example.test', displayName: 'Kai Lee', externalId: 'Kai', active: true };
  expect(await renamed.json()).toMatchObject(resource);
  expect(await (await read(id)).json()).toMatchObject(resource);
  expect(await db.select().from(user).where(eq(user.id, id))).toMatchObject([{ role: 'evaluator', emailVerified: false }]);
  expect(await db.select({ key: account.accountId }).from(account).where(eq(account.userId, id))).toEqual([{ key: subjectKey(issuer, 'Kai') }]);
  expect(await db.select({ id: session.id }).from(session).where(eq(session.userId, id))).toEqual([]);
  expect(await db.select({ id: verification.id }).from(verification).where(eq(verification.value, id))).toEqual([]);
  expect(await (await filter('externalId eq "Kai"')).json()).toMatchObject({ totalResults: 1, Resources: [resource] });
  expect(await (await filter('userName eq "kai@example.test"')).json()).toMatchObject({ totalResults: 0 });
  expect((await change(id, ...edits)).status).toBe(200);
  const events = await db.select().from(auditEvents).where(and(
    eq(auditEvents.recordId, id), eq(auditEvents.actor, 'directory'), eq(auditEvents.action, 'update'),
  ));
  expect(events).toMatchObject([{ entity: 'user', fields: expect.stringContaining('email') }]);
  expect(events[0]?.fields.split(',')).toContain('name');
});

it('handles pathless replacements and leaves the whole profile unchanged on an email conflict or invalid field', async () => {
  const db = getDb()!;
  const id = await provision('Remy');
  await db.insert(session).values({
    id: 'active-remy', userId: id, token: randomBytes(32).toString('hex'), createdAt: now, updatedAt: now,
    expiresAt: new Date(now.getTime() + 60_000),
  });
  const rename = await change(id, { op: 'replace', value: { displayName: 'Remy Sanchez', active: true } });
  expect(rename.status).toBe(200);
  expect((await change(id,
    { op: 'replace', path: 'displayName', value: 'Remy S.' },
    { op: 'replace', path: 'userName', value: 'Owner@example.test' },
  )).status).toBe(409);
  expect((await change(id, { op: 'replace', value: { userName: 'remy.s@example.test', displayName: ' ' } })).status).toBe(400);
  expect((await read(id)).status).toBe(200);
  expect(await (await read(id)).json()).toMatchObject({ id, displayName: 'Remy Sanchez', userName: 'remy@example.test', externalId: 'Remy' });
  expect(await db.select({ id: session.id }).from(session).where(eq(session.userId, id))).toEqual([{ id: 'active-remy' }]);
});

it('keeps the last director through a rename and scheduled deactivation', async () => {
  const db = getDb()!;
  const id = await provision('Chris');
  expect(await setMemberRole(db, 'owner', id, 'director')).toBe('done');
  expect(await setMemberRole(db, 'owner', 'owner', 'viewer')).toBe('done');
  try {
    expect((await change(id, { op: 'Replace', path: 'userName', value: 'chris.a@example.test' })).status).toBe(200);
    expect((await change(id, { op: 'Replace', path: 'active', value: false })).status).toBe(409);
    expect(await db.select({ id: user.id }).from(user).where(eq(user.role, 'director'))).toEqual([{ id }]);
  } finally {
    await setMemberRole(db, null, 'owner', 'director');
  }
});

it('advertises the supported SCIM operations and user schema', async () => {
  const get = (...discovery: string[]) => discover(new Request(root + discovery.join('/'), { headers }), { params: Promise.resolve({ discovery }) });
  const config = await get('ServiceProviderConfig');
  expect(config.headers.get('content-type')).toContain('application/scim+json');
  expect(config.headers.get('cache-control')).toContain('no-store');
  expect(await config.json()).toMatchObject({ patch: { supported: true }, filter: { supported: true, maxResults: 100 }, bulk: { supported: false } });
  const schema = 'urn:ietf:params:scim:schemas:core:2.0:User';
  expect(await (await get('ResourceTypes')).json()).toMatchObject({ totalResults: 1, Resources: [{ id: 'User', endpoint: '/Users', schema }] });
  const userSchema = await (await get('Schemas', schema)).json();
  expect(userSchema).toMatchObject({ id: schema, attributes: expect.arrayContaining([
    expect.objectContaining({ name: 'userName', required: true }), expect.objectContaining({ name: 'displayName' }), expect.objectContaining({ name: 'active' }),
  ]) });
  expect(await (await get('Schemas')).json()).toMatchObject({ totalResults: 1, Resources: [userSchema] });
});
