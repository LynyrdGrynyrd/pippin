import * as z from '@/shared/lib/zod';

const amount = z.number().min(0).nullable();
const BudgetSchema = z.object({
  stage: z.string(), plan: amount, estimate: amount, spent: amount, remaining: amount,
});
const ItemSchema = z.object({
  id: z.string(), name: z.string(), stage: z.string(), status: z.string(),
  gate: z.number().int().min(1).max(5),
  ecv: z.number().nullable(), remaining: amount, unit: z.string(),
  inputs: z.record(z.string(), z.number()),
  warnings: z.array(z.string()), budgets: z.array(BudgetSchema),
});
export const PortfolioSnapshotSchema = z.object({
  id: z.string().min(1), label: z.string().trim().min(1).max(100), capturedAt: z.iso.datetime(),
  items: z.array(ItemSchema).refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length, 'Duplicate project in snapshot'),
});
export type PortfolioSnapshot = z.output<typeof PortfolioSnapshotSchema>;
export type SnapshotItem = z.output<typeof ItemSchema>;
export type SnapshotBudget = z.output<typeof BudgetSchema>;

export const SnapshotSummarySchema = PortfolioSnapshotSchema.omit({ items: true }).extend({
  count: z.number().int().nonnegative(),
  value: z.number().nullable(),
  valued: z.number().int().nonnegative(),
  provisional: z.number().int().nonnegative(),
});
export type SnapshotSummary = z.output<typeof SnapshotSummarySchema>;

export const SnapshotChangeSchema = z.union([
  z.strictObject({ add: PortfolioSnapshotSchema }),
  z.strictObject({ remove: z.string().min(1) }),
]);
export type SnapshotChange = z.output<typeof SnapshotChangeSchema>;
