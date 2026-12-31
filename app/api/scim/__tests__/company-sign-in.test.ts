// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { expect, it, vi } from 'vitest';

const site = 'https://pilot.example.test';
const issuer = 'https://directory.example.test';
const clientId = 'pippin-pilot';
const profile = { name: 'Kai', email: 'kai@example.test', email_verified: true, sub: 'viewer-32' };
const callback = site + '/api/auth/callback/company';

function cookies(response: Response): string {
  return response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ');
}

// Stub only the provider's HTTP responses. Better Auth runs discovery, state, token
// exchange, signature verification and account lookup with its production settings.
async function identityService(source: 'ID token' | 'UserInfo') {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'pilot', alg: 'RS256', use: 'sig' };
  const paths = new Set<string>();
  let nonce = '';
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== issuer) throw new Error('Unexpected request outside the test directory.');
    paths.add(url.pathname);
    switch (url.pathname) {
      case '/.well-known/openid-configuration':
        return Response.json({
          issuer,
          authorization_endpoint: issuer + '/authorize',
          token_endpoint: issuer + '/token',
          jwks_uri: issuer + '/keys',
          ...(source === 'UserInfo' ? { userinfo_endpoint: issuer + '/userinfo' } : {}),
          id_token_signing_alg_values_supported: ['RS256'],
        });
      case '/token': {
        const data = new URLSearchParams(await request.text());
        expect(request.method).toBe('POST');
        expect(data.get('grant_type')).toBe('authorization_code');
        expect(data.get('code')).toBe('pilot-code');
        expect(data.get('redirect_uri')).toBe(callback);
        expect(data.has('code_verifier')).toBe(true);
        const identity = source === 'ID token' ? profile : { sub: profile.sub };
        const idToken = await new SignJWT({ ...identity, nonce })
          .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
          .setIssuer(issuer).setAudience(clientId).setIssuedAt().setExpirationTime('5m').sign(privateKey);
        return Response.json({ token_type: 'Bearer', access_token: randomBytes(32).toString('hex'), expires_in: 300, id_token: idToken });
      }
      case '/keys':
        return Response.json({ keys: [jwk] });
      case '/userinfo':
        return Response.json(profile);
      default:
        throw new Error('Unexpected test directory endpoint.');
    }
  });
  return { paths, authorize(value: string) { nonce = value; } };
}

it.each([
  { source: 'ID token', rename: false },
  { source: 'UserInfo', rename: false },
  { source: 'ID token', rename: true },
] as const)('signs in a provisioned viewer with $source claims (email changed: $rename)', async ({ source, rename }) => {
  vi.resetModules();
  const dir = mkdtempSync(join(tmpdir(), 'pippin-sign-in-'));
  const token = randomBytes(32).toString('hex');
  vi.stubEnv('PIPPIN_DB', 'file:' + join(dir, 'sample.db'));
  vi.stubEnv('BETTER_AUTH_URL', site);
  vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
  vi.stubEnv('PIPPIN_OIDC_ISSUER', issuer);
  vi.stubEnv('PIPPIN_OIDC_CLIENT_ID', clientId);
  vi.stubEnv('PIPPIN_OIDC_CLIENT_SECRET', randomBytes(32).toString('hex'));
  vi.stubEnv('PIPPIN_DIRECTORY_TOKEN', token);
  const { getDb, getDbClient } = await import('@/db/client');
  try {
    const provider = await identityService(source);
    const { runMigrations } = await import('@/db/migrate');
    const { user } = await import('@/db/schema');
    await runMigrations();
    const db = getDb()!;
    await db.insert(user).values({ id: 'owner', role: 'director', name: 'Owner', email: 'owner@example.test', createdAt: new Date(), updatedAt: new Date() });
    const directory = await import('@/app/api/scim/v2/Users/[[...id]]/route');
    const directoryHeaders = { authorization: 'Bearer ' + token, 'content-type': 'application/scim+json' };
    const created = await directory.POST(new Request(site + '/api/scim/v2/Users', {
      method: 'POST',
      headers: directoryHeaders,
      body: JSON.stringify({ userName: rename ? 'kai.old@example.test' : profile.email, displayName: profile.name, externalId: profile.sub }),
    }), { params: Promise.resolve({}) });
    expect(created.status).toBe(201);
    const { id } = await created.json();
    if (rename) {
      const updated = await directory.PATCH(new Request(site + '/api/scim/v2/Users/' + id, {
        method: 'PATCH', headers: directoryHeaders,
        body: JSON.stringify({ Operations: [{ op: 'Replace', path: 'userName', value: profile.email }] }),
      }), { params: Promise.resolve({ id: [id] }) });
      expect(updated.status).toBe(200);
    }

    const auth = await import('@/app/api/auth/[...all]/route');
    const start = await auth.POST(new Request(site + '/api/auth/sign-in/social', {
      method: 'POST',
      headers: { origin: site, 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.42' },
      body: JSON.stringify({ provider: 'company', callbackURL: '/capacity' }),
    }));
    expect(start.status).toBe(200);
    const authorization = new URL((await start.json()).url);
    expect(authorization.origin + authorization.pathname).toBe(issuer + '/authorize');
    const params = authorization.searchParams;
    expect(params.get('client_id')).toBe(clientId);
    expect(params.get('redirect_uri')).toBe(callback);
    expect(params.get('scope')?.split(' ')).toEqual(expect.arrayContaining(['openid', 'profile', 'email']));
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('state')).toBeTruthy();
    expect(params.get('nonce')).toBeTruthy();
    provider.authorize(params.get('nonce')!);
    const redirect = new URL(callback);
    redirect.searchParams.set('code', 'pilot-code');
    redirect.searchParams.set('state', params.get('state')!);
    const result = await auth.GET(new Request(redirect, { headers: { cookie: cookies(start) } }));
    expect(result.status).toBe(302);
    expect(new URL(result.headers.get('location')!, site).href).toBe(site + '/capacity');
    expect(provider.paths).toContain('/.well-known/openid-configuration');
    expect(provider.paths).toContain('/token');
    expect(provider.paths).toContain('/keys');
    expect(provider.paths.has('/userinfo')).toBe(source === 'UserInfo');
    const session = await auth.GET(new Request(site + '/api/auth/get-session', { headers: { cookie: cookies(result) } }));
    expect(session.status).toBe(200);
    expect((await session.json()).user).toMatchObject({ id, email: profile.email, role: 'viewer' });
    expect(await db.select({ id: user.id }).from(user)).toHaveLength(2);
  } finally {
    getDbClient()?.close();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
