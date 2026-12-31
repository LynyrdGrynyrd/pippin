import { randomUUID } from 'node:crypto';
import { and, eq, ne, sql, type SQL } from 'drizzle-orm';
import { AUTH_BODY_LIMIT, readBody } from '@/composition/data/api/read-body';
import type { Db } from '@/db/client';
import { account, session, user } from '@/db/schema';
import { subjectKey } from '@/platform/auth/company';
import { removeMember, revokePasswordLink } from '@/platform/auth/members';
import * as z from '@/shared/lib/zod';
import { error, list, missing, reply, userSchema, withDirectory } from '../../_directory';

const profile = z.object({
  userName: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  externalId: z.string().min(1).max(255),
  displayName: z.string().trim().min(1).max(250).exactOptional(),
  active: z.literal(true).exactOptional(),
});
const changes = z.strictObject({
  userName: profile.shape.userName.exactOptional(),
  displayName: profile.shape.displayName,
  active: z.boolean().exactOptional(),
}).refine((value) => Object.keys(value).length > 0);

// SCIM Replace accepts either one path or an object of attributes. Parse every
// operation before changing anything, then apply the final values together.
const replace = z.object({
  op: z.string().regex(/^replace$/i),
  path: z.string().exactOptional(),
  value: z.unknown(),
}).transform(({ path, value }) => {
  switch (path?.toLowerCase()) {
    case undefined: return value;
    case 'username': return { userName: value };
    case 'displayname': return { displayName: value };
    case 'active': return { active: value };
    default: return null;
  }
}).pipe(changes);
const patch = z.object({
  Operations: z.array(replace).min(1).max(32),
});

const duplicate = () => error(409, 'That email or subject is already in use.', 'uniqueness');

async function emailInUse(db: Pick<Db, 'select'>, email: string, exceptId?: string) {
  const [existing] = await db.select({ id: user.id }).from(user)
    .where(and(eq(sql`lower(${user.email})`, email), exceptId ? ne(user.id, exceptId) : undefined)).limit(1);
  return !!existing;
}

async function provision(db: Db, issuer: string, body: unknown) {
  const parsed = profile.safeParse(body);
  if (!parsed.success) return error(400, 'Supply a userName email address and the OIDC subject as externalId.');
  const { userName, externalId, displayName = userName } = parsed.data;
  const accountId = subjectKey(issuer, externalId);
  return db.transaction(async (tx) => {
    const [director] = await tx.select({ id: user.id }).from(user).where(eq(user.role, 'director')).limit(1);
    if (!director) return error(409, 'Set up the first director before provisioning.');
    const [subject] = await tx.select({ id: account.id }).from(account)
      .where(and(eq(account.providerId, 'company'), eq(account.accountId, accountId))).limit(1);
    if (subject || await emailInUse(tx, userName)) return duplicate();
    const id = randomUUID();
    const now = new Date();
    await tx.insert(user).values({ id, email: userName, name: displayName, role: 'viewer', createdAt: now, updatedAt: now });
    await tx.insert(account).values({ id: randomUUID(), userId: id, accountId, providerId: 'company', createdAt: now, updatedAt: now });
    return reply({ schemas: [userSchema], id, userName, displayName, externalId, active: true }, 201);
  });
}

async function directoryMembers(db: Pick<Db, 'select'>, issuer: string, condition?: SQL) {
  const rows = await db.select({ id: user.id, displayName: user.name, userName: user.email, key: account.accountId })
    .from(account).innerJoin(user, eq(user.id, account.userId))
    .where(and(eq(account.providerId, 'company'), condition))
    .orderBy(user.id);
  return rows.flatMap(({ key, ...member }) => {
    const pair: unknown = JSON.parse(key);
    return Array.isArray(pair) && pair[0] === issuer && typeof pair[1] === 'string'
      ? [{ schemas: [userSchema], ...member, externalId: pair[1], active: true }] : [];
  });
}

async function updateProfile(db: Db, issuer: string, id: string, edits: z.infer<typeof changes>) {
  return db.transaction(async (tx) => {
    const [member] = await directoryMembers(tx, issuer, eq(user.id, id));
    if (!member) return missing();
    const userName = edits.userName ?? member.userName;
    const displayName = edits.displayName ?? member.displayName;
    const emailChanged = userName !== member.userName;
    if (emailChanged) {
      if (await emailInUse(tx, userName, id)) return duplicate();
      await tx.delete(session).where(eq(session.userId, id));
      await revokePasswordLink(tx, id);
    }
    if (emailChanged || displayName !== member.displayName) {
      await tx.update(user).set({
        email: userName, name: displayName, updatedAt: new Date(),
        ...(emailChanged ? { emailVerified: false } : {}),
      }).where(eq(user.id, id));
    }
    return reply({ ...member, userName, displayName });
  });
}

async function listMembers(db: Db, issuer: string, params: URLSearchParams) {
  const filter = params.get('filter');
  const match = filter?.match(/^(userName|externalId)\s+eq\s+"([^"]+)"$/i);
  if (filter && !match) return error(400, 'Only userName eq and externalId eq filters are supported.', 'invalidFilter');
  const condition = match?.[1]?.toLowerCase() === 'externalid'
    ? eq(account.accountId, subjectKey(issuer, match[2]!))
    : match ? eq(user.email, match[2]!.toLowerCase()) : undefined;
  return list(params, await directoryMembers(db, issuer, condition));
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
  const reading = req.method === 'GET' || req.method === 'HEAD';
  if (!id) return reading ? listMembers(db, issuer, new URL(req.url).searchParams) : missing();
  let remove = req.method === 'DELETE';
  if (req.method === 'PATCH') {
    const parsed = patch.safeParse(body);
    if (!parsed.success) return error(400, 'Expected Replace operations on userName, displayName or active.', 'invalidValue');
    const { Operations } = parsed.data;
    const edits: z.infer<typeof changes> = {};
    for (const operation of Operations) {
      if (operation.active === false && (Operations.length > 1 || Object.keys(operation).length > 1)) {
        return error(400, 'Send deactivation as a separate operation.', 'invalidValue');
      }
      Object.assign(edits, operation);
    }
    if (edits.userName || edits.displayName) return updateProfile(db, issuer, id, edits);
    remove = edits.active === false;
  }
  const [member] = await directoryMembers(db, issuer, eq(user.id, id));
  if (!member) return missing();
  if (reading) return reply(member);
  if (!remove) return new Response(null, { status: 204 });
  const result = await removeMember(db, null, id);
  if (result === 'not-found') return missing();
  if (result !== 'done') return error(409, 'A director must remain.');
  return new Response(null, { status: 204 });
}

type Context = { params: Promise<{ id?: string[] }> };

async function handle(req: Request, { params }: Context) {
  const { id = [] } = await params;
  return withDirectory(req, (db, issuer) => id.length > 1 ? missing() : directory(req, db, issuer, id[0]));
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
