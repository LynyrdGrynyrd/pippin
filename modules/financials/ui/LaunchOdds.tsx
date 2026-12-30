import { LAUNCH_REFERENCE_TEXT, type LaunchReference } from '@/modules/financials/model';
import { NO_VALUE, formatPercent } from '@/shared/lib/format-utils';

/** The two odds as a person reads them, in whole percents; a dash each until every question has an answer. */
export function LaunchOdds({ odds }: { odds: Pick<LaunchReference, 'launch' | 'survival'> | null }) {
  return (['launch', 'survival'] as const).map((outcome) => (
    <p key={outcome} className="flex items-baseline gap-2 text-sm">
      <span className="min-w-14 shrink-0 text-2xl font-bold tabular-nums">{odds ? formatPercent(odds[outcome] * 100, 0) : NO_VALUE}</span>{' '}
      {LAUNCH_REFERENCE_TEXT[outcome]}
    </p>
  ));
}
