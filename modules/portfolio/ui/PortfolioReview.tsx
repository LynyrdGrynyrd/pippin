'use client';

import Link from 'next/link';
import { ArrowLeft, Presentation, Printer } from 'lucide-react';
import { useShallow } from 'zustand/shallow';
import { useStore } from '@/composition/store';
import { Button } from '@/shared/ui/button';
import { StrategicBucketsChart } from '@/modules/strategy/ui/StrategicBucketsChart';
import { EndMarketEcvChart } from './EndMarketEcvChart';
import { OkrCoverage } from '@/modules/strategy/ui/OkrCoverage';
import { krAmount, krProgressText, krRange } from '@/modules/strategy/ui/objective-text';
import { generatePortfolioKpis, rankByProductivityIndex } from '@/modules/portfolio/model/portfolio-analytics';
import { portfolioCapexOpexAhead, unconfirmedEcvInputs } from '@/modules/financials/model';
import { ecvGate, isActiveProject, missingCosts, remainingText, VALUES_ASSUME_NOW } from '@/modules/projects/model';
import { countsDollars } from '@/modules/scenarios/model';
import { useGateAgenda } from '@/modules/gates/ui/use-gate-monitor';
import { ReviewAgenda } from './ReviewAgenda';
import { ecvCoverage, ecvWarnings } from './PortfolioKpiCards';
import { formatCurrencyShort, formatDate, labelize, NO_VALUE, todayIso } from '@/shared/lib/format-utils';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { PageHeader } from '@/shared/components/PageHeader';

/** Never wider than the printed page: a chart keeps the width it has on screen when it prints. */
const SECTION = 'break-inside-avoid min-w-0 max-w-[7.5in]';
/** A ranking column after the name: a gap so neighbouring values never run together. */
const COL = 'whitespace-nowrap py-1.5 pl-3 xl:pl-6';
/** A column that moves under the name on a phone, which leaves the figures room to show whole. */
const FROM_SM = 'hidden sm:table-cell';
/** "240 person-days" wraps on a phone; an amount has no space to wrap at. */
const WRAPS = 'max-sm:whitespace-normal';

/** A true minus sign: in tabular figures a hyphen keeps a digit's width and reads "- 0.31". */
const minus = (text: string) => text.replace(/^-/, '\u2212');

/**
 * The portfolio review pack: open projects ranked by productivity index
 * (Cooper's rule: fund from the top until resources run out), then the bucket,
 * end-market and OKR figures. The room's page: it takes the whole width of the
 * screen (`data-wide`, read by the app shell), larger on a projector, and prints
 * as two Letter pages.
 *
 * @see Cooper, R.G. (2023). "Maximizing Productivity in Product Innovation." PDMA.
 */
export function PortfolioReview({ gateReviewsUnreadable = false }: { gateReviewsUnreadable?: boolean }) {
  const { projects, portfolioName, objectives } = useStore(
    useShallow((s) => ({
      projects: s.prismProjects,
      portfolioName: s.prismPortfolio?.name,
      objectives: s.objectives,
    })),
  );

  const { flagged, ready } = useGateAgenda(projects, gateReviewsUnreadable);
  const kpis = generatePortfolioKpis(projects, []);
  // Each objective's key results, in the objectives' order, under the coverage card.
  const keyResults = objectives.flatMap((objective) => objective.keyResults.map((kr) => ({ objective, kr })));
  const byId = new Map(projects.map((p) => [p.id, p]));
  const ranked = rankByProductivityIndex(projects).flatMap((r) => {
    const project = byId.get(r.projectId);
    return project ? [{ ...r, project }] : [];
  });
  const numbers = [
    { term: 'Open projects', value: String(kpis.activeProjects) },
    {
      term: 'Pipeline ECV',
      value: kpis.valuedProjects ? minus(formatCurrencyShort(kpis.totalPipelineValue)) : NO_VALUE,
    },
    { term: 'Red flags', value: String(kpis.redFlags) },
    { term: 'On hold', value: String(kpis.onHold) },
  ];

  const capexSplit = portfolioCapexOpexAhead(
    projects.filter((p) => isActiveProject(p) && countsDollars(p)).map((p) => ({ financials: p.financials, gate: ecvGate(p) })),
  );

  return (
    <article data-wide className="mx-auto flex w-full max-w-[110rem] flex-col gap-6 text-sm xl:text-base 2xl:gap-8 2xl:text-lg print:gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href="/portfolio">
            <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" />
            Portfolio
          </Link>
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild><Link href="/portfolio#history">Portfolio History</Link></Button>
          {ready && <Button size="sm" variant="outline" asChild><Link href="/portfolio/review?pack=1">Board pack</Link></Button>}
          <Button size="sm" variant="outline" disabled={!ready} onClick={() => window.print()}>
            <Printer aria-hidden="true" /> Print
          </Button>
          {ready && (
            <Button size="sm" asChild>
              <Link href="/portfolio/review?meeting=1"><Presentation aria-hidden="true" /> Start meeting</Link>
            </Button>
          )}
        </div>
      </div>

      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {[portfolioName, formatDate(todayIso())].filter(Boolean).join(' · ')}
        </p>
        <PageHeader title="Portfolio Review" />
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {numbers.map(({ term, value }) => (
          <div key={term}>
            <dt className="text-xs text-muted-foreground xl:text-sm">{term}</dt>
            <dd className="text-lg font-semibold tabular-nums xl:text-2xl 2xl:text-3xl">{value}</dd>
          </div>
        ))}
      </dl>

      {kpis.activeProjects > 0 && (
        <p className="-mt-4 text-sm text-muted-foreground print:-mt-2 print:text-xs">
          <span>{ecvCoverage(kpis)}</span>
          {kpis.unranked.projects > 0 && <span> · {kpis.unranked.projects} unranked ({minus(formatCurrencyShort(kpis.unranked.value))})</span>}
          <span className="font-medium text-foreground">{ecvWarnings(kpis)}</span>
        </p>
      )}
      {capexSplit.hasCapex && (
        <p className="-mt-4 text-sm text-muted-foreground tabular-nums print:-mt-2 print:text-xs">
          CapEx still ahead: {formatCurrencyShort(capexSplit.capexAhead)} · OpEx still ahead: {formatCurrencyShort(capexSplit.opexAhead)}
        </p>
      )}
      {ready ? <ReviewAgenda entries={flagged} /> : (
        <p role="status" className="text-sm text-muted-foreground">Gate agenda unavailable until gate reviews load.</p>
      )}

      <section aria-labelledby="review-ranking">
        <SectionHeader id="review-ranking" title="Ranked by Productivity Index" className="break-after-avoid" />
        {ranked.length > 0 ? (
          <>
            {/* On a phone the table scrolls in its own region; focusable so the keyboard can scroll it. */}
            <div role="region" aria-label="Ranking table" tabIndex={0} className="overflow-x-auto rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring print:overflow-visible">
              <table className="w-full text-left print:text-[10pt] print:leading-tight print:[&_td]:py-px print:[&_th]:py-0.5">
                <thead className="text-xs text-muted-foreground xl:text-sm">
                  <tr>
                    <th scope="col" className="py-1 pr-2 text-right font-medium">#</th>
                    <th scope="col" className="py-1 font-medium">Project</th>
                    <th scope="col" className={`${COL} ${FROM_SM} font-medium`}>Last gate</th>
                    <th scope="col" className={`${COL} ${FROM_SM} font-medium`}>Status</th>
                    <th scope="col" className={`${COL} text-right font-medium`}>ECV</th>
                    <th scope="col" className={`${COL} text-right font-medium`}>Remaining</th>
                    <th scope="col" className={`${COL} text-right font-medium`}>PI</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map(({ rank, pi, paidFor, noRank, project }) => (
                    <tr key={project.id} className="break-inside-avoid border-t">
                      <td className="py-1.5 pr-2 text-right tabular-nums">{rank ?? NO_VALUE}</td>
                      <td className="py-1.5">
                        <Link
                          href={`/pipeline/${project.id}`}
                          prefetch={false}
                          className="rounded-sm wrap-anywhere underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring print:no-underline"
                        >
                          {project.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          <span className="sm:hidden">
                            Last gate {project.gateNumber} · {labelize(project.status)}
                            {noRank && ' · '}
                          </span>
                          {noRank?.reason}
                          {project.financials.ecv !== null && unconfirmedEcvInputs(project.financials, ecvGate(project)).length > 0 && (
                            <span className="block">Provisional · confirm {unconfirmedEcvInputs(project.financials, ecvGate(project)).join(', ')} at 50%</span>
                          )}
                        </p>
                      </td>
                      <td className={`${COL} ${FROM_SM}`}>{project.gateNumber}</td>
                      <td className={`${COL} ${FROM_SM}`}>{labelize(project.status)}</td>
                      <td className={`${COL} text-right tabular-nums`}>
                        {project.financials.ecv === null || missingCosts(project) ? NO_VALUE : minus(formatCurrencyShort(project.financials.ecv))}
                      </td>
                      <td className={`${COL} ${WRAPS} text-right tabular-nums`}>
                        {remainingText(project)}
                      </td>
                      <td className={`${COL} ${WRAPS} text-right tabular-nums`}>
                        {missingCosts(project) ? NO_VALUE : paidFor ? 'Fully paid' : pi === null ? NO_VALUE : minus(pi.toFixed(2))}
                        {noRank?.kind === 'person-days' && <span className="block text-xs text-muted-foreground">per person-day</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              PI is ECV ÷ the cost still ahead.
              {ranked.some(({ paidFor }) => paidFor) && ' A fully paid project has no cost ahead, so it ranks first.'} {VALUES_ASSUME_NOW}
            </p>
          </>
        ) : (
          <p>No open projects.</p>
        )}
      </section>

      <div className="grid gap-x-10 gap-y-6 xl:grid-cols-2 print:gap-2">
        <section aria-labelledby="review-buckets" className={SECTION}>
          <SectionHeader id="review-buckets" title="Strategic Buckets" />
          {/* Compact rows: the pack prints on two Letter pages. */}
          <StrategicBucketsChart compact />
        </section>

        <section aria-labelledby="review-markets" className={SECTION}>
          <SectionHeader id="review-markets" title="End Markets" />
          <EndMarketEcvChart projects={projects} compact />
        </section>

        <section aria-labelledby="review-okrs" className={SECTION}>
          <SectionHeader id="review-okrs" title="OKR Coverage" />
          <OkrCoverage projects={projects} objectives={objectives} />
        </section>

        {keyResults.length > 0 && (
          <section aria-labelledby="review-key-results" className="min-w-0 max-w-[7.5in]">
            <SectionHeader id="review-key-results" title="Key Results" className="break-after-avoid" />
            <div role="region" aria-label="Key results table" tabIndex={0} className="overflow-x-auto rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring print:overflow-visible">
              <table className="w-full text-left print:text-[10pt] print:leading-tight print:[&_td]:py-px print:[&_th]:py-0.5">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className={`${FROM_SM} py-1 pr-2 font-medium`}>Objective</th>
                    <th scope="col" className="py-1 pr-2 font-medium">Key result</th>
                    <th scope="col" className="whitespace-nowrap py-1 pr-2 text-right font-medium">Baseline → Target</th>
                    <th scope="col" className="py-1 pr-2 text-right font-medium">Current</th>
                    <th scope="col" className="py-1 text-right font-medium">Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {keyResults.map(({ objective, kr }) => (
                    <tr key={`${objective.id}:${kr.id}`} className="break-inside-avoid border-t wrap-anywhere">
                      <td className={`${FROM_SM} py-1 pr-2`}>{objective.title}</td>
                      <td className="py-1 pr-2">
                        {kr.title}
                        <p className="text-xs text-muted-foreground sm:hidden">{objective.title}</p>
                      </td>
                      <td className="whitespace-nowrap py-1 pr-2 text-right tabular-nums">{krRange(kr)}</td>
                      <td className="py-1 pr-2 text-right tabular-nums">{krAmount(kr.current)}</td>
                      <td className="py-1 text-right tabular-nums">{krProgressText(kr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </article>
  );
}
