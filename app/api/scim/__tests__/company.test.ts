// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { expect, it, vi } from 'vitest';
import { getDb, getDbClient } from '@/db/client';
import { runMigrations } from '@/db/migrate';
import { user, account } from '@/db/schema';
import { companyIdentity, subjectKey } from '@/platform/auth/company';
import { GET, POST, PATCH } from '@/app/api/scim/v2/Users/[[...id]]/route';

it('provisions a viewer by issuer and subject, then removes that identity on deactivation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pippin-directory-'));
  const token = randomBytes(32).toString('hex');
  vi.stubEnv('PIPPIN_DB', 'file:' + join(dir, 'sample.db'));
  vi.stubEnv('PIPPIN_OIDC_ISSUER', 'https://directory.example.test');
  vi.stubEnv('PIPPIN_OIDC_CLIENT_ID', 'pilot');
  vi.stubEnv('PIPPIN_OIDC_CLIENT_SECRET', randomBytes(32).toString('hex'));
  vi.stubEnv('PIPPIN_DIRECTORY_TOKEN', token);
  try {
    await runMigrations();
    const db = getDb()!;
    await db.insert(user).values({ id: 'owner', role: 'director', name: 'Owner', email: 'owner@example.test', createdAt: new Date(), updatedAt: new Date() });
    const url = 'https://pilot.example.test/api/scim/v2/Users';
    const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/scim+json' };
    const params = Promise.resolve({});
    const record = { userName: 'kai@example.test', displayName: 'Kai', externalId: 'test-subject' };
    const create = () => POST(new Request(url, { headers, method: 'POST', body: JSON.stringify(record) }), { params });
    expect((await GET(new Request(url), { params })).status).toBe(401);
    const created = await create();
    expect(created.status).toBe(201);
    const { id } = await created.json();
    expect(await db.select().from(user).where(eq(user.id, id))).toMatchObject([{ role: 'viewer' }]);
    expect(await db.select().from(account)).toMatchObject([{ providerId: 'company', accountId: subjectKey(companyIdentity()!.issuer, record.externalId) }]);
    expect((await create()).status).toBe(409);
    const list = await GET(new Request(url + '?filter=userName%20eq%20%22kai@example.test%22', { headers }), { params });
    expect(await list.json()).toMatchObject({ totalResults: 1, Resources: [{ ...record, id }] });
    const body = JSON.stringify({ Operations: [{ op: 'Replace', path: 'active', value: false }] });
    const removed = await PATCH(new Request(url + '/' + id, { method: 'PATCH', headers, body }), { params: Promise.resolve({ id: [id] }) });
    expect(removed.status).toBe(204);
    expect(await db.select().from(account)).toHaveLength(0);
    expect(await db.select().from(user)).toMatchObject([{ id: 'owner' }]);
  } finally {
    getDbClient()?.close();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('requires a complete HTTPS identity configuration', () => {
  vi.stubEnv('PIPPIN_OIDC_ISSUER', 'http://example.test');
  try {
    expect(companyIdentity).toThrow(/OIDC/);
  } finally {
    vi.unstubAllEnvs();
  }
});
