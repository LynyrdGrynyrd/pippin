import type { ProjectAnswerSchema, ProjectSummarySchema } from '@/composition/mcp/portfolio-answers';
import { AddIdeaSchema } from '@/composition/public-api/agent-inputs';
import * as z from '@/shared/lib/zod';

type Project = z.output<typeof ProjectSummarySchema>;

/** The issue key stays in the title even if the summary changes, so Pippin's duplicate check still works. */
export function jiraIdea(site: string, key: string, raw: unknown) {
  const issue = z.object({
    key: z.literal(key),
    fields: z.object({ summary: z.string().trim().min(1) }),
  }).parse(raw);
  return AddIdeaSchema.parse({
    title: `Jira ${key}`,
    description: `${issue.fields.summary}\n\n${site}/browse/${key}`,
    tags: ['Jira'],
  });
}

/** RichTextBlock uses literal text runs, so a project name never becomes card markup. */
export function teamsMessage(site: string, project: Project) {
  const facts = [
    { title: 'Stage', value: project.stageLabel },
    { title: 'Last gate passed', value: String(project.gateNumber) },
  ];
  if (project.nextGateDate) facts.push({ title: 'Next gate', value: project.nextGateDate });
  const card = {
    type: 'AdaptiveCard',
    version: '1.2',
    body: [
      { type: 'RichTextBlock', inlines: [{ type: 'TextRun', text: project.name, weight: 'Bolder' }] },
      { type: 'FactSet', facts },
    ],
    actions: [{ type: 'Action.OpenUrl', title: 'Open in Pippin', url: `${site}/pipeline/${encodeURIComponent(project.id)}` }],
  };
  return { type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', content: card }] } as const;
}

const decimal = z.string().regex(/^\d+(?:\.\d+)?$/);
const PurchaseItem = z.object({
  PurchaseOrder: z.string().regex(/^\d{10}$/),
  PurchaseOrderItem: z.string().regex(/^\d{5}$/),
  NetPriceAmount: decimal,
  NetPriceQuantity: decimal.refine((value) => Number(value) > 0),
  OrderPriceUnit: z.string().trim().min(1),
  DocumentCurrency: z.string().trim().min(1),
  PurchasingDocumentDeletionCode: z.string().trim().length(0).optional(),
});

export function sapItemUrl(site: string, order: string, item: string) {
  if (!/^\d{10}$/.test(order) || !/^\d{5}$/.test(item)) throw new Error('Expected a ten-digit order and five-digit item.');
  return `${site}/sap/opu/odata/sap/API_PURCHASEORDER_PROCESS_SRV/A_PurchaseOrderItem(PurchaseOrder='${order}',PurchaseOrderItem='${item}')?$format=json`;
}

/** A price per quantity cannot establish a stage total, the amount paid or a currency conversion. */
export function purchaseComparison(
  projectSource: string, project: z.output<typeof ProjectAnswerSchema>['project'], stage: string,
  purchaseSource: string, raw: unknown,
) {
  const { d: order } = z.object({ d: PurchaseItem }).parse(raw);
  if (purchaseSource !== sapItemUrl(new URL(purchaseSource).origin, order.PurchaseOrder, order.PurchaseOrderItem)) {
    throw new Error('SAP returned a different purchase order item.');
  }
  const cost = project.costs.find((entry) => entry.name.toLowerCase() === stage.toLowerCase());
  if (!cost) throw new Error('Select a stage from the project costs.');
  return {
    projectSource, projectId: project.id, version: project.version,
    stage: cost.name, estimateUsd: cost.estimate, spentUsd: cost.spent ?? null,
    purchaseSource, order,
  };
}
