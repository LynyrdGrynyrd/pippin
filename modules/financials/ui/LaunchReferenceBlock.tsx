'use client';

import type { RefObject } from 'react';
import Link from 'next/link';
import { Button } from '@/shared/ui/button';
import { LAUNCH_REFERENCE_TEXT, countedText, launchOdds, unanswered, type LaunchReference } from '@/modules/financials/model';
import { LAUNCH_ODDS } from '@/modules/financials/model/launch-odds-data';
import { LaunchOdds } from './LaunchOdds';

/**
 * What became of real product names like the project's, by the answers saved with it. The odds are today's table's:
 * the stored ones stay as they were until someone saves again. A question the table has changed since shows as not answered.
 */
export function LaunchReferenceBlock({ reference, opener, autoFocus, onChange, onRemove }: {
  reference: LaunchReference;
  opener: RefObject<HTMLButtonElement | null>;
  autoFocus: boolean;
  onChange: () => void;
  onRemove: () => void;
}) {
  const missing = unanswered(LAUNCH_ODDS, reference.answers);
  const counted = countedText(LAUNCH_ODDS, reference.answers);
  return (
    <div className="flex break-inside-avoid flex-col gap-3 rounded-lg border p-4">
      <h3 className="text-sm font-semibold">{LAUNCH_REFERENCE_TEXT.title}</h3>
      <div>
        <LaunchOdds odds={launchOdds(LAUNCH_ODDS, reference)} answers={reference.answers} />
      </div>
      {missing.length > 0 && <p className="text-sm">Not answered: {missing.join(', ')}</p>}
      {counted && <p className="text-sm text-muted-foreground">{counted}</p>}
      <p className="text-sm">
        {LAUNCH_REFERENCE_TEXT.caveat}{' '}
        <Link href="/methodology/launch-odds" className="underline underline-offset-2 hover:text-primary">{LAUNCH_REFERENCE_TEXT.accuracy}</Link>
      </p>
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button ref={opener} autoFocus={autoFocus} type="button" variant="outline" size="sm" onClick={onChange}>Change answers</Button>
        <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${LAUNCH_REFERENCE_TEXT.title}`} onClick={onRemove}>Remove</Button>
      </div>
    </div>
  );
}
