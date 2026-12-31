import { LAUNCH_REFERENCE_TEXT, testedText, type LaunchAnswers, type LaunchReference } from '@/modules/financials/model';
import { LAUNCH_ODDS } from '@/modules/financials/model/launch-odds-data';
import { NO_VALUE, formatPercent } from '@/shared/lib/format-utils';

/**
 * The two odds as a person reads them, in whole percents beside the average of all names; a dash each until every question has an
 * answer. Where these answers were far off when the odds were tested, it says so.
 */
export function LaunchOdds({ odds, answers }: { odds: Pick<LaunchReference, 'launch' | 'survival'> | null; answers: LaunchAnswers }) {
  return (['launch', 'survival'] as const).map((outcome) => {
    const tested = odds && testedText(LAUNCH_ODDS, answers, outcome);
    return (
      <p key={outcome} className="flex items-baseline gap-2 text-sm">
        <span className="min-w-14 shrink-0 text-2xl font-bold tabular-nums">{odds ? formatPercent(odds[outcome] * 100, 0) : NO_VALUE}</span>{' '}
        <span>
          {LAUNCH_REFERENCE_TEXT[outcome]}{' '}
          <span className="text-muted-foreground">({LAUNCH_REFERENCE_TEXT.average(formatPercent(LAUNCH_ODDS[outcome].average * 100, 0))})</span>
          {tested && <span className="block">{tested}</span>}
        </span>
      </p>
    );
  });
}
