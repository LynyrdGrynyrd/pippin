import { and, desc, eq, lt } from 'drizzle-orm';
import type { Db } from './client';
import { auditEvents, user } from './schema';

const PAGE_SIZE = 50;

/** Keep the original actor id even if the user was removed or renamed. */
export async function auditHistory(db: Db, before?: number, record?: string) {
  const rows = await db.select({
    id: auditEvents.id,
    at: auditEvents.at,
    actor: auditEvents.actor,
    name: user.name,
    action: auditEvents.action,
    entity: auditEvents.entity,
    recordId: auditEvents.recordId,
    fields: auditEvents.fields,
  }).from(auditEvents)
    .leftJoin(user, eq(user.id, auditEvents.actor))
    .where(and(before === undefined ? undefined : lt(auditEvents.id, before), record ? eq(auditEvents.recordId, record) : undefined))
    .orderBy(desc(auditEvents.id))
    .limit(PAGE_SIZE + 1);
  const entries = rows.slice(0, PAGE_SIZE);
  const next = rows.length > PAGE_SIZE ? entries.at(-1)!.id : null;
  return { entries, next };
}

export type AuditPage = Awaited<ReturnType<typeof auditHistory>>;
