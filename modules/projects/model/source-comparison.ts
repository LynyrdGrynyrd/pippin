import type { PrismProject } from './prism-project';
import { currentInput } from './project-csv';

type Source = NonNullable<PrismProject['financials']['importEvidence']>[number];
type Status = 'same' | 'blank' | 'changed' | 'unavailable';

function compare(field: string, source: string | undefined, current: ReturnType<typeof currentInput>): Status {
  if (current === undefined || !source) return 'unavailable';
  // The file's date order is no longer available after import. Never infer it from a later edit.
  if (field.endsWith('_date') && !/^\d{4}-\d{2}-\d{2}$/.test(source)) return 'unavailable';
  const probability = field.startsWith('prob_');
  const numeric = probability || field.endsWith('_cost') || field === 'payoff_pv' || field === 'gate_number' || field === 'trl';
  if (numeric && (!/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(source) || Number(source) > (probability ? 1 : Number.MAX_SAFE_INTEGER))) {
    return 'unavailable';
  }
  if (current === null || current === '') return 'blank';
  if (typeof current === 'number') {
    const estimate = Number(source);
    // Converting a percentage to a fraction can move one binary digit.
    if (probability && Math.abs(estimate - current) <= Number.EPSILON * Math.max(estimate, current)) return 'same';
    return estimate === current ? 'same' : 'changed';
  }
  // CSV import stores line breaks as LF. Keep the original excerpt intact.
  return source.replace(/\r\n?/g, '\n') === current.replace(/\r\n?/g, '\n') ? 'same' : 'changed';
}

/** Count inputs once, even if several documents supported the choice. Only selected readings can be a baseline. */
export function sourceComparison(project: PrismProject) {
  const grouped = new Map<string, Source[]>();
  for (const source of project.financials.importEvidence ?? []) {
    const existing = grouped.get(source.field);
    if (existing) existing.push(source);
    else grouped.set(source.field, [source]);
  }
  let changed = 0;
  let blank = 0;
  let unavailable = 0;
  const fields = Array.from(grouped, ([field, sources]) => {
    const selected = new Set(sources.filter((s) => s.selected).map((s) => s.value));
    const current = currentInput(project, field);
    const status = compare(field, selected.size === 1 ? selected.values().next().value : undefined, current);
    if (status === 'changed' || status === 'blank') changed++;
    if (status === 'blank') blank++;
    if (status === 'unavailable') unavailable++;
    return { field, sources, current: current === undefined ? undefined : String(current ?? ''), status };
  });
  return { fields, total: fields.length, changed, blank, unavailable };
}
