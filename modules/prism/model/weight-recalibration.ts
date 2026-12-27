import { PRISM_CRITERIA } from './prism-criteria';

export const HIGH_SCORE_THRESHOLD = 7;
export const LOW_SCORE_THRESHOLD = 4;
export const ADJUSTMENT_FACTOR = 0.5;
export const MIN_BUCKET = 10;
export const WEIGHT_TOTAL = 10;

export interface HistoricalScore {
  year: string;
  mainScores: Readonly<Record<string, number>>;
  met: boolean;
}

interface Counts { highBucketSize: number; lowBucketSize: number; highHits: number; lowHits: number }

const empty = () => ({ highBucketSize: 0, lowBucketSize: 0, highHits: 0, lowHits: 0 });
const gap = (c: Counts) => c.highHits / c.highBucketSize - c.lowHits / c.lowBucketSize;

/** Overlap weights limit the influence of years with few examples on one side. */
function evidence(reviewed: readonly HistoricalScore[], id: string) {
  const total = empty();
  const groups = new Map<string, Counts>();
  for (const { mainScores, year, met } of reviewed) {
    const score = mainScores[id];
    if (score === undefined || (score < HIGH_SCORE_THRESHOLD && score > LOW_SCORE_THRESHOLD)) continue;
    const counts = groups.get(year) ?? empty();
    for (const c of [counts, total]) {
      if (score >= HIGH_SCORE_THRESHOLD) {
        c.highBucketSize++;
        c.highHits += Number(met);
      } else {
        c.lowBucketSize++;
        c.lowHits += Number(met);
      }
    }
    groups.set(year, counts);
  }
  const years = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([year, c]) => ({
    year, ...c, difference: c.highBucketSize && c.lowBucketSize ? gap(c) : null,
  }));
  const enough = Math.min(total.highBucketSize, total.lowBucketSize) >= MIN_BUCKET;
  const predictiveAccuracy = enough ? gap(total) : null;
  let weight = 0;
  let weighted = 0;
  let pairs = 0;
  for (const c of years) {
    if (c.difference === null) continue;
    const w = c.highBucketSize * c.lowBucketSize / (c.highBucketSize + c.lowBucketSize);
    weight += w;
    weighted += w * c.difference;
    pairs += Math.min(c.highBucketSize, c.lowBucketSize);
  }
  const adjusted = weight ? weighted / weight : null;
  let withheld: string | null = null;
  if (predictiveAccuracy === null) withheld = 'Fewer than 10 projects in one or both groups.';
  else if (adjusted === null) withheld = 'No approval year has both high and low scores.';
  else if (Math.sign(adjusted) !== Math.sign(predictiveAccuracy)) withheld = 'The pooled difference disappears or reverses within approval years.';
  else if (pairs < MIN_BUCKET) withheld = 'Fewer than 10 high and low pairs in shared approval years.';
  return { ...total, years, pairs, adjusted, predictiveAccuracy, withheld, sampleSize: total.highBucketSize + total.lowBucketSize };
}

/** Pippin convention. Withheld criteria retain their published weights. Nothing here updates a scorecard. */
export function calculateWeightRecalibration(reviewed: readonly HistoricalScore[]) {
  const rows = PRISM_CRITERIA.map(({ id, name, weight }) => {
    const data = evidence(reviewed, id);
    const raw = data.withheld === null && data.adjusted !== null
      ? Math.max(0.1, Math.min(5, weight * (1 + ADJUSTMENT_FACTOR * data.adjusted)))
      : null;
    return { criterionId: id, criterionName: name, currentWeight: weight, ...data, raw };
  });
  const eligible = rows.filter((r) => r.raw !== null);
  const available = eligible.reduce((sum, r) => sum + r.currentWeight, 0);
  const proposed = eligible.reduce((sum, r) => sum + (r.raw ?? 0), 0);
  const criteria = rows.map(({ raw, ...row }) => ({
    ...row,
    withheld: row.withheld ?? (eligible.length < 2 ? 'At least two comparable criteria are needed to redistribute weight.' : null),
    suggestedWeight: raw === null || eligible.length < 2 ? null : raw * available / proposed,
  }));
  return { criteria, reviewedProjectCount: reviewed.length, hasAnySuggestion: eligible.length >= 2 };
}

export type RecalibrationResult = ReturnType<typeof calculateWeightRecalibration>;
export type CriterionRecalibration = RecalibrationResult['criteria'][number];
