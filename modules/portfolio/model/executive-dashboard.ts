import { comparePortfolios } from './portfolio-snapshot';
import type { PortfolioView } from './prism-portfolio';
import type { PortfolioSnapshot, SnapshotSummary } from './snapshot-schema';

/** Team portfolios carry an index. Only fetch the rows for the latest capture. */
export function latestSnapshot(portfolio: Pick<PortfolioView, 'snapshots' | 'snapshotIndex'> | null) {
  const history: (PortfolioSnapshot | SnapshotSummary)[] = portfolio?.snapshotIndex ?? portfolio?.snapshots ?? [];
  return history.reduce<PortfolioSnapshot | SnapshotSummary | undefined>((last, item) =>
    !last || Date.parse(item.capturedAt) > Date.parse(last.capturedAt) ? item : last, undefined);
}

/** Value on both dates uses the same projects. Keep other revisions visible even if ECV did not move. */
export function executiveChanges(before: PortfolioSnapshot, live: PortfolioSnapshot) {
  const comparison = comparePortfolios(before, live);
  const paired = comparison.changes.filter(({ comparable }) => comparable);
  const total = (side: 'before' | 'after') =>
    paired.length ? paired.reduce((sum, row) => sum + row[side]!.ecv!, 0) : null;
  const changed = comparison.changes.flatMap((row) => {
    const { before: a, after: b } = row;
    const inputs = a && b ? [...new Set([...Object.keys(a.inputs), ...Object.keys(b.inputs)])]
      .filter((key) => a.inputs[key] !== b.inputs[key]) : [];
    if (a && b && a.name === b.name && a.status === b.status && a.stage === b.stage &&
      a.gate === b.gate && a.ecv === b.ecv && a.remaining === b.remaining && a.unit === b.unit &&
      !inputs.length && !row.revisions.length && a.warnings.length === b.warnings.length &&
      a.warnings.every((warning, i) => warning === b.warnings[i])) return [];
    return [{ ...row, inputs }];
  });
  const magnitude = (row: typeof changed[number]) => row.comparable ? Math.abs(row.delta!) : 0;
  return {
    ...comparison,
    changed: changed.sort((a, b) => magnitude(b) - magnitude(a)),
    priorValue: total('before'),
    currentValue: total('after'),
  };
}
