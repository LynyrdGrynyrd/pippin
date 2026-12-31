import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import {
  errorTitle,
  LAUNCH_ODDS_TITLE,
  missText,
  LARGEST_MISSES,
  missOf,
  NO_SCORES,
  tenthsTitle,
  weakGroups,
  weakTitle,
  wholePercent,
  yearsText,
  type LaunchOddsAccuracy,
  type OddsGroup,
  type OddsPeriod,
} from '@/modules/methodology/model/launch-odds-accuracy';
import { BarList } from '@/shared/components/charts/BarList';
import { ChartFrame } from '@/shared/components/ChartFrame';
import { PageHeader } from '@/shared/components/PageHeader';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { STATUS_TONE } from '@/shared/components/status-tone';
import { NO_VALUE } from '@/shared/lib/format-utils';
import { cn } from '@/shared/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';
import { TenthsChart } from './TenthsChart';

/** What the names of one forecast did, in the words the sentences need. */
interface Outcome {
  subject: string;
  did: string;
  didNot: string;
  stillDid: string;
}

const LAUNCH: Outcome = { subject: 'Launch', did: 'reached the market', didNot: 'did not reach the market', stillDid: 'did' };
const STAYING: Outcome = {
  subject: 'Staying',
  did: 'were still registered 7.5 years later',
  didNot: 'were no longer registered 7.5 years later',
  stillDid: 'still were',
};

const count = (n: number) => n.toLocaleString('en-US');
const oneDecimal = (value: number) => `${(value * 100).toFixed(1)}%`;

/** A gain on an average as a change in error: "4% less", "8% more", "the same". */
function errorChange(gain: number): string {
  const percent = wholePercent(Math.abs(gain));
  return percent === 0 ? 'the same' : `${percent}% ${gain > 0 ? 'less' : 'more'}`;
}

/** "13 too low" under a head that says points. */
function pointsOff(group: OddsGroup): string {
  const miss = missOf(group);
  return miss === 0 ? '0' : `${Math.abs(miss)} too ${miss > 0 ? 'low' : 'high'}`;
}

const SOURCES = [
  { text: 'USPTO, trademark case files (annual applications, XML)', url: 'https://data.uspto.gov/bulkdata/datasets/trtyrap' },
  { text: 'The same files as tables, built by a third party (Hugging Face): the copy these odds were learned from', url: 'https://huggingface.co/datasets/illeatmyhat/uspto-trademarks' },
  { text: 'USPTO, intent-to-use applications', url: 'https://www.uspto.gov/trademarks/apply/intent-use-itu-applications' },
  { text: 'USPTO, keeping a registration alive', url: 'https://www.uspto.gov/trademarks/maintain/keeping-your-registration-alive' },
  {
    text: 'EPA, notices on new chemicals in the Federal Register',
    url: 'https://www.federalregister.gov/documents/search?conditions%5Bagencies%5D%5B%5D=environmental-protection-agency&conditions%5Bterm%5D=%22Certain+New+Chemicals%22',
  },
  { text: 'SBIR.gov, SBIR and STTR awards', url: 'https://www.sbir.gov/awards' },
];

function ErrorChart({ period }: { period: OddsPeriod }) {
  const { brier, plainAverage, against } = period;
  const title = errorTitle(period);
  const others = [
    { label: 'Earlier trial', full: 'A rebuild of an earlier trial', ...against.earlierTrial },
    { label: 'By product type', full: 'The average by product type', ...against.productType },
    { label: 'Plain average', full: 'The plain average', ...against.average },
  ].flatMap(({ label, full, brier: error, gain, range }) =>
    error === undefined || gain === undefined || range === undefined ? [] : [{ label, full, error, gain, range }],
  );
  return (
    <ChartFrame
      title={title}
      subtitle="Brier score: lower is better"
      notes={`Error is the Brier score, the average squared gap between the odds and what happened (1 if it did, 0 if not): 0 is perfect, and 50% for every name scores 0.250. The plain average is ${wholePercent(plainAverage)}%, the share of earlier names, given to every name.`}
      table={{
        columns: [
          { label: 'Odds from' },
          { label: 'Brier score', numeric: true },
          { label: 'Less error with these odds', numeric: true },
          { label: '95% range', numeric: true },
        ],
        rows: [
          ['These odds', brier.toFixed(4), NO_VALUE, NO_VALUE],
          ...others.map(({ full, error, gain, range }) => [full, error.toFixed(4), oneDecimal(gain), range.map(oneDecimal).join(' to ')]),
        ],
      }}
    >
      <BarList
        label={title}
        items={[
          { key: 'odds', label: 'These odds', value: brier, valueLabel: brier.toFixed(3), color: 'var(--viz-emphasis)' },
          ...others.map(({ label, error }) => ({
            key: label,
            label,
            value: error,
            valueLabel: error.toFixed(3),
            color: 'var(--viz-context)',
          })),
        ]}
      />
    </ChartFrame>
  );
}

function PeriodScores({ period, outcome }: { period: OddsPeriod; outcome: Outcome }) {
  const { tenths, names, filed, forecast, observed, rankedRight, rankedRightByProductType } = period;
  const title = tenthsTitle(period, outcome.did);
  const [worst, best] = [tenths[0], tenths.at(-1)];
  if (!worst || !best) return <ChartFrame title={title}>{null}</ChartFrame>;
  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2 print:block print:space-y-6">
      <ChartFrame
        title={title}
        subtitle={`${count(names)} names filed in ${yearsText(filed)}, in tenths by the odds given. Bar: what happened. Line: what the odds said.`}
        table={{
          columns: [
            { label: 'Tenth' },
            { label: 'Names', numeric: true },
            { label: 'Odds said', numeric: true },
            { label: 'Happened', numeric: true },
          ],
          rows: tenths
            .map((tenth, i) => [
              i === 0 ? '1, worst odds' : i === tenths.length - 1 ? `${i + 1}, best odds` : `${i + 1}`,
              count(tenth.names),
              oneDecimal(tenth.forecast),
              oneDecimal(tenth.observed),
            ])
            .toReversed(),
        }}
      >
        <TenthsChart label={title} tenths={tenths} />
      </ChartFrame>
      <div className="flex flex-col gap-4">
        <ErrorChart period={period} />
        <p className="max-w-prose text-sm">
          On average the odds said {wholePercent(forecast)}%, and {wholePercent(observed)}% {outcome.did}
          {missOf(period) === 0 ? '' : `: ${missText(period)}`}. Of two names, one that did and one that did not, the odds put the right
          one higher {wholePercent(rankedRight)} times in 100, the average by product type {wholePercent(rankedRightByProductType)} times
          and a coin 50.
        </p>
        <p className="max-w-prose text-sm">
          Use them to compare groups of projects, not to decide on one. Even in the best tenth {100 - wholePercent(best.observed)} of 100
          names {outcome.didNot}, and in the worst {wholePercent(worst.observed)} of 100 {outcome.stillDid}.
        </p>
      </div>
    </div>
  );
}

function ScoredOn({ status, periods }: { status: LaunchOddsAccuracy['status']; periods: readonly OddsPeriod[] }) {
  const years = yearsText(periods.flatMap(({ filed }) => filed));
  if (status === 'development') {
    const { Icon, callout, text } = STATUS_TONE.warning;
    return (
      <p className={cn('flex items-start gap-2 self-start rounded-md border p-3 text-sm', callout)}>
        <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', text)} />
        Scored on {years} names while the method was still being built.
      </p>
    );
  }
  const undecided = periods.reduce((sum, period) => sum + (period.undecided ?? 0), 0);
  return (
    <p className="max-w-prose text-sm">
      Scored once, on names filed in {years}, after the method was fixed.
      {undecided > 0 && ` ${count(undecided)} names whose outcome was not known yet are left out.`}
    </p>
  );
}

function ScoresSection({ title, status, periods, outcome }: {
  title: string;
  status: LaunchOddsAccuracy['status'];
  periods: readonly OddsPeriod[];
  outcome: Outcome;
}) {
  return (
    <section className="flex flex-col gap-6">
      <SectionHeader title={title} className="mb-0" />
      {periods.length === 0 ? <ChartFrame title={NO_SCORES}>{null}</ChartFrame> : <ScoredOn status={status} periods={periods} />}
      {periods.map((period) => (
        <PeriodScores key={period.set} period={period} outcome={outcome} />
      ))}
    </section>
  );
}

function WeakTable({ subject, groups }: { subject: string; groups: LaunchOddsAccuracy['launch']['groups'] }) {
  const title = weakTitle(subject, groups.productType);
  const weak = weakGroups(groups.productType);
  const blocks: { heading: string; rows: readonly OddsGroup[] }[] = [
    { heading: 'Product type', rows: weak },
    { heading: 'Trademarks the company had filed before', rows: groups.filedBefore },
    { heading: 'Year filed', rows: groups.yearFiled },
  ];
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-base font-semibold leading-snug">{title}</h3>
      {weak.length > 0 && (
        <>
          <Table scrollLabel={title} className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="h-8 min-w-24 px-1 sm:px-2 sm:min-w-40">Group</TableHead>
                {['Names', 'Odds said', 'Happened', 'Points off', 'Error against the plain average', 'Error against its product type’s average'].map((label) => (
                  <TableHead key={label} scope="col" className="h-8 px-1 sm:px-2 py-1 text-right">{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            {blocks.map(({ heading, rows }) => (
              <TableBody key={heading}>
                <TableRow>
                  <TableHead scope="rowgroup" colSpan={7} className="h-auto px-1 sm:px-2 pb-1.5 pt-4 font-semibold text-foreground">{heading}</TableHead>
                </TableRow>
                {rows.map((group) => (
                  <TableRow key={group.label}>
                    <TableHead scope="row" className="h-auto px-1 sm:px-2 py-1.5 font-normal text-foreground">{group.label}</TableHead>
                    {[
                      count(group.names),
                      `${wholePercent(group.forecast)}%`,
                      `${wholePercent(group.observed)}%`,
                      pointsOff(group),
                      errorChange(group.gainOnAverage),
                      errorChange(group.gainOnProductType),
                    ].map((cell, i) => (
                      <TableCell key={i} className="whitespace-nowrap px-1 sm:px-2 py-1.5 text-right tabular-nums">{cell}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            ))}
          </Table>
          <p className="max-w-prose text-xs text-muted-foreground">
            Product types: the {LARGEST_MISSES} furthest off, and any where an average does as well as the odds. The odds beat both averages
            for the other {groups.productType.length - weak.length}. Chance alone can move a group of 100 names by 10 points, and one of
            1,000 by 3.
          </p>
        </>
      )}
    </div>
  );
}

function Averages({ averages: { chemicals, awards } }: Pick<LaunchOddsAccuracy, 'averages'>) {
  const rows = [
    { source: 'New chemicals (EPA)', counted: 'Manufacture or import began within 5 years of the notice', ...chemicals },
    { source: 'Public research awards (SBIR and STTR)', counted: 'A Phase I award led to a Phase II: a funding decision, not a sale', ...awards },
  ];
  return (
    <Table scrollLabel="Two weaker sources" className="text-xs">
      <TableHeader>
        <TableRow>
          <TableHead scope="col" className="h-8 min-w-36 px-2">Source</TableHead>
          <TableHead scope="col" className="h-8 px-2 text-right">Average</TableHead>
          <TableHead scope="col" className="h-8 min-w-48 px-2">What was counted</TableHead>
          {['Cases', 'Years'].map((label) => (
            <TableHead key={label} scope="col" className="h-8 px-2 text-right">{label}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ source, counted, rate, cases, years }) => (
          <TableRow key={source}>
            <TableHead scope="row" className="h-auto px-2 py-1.5 font-normal text-foreground">{source}</TableHead>
            <TableCell className="px-2 py-1.5 text-right tabular-nums">{oneDecimal(rate)}</TableCell>
            <TableCell className="px-2 py-1.5">{counted}</TableCell>
            {[count(cases), years.join(' to ')].map((cell) => (
              <TableCell key={cell} className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{cell}</TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** How accurate the odds learned from US trademark filings are, and where they fail. A Pippin model, not Cooper's. */
export function LaunchOddsReport({ accuracy }: { accuracy: LaunchOddsAccuracy }) {
  const { status, launch, survival, averages, steps: { filed, allowed, launched, stayed } } = accuracy;
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-6">
        <Link
          href="/methodology"
          className="inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground print:hidden"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Methodology
        </Link>
        <PageHeader title={LAUNCH_ODDS_TITLE} />
      </div>

      <section className="flex flex-col gap-4 text-sm">
        <SectionHeader title="What the odds say" className="mb-0" />
        <p className="max-w-prose">“Names like this one”, on a project’s Financials page, gives two odds.</p>
        <dl className="grid max-w-3xl gap-x-6 gap-y-3 sm:grid-cols-[6rem_1fr]">
          <dt className="font-semibold">Launch</dt>
          <dd>
            How often names like yours reached the market: the US trademark office allowed the name, then registered it with the owner’s
            sworn statement that it is in use in US commerce. An owner abroad can register a name without one, and that does not count.
          </dd>
          <dt className="font-semibold">Staying</dt>
          <dd>
            How often a name that reached the market was still registered 7.5 years later. The owner has to show about six years in that it is still used,
            or loses it.
          </dd>
        </dl>
        <p className="max-w-prose">
          Of 100 names filed from {yearsText(filed)}, {wholePercent(allowed)} were allowed, {wholePercent(launched)} then reached the market
          and {wholePercent(stayed)} were still registered 7.5 years later. The odds start from an allowed name, so for one that is only an
          idea they are too high.
        </p>
        <p className="max-w-prose">
          Neither says that a product sold. They are not Pc, the chance of commercial success, so never enter them as Pc. A product launched
          under another name counts as one that did not reach the market.
        </p>
      </section>

      <ScoresSection title="Launch" status={status} periods={launch.periods} outcome={LAUNCH} />
      <ScoresSection title="Staying" status={status} periods={survival.periods} outcome={STAYING} />

      <section className="flex flex-col gap-8">
        <SectionHeader title="Where it fails" className="mb-0" />
        <WeakTable subject={LAUNCH.subject} groups={launch.groups} />
        <WeakTable subject={STAYING.subject} groups={survival.groups} />
      </section>

      <section className="flex flex-col gap-4 text-sm">
        <SectionHeader title="What it was learned from" className="mb-0" />
        <ul className="flex max-w-prose list-disc flex-col gap-2 pl-5">
          <li>
            US trademark applications filed to reserve a name before it is used (intent to use), once the examiner had cleared the name. A
            name put to use before that is not counted.
          </li>
          <li>Services count as well as goods, and so do spare names: a company may reserve several and use one.</li>
          <li>
            Facts that the file rewrites after a launch are left out, because they give the answer away: whether a lawyer filed, the length of
            the description and the number of classes.
          </li>
          <li>
            {status === 'final'
              ? 'The outcomes of the scored years were locked away while the method was built, and scored once.'
              : 'The outcomes of names filed from 2018 to 2021, and what became after 7.5 years of names filed in 2013 and 2014, are locked away. They will be scored once and replace the numbers here.'}
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-4 text-sm">
        <SectionHeader title="Two weaker sources" className="mb-0" />
        <p className="max-w-prose">
          Each gives one average, not odds for a product. For new chemicals a model did worse than the average, so none is used.
        </p>
        <Averages averages={averages} />
      </section>

      <section>
        <SectionHeader title="Sources" />
        <ul className="flex flex-col gap-2 text-sm">
          {SOURCES.map(({ text, url }) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4 hover:no-underline">
                {text}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
