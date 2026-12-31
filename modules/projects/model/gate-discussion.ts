import { hasLikelyYear } from '@/shared/lib/format-utils';
import * as z from '@/shared/lib/zod';

const id = z.string().trim().min(1).max(200);
const text = z.string().trim().min(1).max(2000);
const Person = z.object({ id, name: z.string().trim().min(1).max(320) });
export type DiscussionPerson = z.output<typeof Person>;

/** A proposal is immutable. Its answer names that particular revision, even after a resubmission. */
export const DiscussionEntrySchema = z.object({
  id,
  at: z.iso.datetime(),
  author: Person,
  gate: z.number().int().min(1).max(5),
  /** Latest recorded decision when written. A Hold or Recycle can reopen the same gate. */
  after: z.string().nullable(),
  /** Team imports retain the words, but the server cannot attest to the signer. */
  imported: z.literal(true).exactOptional(),
  action: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('request'), text, to: Person, due: z.iso.date().refine(hasLikelyYear).exactOptional() }),
    z.object({ kind: z.literal('comment'), text, to: Person.exactOptional(), replyTo: id.exactOptional() }),
    z.object({ kind: z.enum(['approve', 'changes', 'withdraw']), text, requestId: id }),
    z.object({ kind: z.literal('seen'), entryId: id }),
  ]),
});
export type DiscussionEntry = z.output<typeof DiscussionEntrySchema>;
export const GateDiscussionSchema = z.array(DiscussionEntrySchema)
  .refine((entries) => new Set(entries.map((entry) => entry.id)).size === entries.length, 'Duplicate discussion entry');
