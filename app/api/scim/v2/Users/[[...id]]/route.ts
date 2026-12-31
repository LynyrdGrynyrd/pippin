import { randomUUID, timingSafeEqual } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { AUTH_BODY_LIMIT, readBody } from '@/composition/data/api/read-body';
import { auditScope } from '@/db/audit';
import { getDb, type Db } from '@/db/client';
import { account, user } from '@/db/schema';
import { companyIdentity, subjectKey } from '@/platform/auth/company';
import { removeMember } from '@/platform/auth/members';
import * as z from '@/shared/lib/zod';

const profile = z.object({
  userName: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  externalId: z.string().min(1).max(255),
  displayName: z.string().trim().min(1).max(250).exactOptional(),
  active: z.literal(true).exactOptional(),
});
const activation = z.object({
  Operations: z.tuple([z.object({
    op: z.string().regex(/^replace$/i),
    path: z.string().regex(/^active$/i),
    value: z.boolean(),
  })]),
});
const userSchema = 'urn:ietf:params:scim:schemas:core:2.0:User';
const message = 'urn:ietf:params:scim:api:messages:2.0:';
const headers = { 'Content-Type': 'application/scim+json', 'Cache-Control': 'private, no-store' };
const reply = (body: unknown, status = 200) => Response.json(body, { headers, status });
const error = (status: number, detail: string) => reply({ schemas: [message + 'Error'], status: String(status), detail }, status);
const missing = () => error(404, 'Directory user not found.');

async function provision(db: Db, issuer: string, body: unknown) {
  const parsed = profile.safeParse(body);
  if (!parsed.success) return error(400, 'Supply a userName email address and the OIDC subject as externalId.');
  const { userName, externalId, displayName = userName } = parsed.data;
  const accountId = subjectKey(issuer, externalId);
  return db.transaction(async (tx) => {
    const [director] = await tx.select({ id: user.id }).from(user).where(eq(user.role, 'director')).limit(1);
    if (!director) return error(409, 'Set up the first director before provisioning.');
    const [existing] = await tx.select({ id: user.id }).from(user).where(eq(sql`lower(${user.email})`, userName)).limit(1);
    const [subject] = await tx.select({ id: account.id }).from(account)
      .where(and(eq(account.providerId, 'company'), eq(account.accountId, accountId))).limit(1);
    if (existing || subject) return error(409, 'That email or subject is already in use.');
    const id = randomUUID();
    const now = new Date();
    await tx.insert(user).values({ id, email: userName, name: displayName, role: 'viewer', createdAt: now, updatedAt: now });
    await tx.insert(account).values({ id: randomUUID(), userId: id, accountId, providerId: 'company', createdAt: now, updatedAt: now });
    return reply({ schemas: [userSchema], id, userName, displayName, externalId, active: true }, 201);
  });
}

async function directory(req: Request, db: Db, issuer: string, id?: string) {
  let body: unknown;
  if (req.method === 'POST' || req.method === 'PATCH') {
    const result = await readBody(req, AUTH_BODY_LIMIT);
    if ('error' in result) return error(413, 'Request too large.');
    try { body = JSON.parse(result.bytes.toString('utf8')); }
    catch { return error(400, 'Expected JSON.'); }
  }
  if (req.method === 'POST') return id ? missing() : provision(db, issuer, body);
  if (!id && req.method !== 'GET') return missing();
  const params = new URL(req.url).searchParams;
  const filter = params.get('filter');
  const email = filter?.match(/^userName\s+eq\s+"([^"]+)"$/i)?.[1]?.toLowerCase();
  if (filter && !email) return error(400, 'Only userName eq filters are supported.');
  const rows = await db.select({ id: user.id, displayName: user.name, userName: user.email, key: account.accountId })
    .from(account).innerJoin(user, eq(user.id, account.userId))
    .where(and(eq(account.providerId, 'company'), id ? eq(user.id, id) : undefined, email ? eq(user.email, email) : undefined))
    .orderBy(user.id);
  const members = rows.flatMap(({ key, ...member }) => {
    const pair: unknown = JSON.parse(key);
    return Array.isArray(pair) && pair[0] === issuer && typeof pair[1] === 'string'
      ? [{ schemas: [userSchema], ...member, externalId: pair[1], active: true }] : [];
  });
  if (!id) {
    const startIndex = Number(params.get('startIndex') ?? 1);
    const count = Number(params.get('count') ?? 100);
    if (!Number.isSafeInteger(startIndex) || startIndex < 1 || !Number.isSafeInteger(count) || count < 0) return error(400, 'Invalid page.');
    const Resources = members.slice(startIndex - 1, startIndex - 1 + Math.min(count, 100));
    return reply({ schemas: [message + 'ListResponse'], totalResults: members.length, startIndex, itemsPerPage: Resources.length, Resources });
  }
  if (!members[0]) return missing();
  if (req.method === 'GET') return reply(members[0]);
  if (req.method === 'PATCH') {
    const parsed = activation.safeParse(body);
    if (!parsed.success) return error(400, 'Expected one replace operation on active.');
    if (parsed.data.Operations[0].value) return new Response(null, { status: 204 });
  }
  const result = await removeMember(db, null, id);
  if (result === 'not-found') return missing();
  if (result !== 'done') return error(409, 'A director must remain.');
  return new Response(null, { status: 204 });
}

type Context = { params: Promise<{ id?: string[] }> };

async function handle(req: Request, { params }: Context) {
  const token = process.env.PIPPIN_DIRECTORY_TOKEN;
  if (!token) return missing();
  const expected = Buffer.from('Bearer ' + token);
  const supplied = Buffer.from(req.headers.get('authorization') ?? '');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return error(401, 'Directory authentication required.');
  const company = companyIdentity();
  const db = getDb();
  const { id = [] } = await params;
  if (!company || !db || id.length > 1) return missing();
  try {
    return await auditScope.run({ actor: 'directory' }, () => directory(req, db, company.issuer, id[0]));
  } catch {
    // Database errors may contain personal data. Never echo the request or bound values.
    return error(500, 'Directory operation failed.');
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
