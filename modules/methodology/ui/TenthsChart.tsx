import { wholePercent, type OddsPeriod } from '@/modules/methodology/model/launch-odds-accuracy';

const ROW = 'grid grid-cols-[4rem_minmax(0,1fr)_4rem] items-center gap-3 text-xs';

/**
 * Names in tenths, the best odds first: a bar for the share that got there and a line where the odds put it, both on
 * a scale from 0 to 100%. The two tenths the title names are the emphasized ones.
 */
export function TenthsChart({ label, tenths }: { label: string; tenths: OddsPeriod['tenths'] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div aria-hidden="true" className={`${ROW} font-medium text-muted-foreground`}>
        <span className="text-right">Odds said</span>
        <span />
        <span>Happened</span>
      </div>
      <ol aria-label={label} className="flex flex-col gap-1.5">
        {tenths.toReversed().map(({ forecast, observed }, i) => (
          <li key={i} className={`${ROW} tabular-nums`}>
            <span className="text-right text-muted-foreground">
              <span className="sr-only">Odds said </span>
              {wholePercent(forecast)}%
            </span>
            <span aria-hidden="true" className="relative h-6 rounded-r bg-muted">
              <span
                className="absolute inset-y-0 left-0 rounded-r [print-color-adjust:exact]"
                style={{
                  width: `${observed * 100}%`,
                  background: i === 0 || i === tenths.length - 1 ? 'var(--viz-emphasis)' : 'var(--viz-context)',
                }}
              />
              {/* The card-colored edges keep the line apart from the bar it may cross. */}
              <span
                className="absolute -inset-y-0.5 w-1.5 -translate-x-1/2 border-x-2 border-card [print-color-adjust:exact]"
                style={{ left: `${forecast * 100}%`, background: 'var(--color-foreground)' }}
              />
            </span>
            <span>
              <span className="sr-only">, happened </span>
              {wholePercent(observed)}%
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
