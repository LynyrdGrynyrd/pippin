/**
 * How accurate the launch odds are: the odds given to names filed in later years, set against what became of them.
 * The numbers are the scorer's, written to launch-odds-accuracy.json by `scripts/launch-odds/accuracy_json.py`; the
 * sentences and the choice of rows on the Launch odds page are worked out here. A Pippin model, not Cooper's.
 */

import * as z from '@/shared/lib/zod';
import scores from './launch-odds-accuracy.json';

/** The page's one name: its h1, its card, its breadcrumb and its browser tab. */
export const LAUNCH_ODDS_TITLE = 'Launch odds';

const share = z.number().min(0).max(1);
const count = z.int().nonnegative();
const year = z.int().min(1980).max(2100);

/** The squared error of another way to give odds, and the share of it that these odds take away; below 0 they add to it. */
const ComparisonSchema = z.strictObject({ brier: share, gain: z.number().max(1), range: z.tuple([z.number(), z.number()]) });

/** Names filed in some years and scored together. */
const PeriodSchema = z.strictObject({
  set: z.string(),
  filed: z.array(year).min(1),
  names: count,
  /** Names left out because the office had not decided on them yet. */
  undecided: count.exactOptional(),
  /** The mean of the odds, and the share that got there. */
  forecast: share,
  observed: share,
  brier: share,
  /** The share of earlier names that got there, the plain average. */
  plainAverage: share,
  /** Of two names, one that got there and one that did not, how often the first has the higher odds; a tie counts half. */
  rankedRight: share,
  rankedRightByProductType: share,
  against: z.strictObject({
    average: ComparisonSchema,
    productType: ComparisonSchema,
    /** A rebuild of an earlier trial; the development scores have none. */
    earlierTrial: ComparisonSchema.exactOptional(),
  }),
  /** The names in tenths, from the lowest odds to the highest. */
  tenths: z.array(z.strictObject({ names: count, forecast: share, observed: share })),
});

const GroupSchema = z.strictObject({
  label: z.string(),
  names: count,
  forecast: share,
  observed: share,
  gainOnAverage: z.number().max(1),
  gainOnProductType: z.number().max(1),
});

const TargetSchema = z.strictObject({
  periods: z.array(PeriodSchema),
  groups: z.strictObject({ productType: z.array(GroupSchema), filedBefore: z.array(GroupSchema), yearFiled: z.array(GroupSchema) }),
});

const AverageSchema = z.strictObject({ cases: count, rate: share, years: z.tuple([year, year]) });

export const LaunchOddsAccuracySchema = z.strictObject({
  /** `development` until the locked outcomes are scored. */
  status: z.enum(['development', 'final']),
  launch: TargetSchema,
  survival: TargetSchema,
  /** Of all the names filed in some years: the shares allowed, then put to use, then still registered 7.5 years later. */
  steps: z.strictObject({ filed: z.array(year).min(1), names: count, allowed: share, launched: share, stayed: share }),
  /** Two weaker sources, shown as one average each. */
  averages: z.strictObject({ chemicals: AverageSchema, awards: AverageSchema }),
});
export type LaunchOddsAccuracy = z.output<typeof LaunchOddsAccuracySchema>;
export type OddsPeriod = z.output<typeof PeriodSchema>;
export type OddsGroup = z.output<typeof GroupSchema>;
type OddsComparison = z.output<typeof ComparisonSchema>;

export const LAUNCH_ODDS_ACCURACY: LaunchOddsAccuracy = LaunchOddsAccuracySchema.parse(scores);

/** Whole percents, as every sentence and table says them, so that a gap is the gap between the two numbers shown. */
export const wholePercent = (value: number) => Math.round(value * 100);

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

/** "2016 and 2017", "2018 to 2021". */
export function yearsText(years: readonly number[]): string {
  const sorted = [...new Set(years)].toSorted((a, b) => a - b);
  return sorted.length > 2 ? `${sorted[0]} to ${sorted.at(-1)}` : sorted.join(' and ');
}

/** What happened less what the odds said, in points: above 0 the odds were too low. */
export const missOf = ({ forecast, observed }: Pick<OddsGroup, 'forecast' | 'observed'>) => wholePercent(observed) - wholePercent(forecast);

/** "4 points too low", "right". */
export function missText(of: Pick<OddsGroup, 'forecast' | 'observed'>): string {
  const miss = missOf(of);
  return miss === 0 ? 'right' : `${points(Math.abs(miss))} too ${miss > 0 ? 'low' : 'high'}`;
}

/** The title of a chart or table with nothing in it. */
export const NO_SCORES = 'No names scored yet';

/** The finding of the tenths chart. `outcome` is what the names did: "reached the market". */
export function tenthsTitle({ tenths }: Pick<OddsPeriod, 'tenths'>, outcome: string): string {
  const [worst, best] = [tenths[0], tenths.at(-1)];
  if (!worst || !best) return NO_SCORES;
  return `${wholePercent(best.observed)}% of the tenth with the best odds ${outcome}, and ${wholePercent(worst.observed)}% of the tenth with the worst`;
}

/** "5% less error than", "about the same error as": no difference when the range holds 0 or the percent rounds to it. */
export function errorAgainst({ gain, range: [low, high] }: Pick<OddsComparison, 'gain' | 'range'>): string {
  const percent = wholePercent(Math.abs(gain));
  if (percent === 0 || (low <= 0 && high >= 0)) return 'about the same error as';
  return `${percent}% ${gain > 0 ? 'less' : 'more'} error than`;
}

export function errorTitle({ against: { average, productType } }: Pick<OddsPeriod, 'against'>): string {
  return `The odds made ${errorAgainst(average)} the plain average, and ${errorAgainst(productType)} the average by product type`;
}

/** Quoting an average would have done as well or better, to the whole percent. */
export const noBetter = ({ gainOnAverage, gainOnProductType }: OddsGroup) => Math.min(wholePercent(gainOnAverage), wholePercent(gainOnProductType)) <= 0;

/** How many product types a table lists for missing by most. */
export const LARGEST_MISSES = 5;

/** The groups that miss by most, and every one an average does as well for; the largest miss first. */
export function weakGroups(groups: readonly OddsGroup[]): OddsGroup[] {
  const byMiss = groups.toSorted((a, b) => Math.abs(b.observed - b.forecast) - Math.abs(a.observed - a.forecast));
  return byMiss.filter((group, i) => i < LARGEST_MISSES || noBetter(group));
}

/** The finding of a "Where it fails" table. `subject` is what was forecast: "Launch". */
export function weakTitle(subject: string, groups: readonly OddsGroup[]): string {
  const [furthest] = weakGroups(groups);
  if (!furthest) return NO_SCORES;
  const level = groups.filter(noBetter).length;
  const label = furthest.label.charAt(0).toLowerCase() + furthest.label.slice(1);
  return `${subject}: no better than an average for ${level} of ${groups.length} product types, and furthest off for ${label}`;
}
