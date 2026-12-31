import type { Metadata } from 'next';
import { ConnectorPreview } from '@/composition/connectors/ConnectorPreview';
import { HydrationGate } from '@/composition/providers/HydrationGate';
import { PageHeader } from '@/shared/components/PageHeader';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { isAuthEnabled } from '@/platform/runtime/auth-flag';
import { LaunchReferences } from './launch-references';
import { EnterpriseOverview } from './overview';
import { AuditHistory } from './audit-history';

export const metadata: Metadata = { title: 'Enterprise | Pippin' };

const pilot = [
  ['Owner decisions', 'Choose whether to offer hosting, where company data can live and what price to test. Ask 3–5 portfolio managers about current costs and switching criteria.'],
  ['Test accounts needed', 'Arrange isolated hosting, backups, email, a company identity provider and test access to Jira, Teams and SAP. Verify the workbook in Excel.'],
  ['Independent review', 'Arrange an outside review of company isolation and access controls. Rehearse a restore with the team audit log and check the figures against Pippin 0.10.0.'],
  ['Pilot evidence', 'Agree on file handling with one company. Measure setup hours, correct, missed and unsupported figures, first meeting corrections and return for the next gate.'],
] as const;

export default function EnterprisePage() {
  const team = isAuthEnabled();
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title="Enterprise" label={<StatusBadge tone="info">{team ? 'Team workspace' : 'Browser pilot'}</StatusBadge>} />
      {team && <HydrationGate><AuditHistory /></HydrationGate>}
      <HydrationGate>
        <EnterpriseOverview />
        <LaunchReferences />
        <div className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
          <ConnectorPreview />
        </div>
      </HydrationGate>
      {!team && (<>
        <section aria-labelledby="checks" className="rounded-xl border bg-card p-4 sm:p-5">
          <SectionHeader title="Local checks" id="checks" />
          <ul className="grid gap-4 text-sm md:grid-cols-3">
            <li><strong className="mb-1 block">1,200 edits retained</strong>200 simulated editors added tags across 1,000 fictional projects. The test client retried 400 conflicts.</li>
            <li><strong className="mb-1 block">27 tables restored</strong>After an interrupted save, every committed row and the audit history matched the restored copy.</li>
            <li><strong className="mb-1 block">19 projects compared</strong>Figures for both sample portfolios matched the same calculations in Pippin 0.10.0 at revision 44671a1.</li>
          </ul>
          <p className="mt-4 text-sm text-muted-foreground">These checks used synthetic records and a local server. Live integrations, customer files and independent security review are still outstanding.</p>
        </section>
        <section aria-labelledby="pilot" className="rounded-xl border bg-card p-4 sm:p-5">
          <SectionHeader title="Before a company pilot" id="pilot" />
          <dl className="divide-y text-sm">
            {pilot.map(([label, detail]) => (
              <div key={label} className="grid gap-1 py-3 last:pb-0 md:grid-cols-[13rem_1fr]">
                <dt className="font-semibold">{label}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
        </section>
      </>)}
    </div>
  );
}
