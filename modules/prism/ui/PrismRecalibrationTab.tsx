'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AlertCircle, ArrowDown, ArrowRight, ArrowUp, Info } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/shared/ui/card';
import { useStore } from '@/composition/store';
import { useGateReviews } from '@/modules/gates/ui/GateConditions';
import { historyAtGate, checkForecasts, MIN_HISTORY } from '@/modules/gates/model';
import { ADJUSTMENT_FACTOR, HIGH_SCORE_THRESHOLD, LOW_SCORE_THRESHOLD, MIN_BUCKET, WEIGHT_TOTAL, calculateWeightRecalibration } from '@/modules/prism/model/weight-recalibration';
import { CitationLink } from '@/shared/components/CitationLink';
import { SectionHeader } from '@/shared/components/SectionHeader';
import type { CriterionRecalibration } from '@/modules/prism/model/weight-recalibration';
import { NO_VALUE, formatPercent, todayIso, formatDate } from '@/shared/lib/format-utils';
import { usePostLaunchReviews } from '@/modules/gates/ui/use-post-launch-reviews';
import { Table } from '@/shared/ui/table';
import { OutstandingReviews } from './OutstandingReviews';

function ForecastResults({ forecast }: { forecast: ReturnType<typeof checkForecasts> }) {
  const { matched, eligible, tested, hits, forecastBrier, baselineBrier, years } = forecast;
  return (
    <>
      {matched > 0 ? (
        <p className="font-medium tabular-nums">{tested} of {matched} matched outcomes tested · {matched - eligible} without confirmed Pc · {eligible - tested} with too little earlier history</p>
      ) : (
        <p className="font-medium">No Final review matches an approval at this gate yet.</p>
      )}
      <p>Each test needs {MIN_HISTORY} outcomes already known before approval. The overall scores need {MIN_HISTORY} tests. Each year needs {MIN_HISTORY} tests of its own.</p>
      {forecastBrier !== null && baselineBrier !== null && (
        <p>Of the {tested} tested, {hits} met their objectives. Brier score for Pc <strong>{forecastBrier.toFixed(3)}</strong> · earlier success rate <strong>{baselineBrier.toFixed(3)}</strong>. Lower means less average squared error. Small differences may reflect chance or missing reviews.</p>
      )}
      {tested > 0 && (
        <Table scrollLabel="Forecasts by approval year" aria-label="Forecasts by approval year" className="text-right tabular-nums [&_th]:p-2 [&_td]:p-2">
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="text-left">Approval year</th>
              <th scope="col">Matched</th>
              <th scope="col">Tested of those with Pc</th>
              <th scope="col">Objectives met in tests</th>
              <th scope="col">Pc Brier score</th>
              <th scope="col">Earlier rate Brier score</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {years.map((row) => (
              <tr key={row.year}>
                <th scope="row" className="text-left font-medium">{row.year}</th>
                <td>{row.matched}</td>
                <td>{row.eligible ? row.tested + ' of ' + row.eligible : NO_VALUE}</td>
                <td>{row.tested ? row.hits + ' of ' + row.tested : NO_VALUE}</td>
                <td>{row.forecastBrier?.toFixed(3) ?? NO_VALUE}</td>
                <td>{row.baselineBrier?.toFixed(3) ?? NO_VALUE}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}

function DirectionIcon({ delta }: { delta: number }) {
  if (Math.abs(delta) < 0.01) {
    return <ArrowRight aria-label="No change suggested" className="h-3.5 w-3.5 text-muted-foreground" />;
  }
  if (delta > 0) {
    return <ArrowUp aria-label="Suggested increase" className="h-3.5 w-3.5 text-success" />;
  }
  return <ArrowDown aria-label="Suggested decrease" className="h-3.5 w-3.5 text-destructive" />;
}

function CriterionRow({ row }: { row: CriterionRecalibration }) {
  const { currentWeight, suggestedWeight, predictiveAccuracy, sampleSize, highBucketSize, lowBucketSize, highHits, lowHits } = row;

  return (
    <tr className="border-b last:border-b-0">
      <td className="py-2 pl-6 pr-3 align-top">
        <div className="font-medium">{row.criterionName}</div>
        <div className="text-xs text-muted-foreground">{row.criterionId}</div>
      </td>
      <td className="py-2 pr-3 text-right align-top tabular-nums">{currentWeight.toFixed(2)}</td>
      <td className="py-2 pr-3 align-top">
        {suggestedWeight === null ? (
          <span className="text-xs text-muted-foreground">{NO_VALUE}</span>
        ) : (
          <div className="flex items-center justify-end gap-1.5">
            <DirectionIcon delta={suggestedWeight - currentWeight} />
            <span className="tabular-nums">{suggestedWeight.toFixed(2)}</span>
          </div>
        )}
      </td>
      <td className="py-2 pr-3 text-right align-top tabular-nums">
        {predictiveAccuracy === null ? (
          <span className="text-xs text-muted-foreground">{NO_VALUE}</span>
        ) : (
          <span className={predictiveAccuracy < 0 ? 'text-destructive' : 'text-foreground'}>
            {predictiveAccuracy >= 0 ? '+' : ''}
            {formatPercent(predictiveAccuracy * 100, 0)}
          </span>
        )}
      </td>
      <td className="py-2 pr-6 align-top text-xs text-muted-foreground tabular-nums">
        <span>n={sampleSize}: {highHits} of {highBucketSize} high met, {lowHits} of {lowBucketSize} low met</span>
        {row.withheld && <p className="mt-1 text-foreground">{row.withheld}</p>}
        {row.years.length > 0 && (
          <details className="mt-1">
            <summary className="cursor-pointer">By approval year · {row.pairs} comparable pairs</summary>
            {row.years.map((y) => (
              <p key={y.year}>{y.year} · high {y.highHits}/{y.highBucketSize} · low {y.lowHits}/{y.lowBucketSize}</p>
            ))}
            {row.pairs >= MIN_BUCKET && row.adjusted !== null && <p>Within-year difference {(row.adjusted * 100).toFixed(1)} percentage points</p>}
          </details>
        )}
      </td>
    </tr>
  );
}

export function PrismRecalibrationTab() {
  const projects = useStore((s) => s.prismProjects);
  const { reviews, hydrated: isPostLaunchReviewsHydrated } = usePostLaunchReviews();

  const gates = useGateReviews();
  const [gate, setGate] = useState(3);
  const failed = useStore((s) => s.loadFailures.some((key) => ['projects', 'gateReviews', 'postLaunchReviews'].includes(key)));
  const today = todayIso();
  const { rows, excluded, pending } = useMemo(() => historyAtGate(projects, gates.reviews, reviews, gate, today), [projects, gates.reviews, reviews, gate, today]);
  const result = useMemo(() => calculateWeightRecalibration(rows.flatMap(({ mainScores, year, met }) =>
    mainScores ? [{ mainScores, met, year }] : [])), [rows]);
  const forecast = useMemo(() => checkForecasts(rows), [rows]);
  if (failed) return <p role="status">History unavailable. Reload the projects and reviews to continue.</p>;
  if (!gates.hydrated || !isPostLaunchReviewsHydrated) return null;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <SectionHeader title="Historical forecast check" className="mb-0" />
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <OutstandingReviews projects={pending} />
          <label className="flex flex-wrap items-center gap-2 font-medium">Approval gate
            <select className="rounded-md border bg-background px-3 py-2" value={gate} onChange={(e) => setGate(Number(e.target.value))}>
              {[2, 3, 4, 5].map((g) => <option key={g} value={g}>Gate {g}</option>)}
            </select>
          </label>
          <p>Compare the commercial success estimate (Pc) at the last Go or Conditional Go with the Final review. Only launched commercial projects with recorded outcomes contribute. This cannot tell us how rejected projects would have performed.</p>
          <ForecastResults forecast={forecast} />
          {(rows.length > 0 || excluded.length > 0) && (
            <details>
              <summary className="cursor-pointer font-medium">Review evidence · {excluded.length} unmatched</summary>
              {rows.length > 0 && <p className="mt-2">{rows.filter((r) => r.met).length} of {rows.length} matched projects met their objectives · {forecast.eligible} with a Pc estimate</p>}
              <ul className="mt-2 divide-y wrap-anywhere">
                {rows.map((r) => (
                  <li className="py-2" key={r.id}>
                    <Link className="underline" prefetch={false} href={`/pipeline/${r.id}`}>{r.name}</Link> · {formatDate(r.day)} · Pc {r.pc === null ? 'unconfirmed' : formatPercent(r.pc * 100)} · {r.met ? 'met' : 'missed'} · known {formatDate(r.known)}
                    {!r.mainScores && ' · no comparable PRISM scorecard'}
                  </li>
                ))}
                {excluded.map((r) => <li className="py-2" key={r.id}><Link className="underline" prefetch={false} href={`/pipeline/${r.id}`}>{r.name}</Link> · {r.reason}</li>)}
              </ul>
            </details>
          )}
        </CardContent>
      </Card>
      <Card className="border-warning/40 bg-warning/5">
        <CardContent className="flex items-start gap-3 p-4 text-sm">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <p>
            <span className="font-medium">Pippin convention, not a Cooper method.</span>
            <span className="text-muted-foreground"> Reviewed projects: {result.reviewedProjectCount}</span>
            <span className="mt-1 block">Only the scores saved at approval count. Compare high and low scores within the same year before considering a change. Suggestions are advisory and leave unsupported criteria fixed.</span>
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center gap-2">
          <SectionHeader title="Per-criterion suggestions" className="mb-0 flex-1" />
          <CitationLink
            citations={[
              {
                source: 'Pippin-original synthesis (not Cooper-published)',
                note: `Adjustment factor ${ADJUSTMENT_FACTOR}×, bucket thresholds ≥${HIGH_SCORE_THRESHOLD} / ≤${LOW_SCORE_THRESHOLD}, ${MIN_BUCKET} projects a bucket before a suggestion, weights scaled to sum to ${WEIGHT_TOTAL}.`,
              },
              {
                source: 'docs/research/wiki/data-flywheel.md',
                note: 'Conceptual basis: post-launch outcomes feed back into scoring weights.',
              },
            ]}
            label="design notes"
          />
        </CardHeader>
        <CardContent className="p-0">
          {result.reviewedProjectCount === 0 ? (
            <div className="flex items-start gap-2 p-6 text-sm text-muted-foreground">
              <AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {!reviews.some((r) => r.reviewType === 'final')
                  ? 'No project has a Final post-launch review yet.'
                  : 'No matching approval has a complete PRISM scorecard with the current criteria.'}
              </span>
            </div>
          ) : (
            // Scrolls sideways on a phone: a named region with a tab stop lets the keyboard scroll it.
            <Table scrollLabel="Per-criterion suggestions" wrapperClassName="rounded-b-lg focus-visible:ring-inset">
                <thead className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pl-6 pr-3 text-left font-medium">Criterion</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Current</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Suggested</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Predictive Δ (pooled)</th>
                    <th scope="col" className="py-2 pr-6 text-left font-medium">Sample</th>
                  </tr>
                </thead>
                <tbody>
                  {result.criteria.map((row) => (
                    <CriterionRow key={row.criterionId} row={row} />
                  ))}
                </tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
