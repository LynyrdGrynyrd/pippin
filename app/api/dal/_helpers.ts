import { getAuthenticatedUser } from '@/platform/auth/auth-session';
import type { Permission } from '@/platform/auth/permissions';
import { hasPermission } from '@/platform/auth/permissions';
import { auditScope } from '@/db/audit';

export async function requirePermission(req: Request, permission: Permission) {
  const user = await getAuthenticatedUser(req.headers);
  if (!user) return { user: null, error: Response.json({ error: 'Unauthorized' }, { status: 401 }) };
  if (!hasPermission(user.role, permission)) {
    return { user: null, error: Response.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  const scope = auditScope.getStore();
  if (scope) scope.actor = user.userId;
  return { user, error: null };
}
