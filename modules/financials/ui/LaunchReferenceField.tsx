'use client';

import { lazy, Suspense, useRef, useState } from 'react';
import { toast } from 'sonner';
import { SectionErrorBoundary } from '@/shared/components/error-boundary';
import type { Patch } from '@/shared/lib/patch';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { LAUNCH_REFERENCE_TEXT, type LaunchReference, type ProjectFinancials } from '@/modules/financials/model';

// Both bring the table of odds with them, which a project without a reference has no use for.
const LaunchReferenceBlock = lazy(() => import('./LaunchReferenceBlock').then((mod) => ({ default: mod.LaunchReferenceBlock })));
const LaunchReferenceDialog = lazy(() => import('./LaunchReferenceDialog').then((mod) => ({ default: mod.LaunchReferenceDialog })));

/**
 * "Names like this one", beside the chances of success: a button that asks the questions, then what became of real
 * product names with those answers. It fills none of the chances and changes no result.
 */
export function LaunchReferenceField({ reference, onUpdate, onUpdateStored }: {
  reference: LaunchReference | undefined;
  onUpdate: (patch: Patch<ProjectFinancials>) => void;
  /** `onUpdate`, resolving to whether the project holds the edit once it is saved. */
  onUpdateStored: (patch: Patch<ProjectFinancials>) => Promise<boolean>;
}) {
  const [asking, setAsking] = useState(false);
  /** The button that opens the questions: a first save and a removal each put another in its place. */
  const opener = useRef<HTMLButtonElement>(null);
  /** Someone here did either, so the new button takes the focus the old one had, however late its code comes. */
  const [replaced, setReplaced] = useState(false);

  const remove = (gone: LaunchReference) => {
    setReplaced(true);
    onUpdate({ launchReference: undefined });
    toast(`${LAUNCH_REFERENCE_TEXT.title} removed`, { action: { label: 'Undo', onClick: () => onUpdate({ launchReference: gone }) } });
  };

  return (
    <>
      {reference ? (
        <SectionErrorBoundary fallbackLabel={LAUNCH_REFERENCE_TEXT.title}>
          <Suspense fallback={<Skeleton className="h-56" />}>
            <LaunchReferenceBlock reference={reference} opener={opener} autoFocus={replaced} onChange={() => setAsking(true)} onRemove={() => remove(reference)} />
          </Suspense>
        </SectionErrorBoundary>
      ) : (
        <Button ref={opener} autoFocus={replaced} type="button" variant="outline" size="sm" className="self-start print:hidden" onClick={() => setAsking(true)}>
          {LAUNCH_REFERENCE_TEXT.title}
        </Button>
      )}
      {asking && (
        <Suspense fallback={null}>
          <LaunchReferenceDialog
            reference={reference}
            onSave={(launchReference) => {
              setReplaced(true);
              return onUpdateStored({ launchReference });
            }}
            onClose={() => setAsking(false)}
            returnFocus={() => opener.current?.focus()}
          />
        </Suspense>
      )}
    </>
  );
}
