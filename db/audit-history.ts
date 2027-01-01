import { and, desc, eq, gte, lt, ne } from 'drizzle-orm';
import type { AuditFilters } from './audit-filters';
import type { Db } from './client';
import { auditEvents, user } from './schema';

const PAGE_SIZE = 50;

function matchingEvent(event: AuditFilters['event']) {
  if (!event) return;
  const { action, entity } = auditEvents;
  if (event === 'gate-review') return eq(entity, 'gateReviews');
  if (event === 'sign-in' || event === 'session-end') {
    return and(eq(entity, 'session'), eq(action, event === 'sign-in' ? 'create' : 'delete'));
  }
  return and(ne(entity, 'session'), eq(action, event));
}

/** Keep the original actor id even if the user was removed or renamed. */
export async function auditHistory(db: Db, { before, record, actor, event, from, through }: AuditFilters = {}) {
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
    .where(and(
      before === undefined ? undefined : lt(auditEvents.id, before),
      record ? eq(auditEvents.recordId, record) : undefined,
      actor ? eq(auditEvents.actor, actor) : undefined,
      matchingEvent(event),
      from ? gte(auditEvents.at, Date.parse(from + 'T00:00:00Z')) : undefined,
      through ? lt(auditEvents.at, Date.parse(through + 'T00:00:00Z') + 86_400_000) : undefined,
    ))
    .orderBy(desc(auditEvents.id))
    .limit(PAGE_SIZE + 1);
  const entries = rows.slice(0, PAGE_SIZE);
  const next = rows.length > PAGE_SIZE ? entries.at(-1)!.id : null;
  return { entries, next };
}

export type AuditPage = Awaited<ReturnType<typeof auditHistory>>;
