/**
 * Flat project table as CSV: one row per project, the import template's columns first, then what
 * Pippin works out from them.
 */

import { enteredCost } from '@/modules/financials/model';
import { missingCosts } from './pi-ranking';
import { currentEvaluation } from './prism-evaluation';
import { isProductProject } from './project-lifecycle';
import { QualificationStageSchema } from './prism-project';
import type { PrismProject } from './prism-project';

// ---------------------------------------------------------------------------
// CSV export helpers
// ---------------------------------------------------------------------------

type Cell = string | number | null | undefined;

/**
 * One CSV cell (RFC 4180). A string that a spreadsheet would read as a formula
 * gets a leading apostrophe, including after trimming whitespace. Numeric cells
 * stay numeric. Quote cells holding a comma, quote or line break.
 */
function csvCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  const str = typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+@＝＋－＠-])/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

/** Join an array of cells into a CSV row. */
export function csvRow(cells: Cell[]): string {
  return cells.map(csvCell).join(',');
}

/** `value` to `digits` decimals, still a number: 322400.00000000023 is 322400. Absent stays absent. */
function rounded(value: number | null | undefined, digits: number): number | undefined {
  return value === null || value === undefined ? undefined : Number(value.toFixed(digits));
}

/** A share (0-1) as a whole percent. */
const percent = (share: number | undefined) => (share === undefined ? undefined : rounded(share * 100, 0));

const list = (values: readonly string[] | undefined) => (values ?? []).join(';');

const trials = (project: PrismProject) => (project.customerQualifications ?? []).flatMap((q) => q.trials);

function furthestQualification(project: PrismProject): string | undefined {
  const order: readonly string[] = QualificationStageSchema.options;
  return (project.customerQualifications ?? []).map((q) => q.stage).toSorted((a, b) => order.indexOf(b) - order.indexOf(a))[0];
}

/** Keep unconfirmed defaults blank so a round trip cannot certify them. */
function chance({ financials }: PrismProject, field: keyof NonNullable<PrismProject['financials']['probabilityEntries']>) {
  return financials[field] === 0.5 && financials.probabilityEntries?.[field] !== 0.5 ? undefined : financials[field];
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

/** The columns of public/pippin-import-template.csv, by its names, so a file goes out, is edited and comes back in. */
const INPUT_FIELDS: readonly [header: string, cell: (project: PrismProject) => Cell, digits?: number][] = [
  ['name', (p) => p.name],
  ['description', (p) => p.description],
  ['stage', (p) => p.stage],
  ['gate_number', (p) => p.gateNumber],
  ['status', (p) => p.status],
  // An AI-adoption project's innovation type is a hidden stored default.
  ['innovation_type', (p) => (isProductProject(p) ? p.innovationType : undefined)],
  ['trl', (p) => p.trl],
  ['sponsor', (p) => p.sponsor],
  ['lead', (p) => p.lead],
  ['payoff_pv', (p) => (p.financials.cashFlows.length === 0 ? undefined : p.financials.pv), 0],
  ['feasibility_cost', (p) => enteredCost(p.financials, 'feasibilityCost'), 2],
  ['development_cost', (p) => enteredCost(p.financials, 'devCost'), 2],
  ['validation_cost', (p) => enteredCost(p.financials, 'validationCost'), 2],
  ['commercialization_cost', (p) => enteredCost(p.financials, 'commercializationCost'), 2],
  ['prob_feasibility', (p) => chance(p, 'probabilityFeasibilitySuccess'), 4],
  ['prob_development', (p) => chance(p, 'probabilityDevelopmentSuccess'), 4],
  ['prob_validation', (p) => chance(p, 'probabilityValidationSuccess'), 4],
  ['prob_commercial_success', (p) => chance(p, 'probabilityCommercialSuccess'), 4],
  ['start_date', (p) => p.startDate],
  ['next_gate_date', (p) => p.nextGateDate],
  ['target_launch_date', (p) => p.targetLaunchDate],
];

/** Source checks need the exact input before CSV rounding. Blank and unknown are distinct. */
export function currentInput(project: PrismProject, field: string) {
  const column = INPUT_FIELDS.find(([name]) => name === field);
  return column ? column[1](project) ?? null : undefined;
}

const INPUTS: readonly [header: string, cell: (project: PrismProject) => Cell][] = INPUT_FIELDS.map(([name, read, digits]) => [
  name,
  (project) => {
    const value = read(project);
    return digits !== undefined && typeof value === 'number' ? rounded(value, digits) : value;
  },
]);

/** The rest, which the import does not read. Numbers have the decimals the screens show. */
const DERIVED: readonly [header: string, cell: (project: PrismProject) => Cell][] = [
  ['ECV', (p) => missingCosts(p) ? undefined : rounded(p.financials.ecv, 0)],
  ['PI', (p) => missingCosts(p) ? undefined : rounded(p.financials.productivityIndex, 2)],
  ['Cost still ahead', (p) => rounded(p.financials.resourcesRemaining, 0)],
  ['Cost still ahead in', (p) => p.financials.resourcesRemainingUnit],
  ['PRISM score', (p) => rounded(currentEvaluation(p)?.calculations.totalScore, 1)],
  ['Ps (PRISM estimate) %', (p) => rounded(currentEvaluation(p)?.calculations.ps, 0)],
  ['Process', (p) => p.processVariant],
  ['Track', (p) => p.trackType],
  ['MRL', (p) => p.mrl],
  ['Scale-up stage', (p) => p.scaleUpStage],
  ['End markets', (p) => list(p.endMarkets)],
  ['Sustainability', (p) => list(p.sustainability)],
  ['LCA', (p) => p.lcaStatus],
  ['Objective ids', (p) => list(p.okrIds)],
  ['Key result ids', (p) => list(p.keyResultIds)],
  ['Customers in qualification', (p) => (p.customerQualifications ?? []).length],
  ['Furthest qualification stage', furthestQualification],
  ['Trials logged', (p) => trials(p).length],
  ['Trials passed', (p) => trials(p).filter((t) => t.result === 'pass').length],
  ['Actual launch date', (p) => p.actualLaunchDate],
  ['Kill reason', (p) => p.killReason],
  // As saved on that day, not chances of success: the import reads neither.
  ['Names like this one: reached the market %', (p) => percent(p.financials.launchReference?.launch)],
  ['Names like this one: still registered 7.5 years later %', (p) => percent(p.financials.launchReference?.survival)],
  ['Names like this one: saved', (p) => p.financials.launchReference?.at],
  ['Tags', (p) => list(p.tags)],
  ['Created', (p) => p.createdAt],
  ['Updated', (p) => p.updatedAt],
];

/** What the export writes for a project under `header`, before quoting; undefined when it has no such column. */
export function exportedCell(project: PrismProject, header: string): string | undefined {
  const column = [...INPUTS, ...DERIVED].find(([name]) => name === header);
  return column && String(column[1](project) ?? '');
}

/** The template's cells that differ between two copies of a project, as the export writes them; without `before`, every cell the new one fills. */
export function changedCells(before: PrismProject | undefined, after: PrismProject): { column: string; from: string; to: string }[] {
  return INPUTS.flatMap(([column, cell]) => {
    const [from, to] = [before ? String(cell(before) ?? '') : '', String(cell(after) ?? '')];
    return from === to ? [] : [{ column, from, to }];
  });
}

/**
 * Every project as a CSV table. `INPUTS` are what a user can edit and import again; the import reads neither
 * the money spent nor `DERIVED`. There is no project id: an update finds a project by its name, and a row with a new
 * name, or any row of an import that replaces, is a new full-process commercial project.
 *
 * Choices are codes ("business-case", "packaging"), dates are ISO, and a list is one cell joined with
 * ";". An unset value is an empty cell; a count is 0. The PRISM score and Ps come from the current
 * evaluation, and are empty until it is complete.
 */
export function exportProjectsToCsv(projects: PrismProject[]): string {
  const columns = [...INPUTS, ...DERIVED];
  return [columns.map(([header]) => header), ...projects.map((project) => columns.map(([, cell]) => cell(project)))].map(csvRow).join('\n');
}
