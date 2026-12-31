import type { ReactNode } from 'react';
import { StoreProvider } from '@/composition/providers/StoreProvider';
import { AppShell } from '@/composition/shell/AppShell';
import { LAUNCH_ODDS_TITLE, METHODOLOGY_FRAMEWORKS } from '@/modules/methodology/model';
import { Toaster } from '@/shared/ui/sonner';

const FRAMEWORK_NAMES = {
  ...Object.fromEntries(METHODOLOGY_FRAMEWORKS.map(({ id, shortName }) => [id, shortName])),
  // No framework, but a page beside them, which the breadcrumb names the same way.
  'launch-odds': LAUNCH_ODDS_TITLE,
};

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell frameworkNames={FRAMEWORK_NAMES}>
      <StoreProvider>{children}</StoreProvider>
      <Toaster />
    </AppShell>
  );
}
