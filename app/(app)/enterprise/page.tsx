import type { Metadata } from 'next';
import Link from 'next/link';
import { Files, Presentation } from 'lucide-react';
import { ConnectorPreview } from '@/composition/connectors/ConnectorPreview';
import { HydrationGate } from '@/composition/providers/HydrationGate';
import { PageHeader } from '@/shared/components/PageHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { Button } from '@/shared/ui/button';
import { isAuthEnabled } from '@/platform/runtime/auth-flag';
import { LaunchReferences } from './launch-references';
import { EnterpriseOverview } from './overview';
import { AuditHistory } from './audit-history';
import { WorkspaceSetup } from './workspace-setup';

export const metadata: Metadata = { title: 'Enterprise | Pippin' };

export default function EnterprisePage() {
  const team = isAuthEnabled();
  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
      <PageHeader
        title="Enterprise"
        label={<StatusBadge tone="info">{team ? 'Team workspace' : 'Browser only'}</StatusBadge>}
        actions={<>
          <Button asChild variant="outline" className="px-2 sm:px-3"><Link href="/migration"><Files aria-hidden /> Review sources</Link></Button>
          <Button asChild className="px-2 sm:px-3"><Link href="/portfolio/review"><Presentation aria-hidden /> Open review</Link></Button>
        </>}
      />
      <HydrationGate>
        <WorkspaceSetup team={team} />
        {team && <AuditHistory />}
        <EnterpriseOverview />
        <LaunchReferences />
        <div className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
          <ConnectorPreview />
        </div>
      </HydrationGate>
    </div>
  );
}
