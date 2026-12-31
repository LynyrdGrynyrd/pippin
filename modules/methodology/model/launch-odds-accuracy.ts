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
/** Another model, with what happened to the tenth it gave the worst odds and the tenth it gave the best. */
const RivalSchema = ComparisonSchema.extend({ ends: z.tuple([share, share]) });

/** Names filed in some years and scored together. */
const PeriodSchema = z.strictObject({
  set: z.string(),
  filed: z.array(year).min(1),
  names: count,
  /** Names left out because the office had not decided on them yet. */
  undecided: count.exactOptional(),
  /** Whether the odds keep less error than the averages from their own names however those end. */
  aheadEitherWay: z.boolean().exactOptional(),
  /** The same scores with a name registered without proof of use counted as launched. */
  countingRegistered: z.strictObject({ observed: share, gainOnProductType: z.number().max(1) }).exactOptional(),
  /** The mean of the odds, and the share that got there. */
  forecast: share,
  observed: share,
  /** Cases split off another after filing, scored with the rest: nearly all reach the market, and nobody could know on the filing day. */
  splitOff: z.strictObject({ names: count, observed: share, without: z.strictObject({ forecast: share, observed: share }) }).exactOptional(),
  brier: share,
  /** The share of earlier names that got there, the plain average. */
  plainAverage: share,
  /** Of two names, one that got there and one that did not, how often the first has the higher odds; a tie counts half. */
  rankedRight: share,
  rankedRightByProductType: share,
  against: z.strictObject({
    average: ComparisonSchema,
    productType: ComparisonSchema,
    // The development scores have none of these.
    /** The average by product type of the very names these odds were learned on. */
    sameNames: ComparisonSchema.exactOptional(),
    /** A model of every usable fact in the files, too many to ask for. */
    fuller: RivalSchema.exactOptional(),
    /** A rebuild of an earlier trial, and the same with two facts that the file rewrites after a launch. */
    earlierTrial: RivalSchema.exactOptional(),
    earlierTrialWithFlags: RivalSchema.exactOptional(),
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
  /** The average of all names that the app shows beside the odds: the one they were learned with, not the scorer's. */
  shownAverage: share,
  periods: z.array(PeriodSchema),
  groups: z.strictObject({ productType: z.array(GroupSchema), filedBefore: z.array(GroupSchema), where: z.array(GroupSchema), yearFiled: z.array(GroupSchema) }),
});

/** Names looked up on the web: how many there were, and how many the files say reached the market. */
const LookedUpSchema = z.strictObject({ names: count, launched: count });

const AverageSchema = z.strictObject({ cases: count, rate: share, years: z.tuple([year, year]) });

export const LaunchOddsAccuracySchema = z.strictObject({
  /** `development` until the locked outcomes are scored. */
  status: z.enum(['development', 'final']),
  launch: TargetSchema,
  survival: TargetSchema,
  /** Of all the names filed in some years: the shares allowed, then put to use, then still registered 7.5 years later. */
  steps: z.strictObject({ filed: z.array(year).min(1), names: count, allowed: share, launched: share, stayed: share }),
  /** Scored names looked up on the web by someone who did not know what became of the filing. */
  traced: z.strictObject({ names: count, filed: z.array(year).min(1), onSale: LookedUpSchema, notFound: LookedUpSchema }),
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

/** "in 2016 and 2017", "from 2018 to 2021": what follows "filed". */
export const inYears = (years: readonly number[]) => `${new Set(years).size > 2 ? 'from' : 'in'} ${yearsText(years)}`;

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

export const ENOUGH_NAMES = 500;

const overFive = ({ forecast, observed }: OddsGroup, level = 0) => Math.abs(observed - forecast - level) > 0.05;

/** Off by more than 5 points on 500 names or more, which is more than chance. `level` is the miss of all names together, taken out first. */
export const farOff = (group: OddsGroup, level = 0) => group.names >= ENOUGH_NAMES && overFive(group, level);

/** Off by as much on fewer names, where chance may be all there is to it. */
export const offByFew = (group: OddsGroup) => group.names < ENOUGH_NAMES && overFive(group);

/** The groups that miss by most, every one far off and every one an average does as well for; the largest miss first. */
export function weakGroups(groups: readonly OddsGroup[]): OddsGroup[] {
  const byMiss = groups.toSorted((a, b) => Math.abs(b.observed - b.forecast) - Math.abs(a.observed - a.forecast));
  return byMiss.filter((group, i) => i < LARGEST_MISSES || farOff(group) || noBetter(group));
}

/** How far the odds missed all the names of some groups together, as a share: above 0 they were too low. */
export function overallMiss(groups: readonly OddsGroup[]): number {
  const names = groups.reduce((sum, group) => sum + group.names, 0);
  return names === 0 ? 0 : groups.reduce((sum, { names: n, forecast, observed }) => sum + n * (observed - forecast), 0) / names;
}

/** "For names filed in 2021 the odds were 4 points too high.": the newest year, when it is off by 3 points or more. Null otherwise. */
export function newestYearText(years: readonly OddsGroup[]): string | null {
  const newest = years.at(-1);
  return newest && Math.abs(missOf(newest)) >= 3 ? `For names filed in ${newest.label} the odds were ${missText(newest)}. Rates move, so they need learning again.` : null;
}

/** The finding of a "Where it fails" table. `subject` is what was forecast: "Launch". */
export function weakTitle(subject: string, groups: readonly OddsGroup[]): string {
  const weak = weakGroups(groups);
  // A handful of names can be far off by chance.
  const furthest = weak.find(({ names }) => names >= ENOUGH_NAMES) ?? weak[0];
  if (!furthest) return NO_SCORES;
  const level = groups.filter(noBetter).length;
  const label = furthest.label.charAt(0).toLowerCase() + furthest.label.slice(1);
  const against = level === 0 ? 'better than both averages for every product type' : `no better than an average for ${level} of ${groups.length} product types`;
  return `${subject}: ${against}, and furthest off for ${label}`;
}
