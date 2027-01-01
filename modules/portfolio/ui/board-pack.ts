import { byRecorded, openGateActions, gateAsk, type GateReviewRecord } from '@/modules/gates/model';
import { decisionText, handoffText, reviewSheetPath } from '@/modules/gates/ui/gate-review-meta';
import { itemText } from '@/modules/gates/ui/SignalList';
import type { useGateAgenda } from '@/modules/gates/ui/use-gate-monitor';
import { isActiveProject, type PrismProject } from '@/modules/projects/model';
import { formatCurrencyShort, formatDate, NO_VALUE } from '@/shared/lib/format-utils';
import { staffingSchedule, type CapacityPlan } from '@/modules/portfolio/model/capacity';
import { generatePortfolioKpis } from '@/modules/portfolio/model/portfolio-analytics';
import { proposalLine, sourceLine } from './meeting-evidence';
import { ecvCoverage, ecvWarnings } from './PortfolioKpiCards';

interface Inputs {
  name: string;
  projects: PrismProject[];
  reviews: GateReviewRecord[];
  today: string;
  day: string;
  plan: CapacityPlan | undefined;
  flagged: ReturnType<typeof useGateAgenda>['flagged'];
  excluded: ReadonlySet<string>;
}

export interface BoardRow {
  title: string;
  context: string;
  value: string;
  href?: string;
}

export interface BoardGroup {
  title: string;
  caption: string;
  rows: BoardRow[];
}

function totals(projects: PrismProject[], plan: CapacityPlan | undefined) {
  const kpis = generatePortfolioKpis(projects, []);
  const clashes = plan?.assignments.length ? staffingSchedule(plan, projects).clashes : null;
  return {
    value: kpis.valuedProjects ? formatCurrencyShort(kpis.totalPipelineValue) : NO_VALUE,
    coverage: ecvCoverage(kpis) + ecvWarnings(kpis),
    count: String(kpis.activeProjects), clashes,
  };
}

/** One edition for the accessible screen, printout and editable presentation. */
export function boardPack({ name, projects, reviews, plan, today, day, excluded, flagged }: Inputs) {
  const live = totals(projects, plan);
  const actions = openGateActions(projects, reviews, today);
  const selected = projects.filter(p => isActiveProject(p) && excluded.has(p.id));
  const groups: BoardGroup[] = [];
  const byId = new Map(projects.map(project => [project.id, project]));
  const metrics = [
    { label: 'Open projects', value: live.count },
    { label: 'Pipeline ECV', value: live.value },
    { label: 'Staffing clashes', value: live.clashes ? String(live.clashes.length) : NO_VALUE },
    { label: 'Open actions', value: String(actions.length) },
  ];
  if (flagged.length) {
    groups.push({
      title: 'Gate agenda', caption: 'Funding requested to the next gate or launch · First reason for review',
      rows: flagged.map(({project, gate, signals}) => {
        const ask = gateAsk(project, gate, today);
        const reason = signals[0]?.kind === 'ps-drop' ? 'Review the PRISM estimate on the gate sheet' : signals[0] && itemText(signals[0]);
        return {
          title: project.name, context: ['Gate ' + gate, project.lead, reason, ask && ask.money === null && 'Incomplete costs'].filter(Boolean).join(' · '),
          value: ask?.money == null ? NO_VALUE : formatCurrencyShort(ask.money),
          href: '/pipeline/' + encodeURIComponent(project.id) + '/one-pager',
        };
      }),
    });
  }
  const latest = new Map(reviews.toSorted(byRecorded).map(review => [review.projectId, review.id]));
  const proposals: BoardRow[] = [];
  const checks: BoardRow[] = [];
  for (const project of projects) {
    if (!isActiveProject(project)) continue;
    const proposal = proposalLine(project, latest.get(project.id) ?? null, today);
    const source = sourceLine(project);
    if (proposal) proposals.push({ title: project.name, ...proposal });
    if (source?.needsReview) checks.push({ title: project.name, ...source });
  }
  if (proposals.length) groups.push({
    title: 'Proposal reviews', caption: 'Current proposals only. Funding requires a separate gate decision.', rows: proposals,
  });
  if (checks.length) groups.push({
    title: 'Imported inputs', caption: 'Open projects with changed or unconfirmed values since import', rows: checks,
  });
  if (selected.length) {
    const without = totals(projects.filter(project => !excluded.has(project.id)), plan);
    const line = (title: string, reading: typeof live) => ({
      title, context: reading.coverage + (reading.clashes ? ' · Staffing clashes ' + reading.clashes.length : ''), value: reading.value,
    });
    groups.push({ title: 'What if', caption: 'Pipeline ECV · Comparison only. Funding and bookings are unchanged.',
      rows: [line('Current portfolio', live), line('Without selection', without),
        ...selected.map(project => ({ title: project.name, context: project.lead || NO_VALUE, value: 'Excluded' }))] });
  }
  if (live.clashes?.length) {
    groups.push({ title: 'Staffing clashes', caption: 'One row per person and week over booked capacity',
      rows: live.clashes.map(({person, monday, assignments, short, needed}) => ({
        title: person.name + ' · ' + formatDate(monday),
        context: needed + ' h needed · ' + person.availableHours + ' h available · ' + assignments.map(a => a.project?.name).join(', '),
        value: short + ' h short', href: '/capacity#staffing-clashes',
      })) });
  }
  const decisions = reviews.filter(review => review.reviewDate === day).toSorted(byRecorded);
  if (decisions.length) {
    groups.push({ title: 'Decisions', caption: 'Recorded across the portfolio on ' + formatDate(day),
      rows: decisions.map(review => {
        const project = byId.get(review.projectId);
        return {
          title: review.snapshot?.projectHeader?.name || project?.name || 'Unavailable project',
          context: ['Gate ' + review.gateNumber, review.decidedBy, review.rationale, review.minutesSummary,
            handoffText(review), ...(review.conditions ?? []).map(c => c.text + ' · ' + c.owner + ' · ' + formatDate(c.dueDate)),
            review.nextGateDate && 'Next gate ' + formatDate(review.nextGateDate)].filter(Boolean).join(' · '),
          value: decisionText(review),
          ...(project && { href: reviewSheetPath(project.id, review.id) }),
        };
      }),
    });
  }
  if (actions.length) {
    groups.push({ title: 'Open actions', caption: 'Conditions and Hold reviews still open today across all review dates',
      rows: actions.map(action => ({
        title: action.project.name,
        context: [action.owner || 'Owner not recorded', action.task || 'Reopening test not recorded', action.milestone,
          action.due && formatDate(action.due)].filter(Boolean).join(' · '),
        value: action.status, href: reviewSheetPath(action.project.id, action.review.id),
      })) });
  }
  const coverage = [live.coverage, !live.clashes && 'No staffing assignments'].filter(Boolean).join(' · ');
  return { name, today, day, metrics, coverage, groups, decisions: decisions.length };
}
export type BoardPackData = ReturnType<typeof boardPack>;
