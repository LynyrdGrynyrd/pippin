import { StatusBadge } from '@/shared/components/StatusBadge';
import { TermText } from '@/shared/components/Term';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { NO_VALUE, formatCurrency, formatDate } from '@/shared/lib/format-utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { DownloadWorkbook, PortfolioWorkbook } from './DownloadWorkbook';
import { connectorExamples } from './examples';

export function ConnectorPreview() {
  const { projects, idea, message, comparison } = connectorExamples();
  const { order, estimateUsd, spentUsd, stage } = comparison;
  const project = projects.find(({ id }) => id === comparison.projectId)!;
  const card = message.attachments[0].content;
  return (
    <section aria-labelledby="connectors">
      <SectionHeader title="Connectors" id="connectors" />
      <Tabs defaultValue="Excel" className="flex flex-col gap-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList aria-label="Connector examples" className="grid w-full grid-cols-4 sm:w-auto">
            {['Excel', 'Jira', 'Teams', 'SAP'].map(name => (
              <TabsTrigger key={name} value={name} className="px-2 sm:px-4">{name}</TabsTrigger>
            ))}
          </TabsList>
          <p className="text-muted-foreground">No data sent to external services</p>
        </div>
        <TabsContent value="Excel" className="mt-0 grid gap-3">
          <PortfolioWorkbook />
          <details className="border-t">
            <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-primary hover:underline">Fictional workbook</summary>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">Specialty Materials · {projects.length} projects</p>
                <p><TermText>Gate dates, ECV, PI, scores and source versions</TermText></p>
              </div>
              <DownloadWorkbook projects={projects} />
            </div>
          </details>
        </TabsContent>
        <TabsContent value="Jira" className="mt-0">
          <StatusBadge tone="info" className="mb-2 w-fit">Fictional example</StatusBadge>
          <p className="font-semibold">{idea.title} → Pippin idea</p>
          <p className="whitespace-pre-line [overflow-wrap:anywhere]">{idea.description}</p>
        </TabsContent>
        <TabsContent value="Teams" className="mt-0">
          <StatusBadge tone="info" className="mb-2 w-fit">Fictional example</StatusBadge>
          <p className="font-semibold">{project.name}</p>
          <p>{project.stageLabel} · Last gate passed {project.gateNumber}</p>
          {project.nextGateDate && <p>Next gate {formatDate(project.nextGateDate)}</p>}
          <p className="mt-2 text-muted-foreground [overflow-wrap:anywhere]">{card.actions[0]!.url}</p>
        </TabsContent>
        <TabsContent value="SAP" className="mt-0 grid gap-3 sm:grid-cols-2">
          <StatusBadge tone="info" className="mb-2 w-fit sm:col-span-2">Fictional example</StatusBadge>
          <div>
            <p className="font-semibold">Purchase order {order.PurchaseOrder} · Item {order.PurchaseOrderItem}</p>
            <p>{order.NetPriceAmount} {order.DocumentCurrency} per {order.NetPriceQuantity} {order.OrderPriceUnit}</p>
          </div>
          <div>
            <p className="font-semibold">{project.name} · {stage}</p>
            <p>Estimate {estimateUsd === null ? NO_VALUE : formatCurrency(estimateUsd)} · Spent {spentUsd === null ? NO_VALUE : formatCurrency(spentUsd)}</p>
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}
