import { answer } from '@/app/api/dal/_answer';
import { requirePermission } from '@/app/api/dal/_helpers';
import { auditHistory } from '@/db/audit-history';
import { getDb } from '@/db/client';

export const GET = answer(async (req: Request) => {
  const { error } = await requirePermission(req, 'manage:users');
  if (error) return error;
  const db = getDb();
  if (!db) return Response.json({ error: 'DB not configured' }, { status: 503 });
  const params = new URL(req.url).searchParams;
  const value = params.get('before');
  const record = params.get('record')?.trim();
  if (record !== undefined && (!record || record.length > 256)) return Response.json({ error: 'Invalid record ID' }, { status: 400 });
  const before = value === null ? undefined : Number(value);
  if (before !== undefined && (!Number.isSafeInteger(before) || before < 1)) {
    return Response.json({ error: 'Invalid cursor' }, { status: 400 });
  }
  return Response.json(await auditHistory(db, before, record), { headers: { 'Cache-Control': 'private, no-store' } });
});
