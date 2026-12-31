import { answer } from '@/app/api/dal/_answer';
import { requirePermission } from '@/app/api/dal/_helpers';
import { AuditFiltersSchema } from '@/db/audit-filters';
import { auditHistory } from '@/db/audit-history';
import { getDb } from '@/db/client';

export const GET = answer(async (req: Request) => {
  const { error } = await requirePermission(req, 'manage:users');
  if (error) return error;
  const db = getDb();
  if (!db) return Response.json({ error: 'DB not configured' }, { status: 503 });
  const params = new URL(req.url).searchParams;
  const filter = AuditFiltersSchema.safeParse(Object.fromEntries(params));
  if (!filter.success || new Set(params.keys()).size !== params.size) {
    return Response.json({ error: 'Invalid audit filters' }, { status: 400 });
  }
  return Response.json(await auditHistory(db, filter.data), { headers: { 'Cache-Control': 'private, no-store' } });
});
