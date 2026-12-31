import { timingSafeEqual } from 'node:crypto';
import { auditScope } from '@/db/audit';
import { getDb, type Db } from '@/db/client';
import { companyIdentity } from '@/platform/auth/company';

export const core = 'urn:ietf:params:scim:schemas:core:2.0:';
export const userSchema = core + 'User';
export const pageLimit = 100;
const message = 'urn:ietf:params:scim:api:messages:2.0:';
const headers = { 'Content-Type': 'application/scim+json', 'Cache-Control': 'private, no-store' };
export const reply = (body: unknown, status = 200) => Response.json(body, { headers, status });
export const error = (status: number, detail: string, scimType?: string) =>
  reply({ schemas: [message + 'Error'], status: String(status), detail, ...(scimType ? { scimType } : {}) }, status);
export const missing = () => error(404, 'Directory resource not found.');

export function list(params: URLSearchParams, records: readonly unknown[]) {
  const startIndex = Number(params.get('startIndex') ?? 1);
  const count = Number(params.get('count') ?? pageLimit);
  if (!Number.isSafeInteger(startIndex) || startIndex < 1 || !Number.isSafeInteger(count) || count < 0) return error(400, 'Invalid page.');
  const Resources = records.slice(startIndex - 1, startIndex - 1 + Math.min(count, pageLimit));
  return reply({ schemas: [message + 'ListResponse'], totalResults: records.length, startIndex, itemsPerPage: Resources.length, Resources });
}

/** Operations and discovery share the same company configuration and directory credentials. */
export async function withDirectory(req: Request, run: (db: Db, issuer: string) => Response | Promise<Response>) {
  const token = process.env.PIPPIN_DIRECTORY_TOKEN;
  if (!token) return missing();
  const expected = Buffer.from('Bearer ' + token);
  const supplied = Buffer.from(req.headers.get('authorization') ?? '');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return error(401, 'Directory authentication required.');
  try {
    const company = companyIdentity();
    const db = getDb();
    if (!company || !db) return missing();
    return await auditScope.run({ actor: 'directory' }, () => run(db, company.issuer));
  } catch {
    // Database errors may contain personal data. Never echo the request or bound values.
    return error(500, 'Directory operation failed.');
  }
}
