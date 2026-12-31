import { hasLikelyYear } from '@/shared/lib/format-utils';
import * as z from '@/shared/lib/zod';

const day = z.iso.date().refine(hasLikelyYear);
const id = z.string().trim().min(1).max(256);

export const AuditFiltersSchema = z.strictObject({
  record: id.exactOptional(),
  actor: id.exactOptional(),
  event: z.enum(['create', 'update', 'delete', 'sign-in', 'session-end', 'gate-review']).exactOptional(),
  from: day.exactOptional(),
  through: day.exactOptional(),
  before: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int()).exactOptional(),
}).refine(({ from, through }) => !from || !through || from <= through);

export type AuditFilters = z.output<typeof AuditFiltersSchema>;
