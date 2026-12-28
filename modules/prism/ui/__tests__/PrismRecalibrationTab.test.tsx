import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { useStore } from '@/composition/store';
import { PrismRecalibrationTab } from '../PrismRecalibrationTab';
import { makeProject } from '@/composition/testing/fixtures/canvas-fixtures';
import type { PrismProject } from '@/modules/projects/model';
import type { PrismEvaluationModel } from '@/modules/projects/model';
import { gateSnapshot } from '@/modules/gates/model';
import type { GateReviewRecord, PostLaunchReview } from '@/modules/gates/model';

function evaluation(mainScores: Record<string, number>): PrismEvaluationModel {
  return {
    id: `eval-${Math.random().toString(36).slice(2, 8)}`,
    projectId: 'p',
    name: 'Latest',
    criteriaVersion: 2,
    mode: 'individual',
    raters: [],
    raterScores: [],
    createdAt: '2024-12-01T00:00:00.000Z',
    updatedAt: '2024-12-01T00:00:00.000Z',
    calculations: {
      mainScores,
      scoredCriteria: 7,
      totalScore: 0,
      ps: 0,
      psModel: 'lookup',
    },
  };
}

function project(id: string, paScore: number): PrismProject {
  const base = makeProject({ gate: 3 });
  return {
    ...base,
    id,
    name: id,
    prismEvaluations: [evaluation({ PA: paScore, MA: 10 - paScore, LMS: 5, LTS: 5, CNL: 5, TF: 5, EF: 5 })],
  };
}

function approval(p: PrismProject): GateReviewRecord {
  const createdAt = '2025-01-01T12:00:00.000Z';
  return {
    id: 'gate-' + p.id, projectId: p.id, gateNumber: 3, reviewDate: '2025-01-01', attendees: [], deliverables: [],
    decision: 'go', rationale: 'Go', mustMeet: [], shouldMeet: [], snapshot: gateSnapshot(p, createdAt), createdAt, updatedAt: createdAt,
  };
}

function review(projectId: string, met: boolean, reviewType: 'initial' | 'final' = 'final'): PostLaunchReview {
  return {
    id: `plr-${projectId}-${reviewType}`,
    projectId,
    reviewType,
    metFinancialObjectives: met,
    reviewedBy: 'Board',
    reviewedAt: '2025-09-01T00:00:00.000Z',
    createdAt: '2025-09-01T00:00:00.000Z',
    updatedAt: '2025-09-01T00:00:00.000Z',
  };
}

/** `count` projects scoring PA high that met their objectives, and `count` scoring it low that did not. */
function polarized(count: number) {
  const projects: PrismProject[] = [];
  const reviews: PostLaunchReview[] = [];
  for (let i = 0; i < count; i++) {
    projects.push(project(`h${i}`, 9), project(`l${i}`, 2));
    reviews.push(review(`h${i}`, true), review(`l${i}`, false));
  }
  useStore.setState({ prismProjects: projects, gateReviews: projects.map(approval), postLaunchReviews: reviews });
}

describe('PrismRecalibrationTab', () => {
  beforeEach(() => {
    useStore.setState({ viewerRole: null, loadFailures: [], prismProjects: [], gateReviews: [], isGateReviewsHydrated: true, postLaunchReviews: [], isPostLaunchReviewsHydrated: true });
  });

  it('opens the existing review form for the right project without choosing a verdict', async () => {
    const user = userEvent.setup();
    const p = { ...project('Cedar', 7), stage: 'post-launch' as const };
    useStore.setState({ prismProjects: [p], postLaunchReviews: [review(p.id, false, 'initial')] });
    render(<PrismRecalibrationTab />);
    await user.click(screen.getByText('Awaiting a Final review · 1'));
    expect(screen.getByText('Initial review recorded')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Record review for Cedar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Post-Launch Review' });
    expect(within(dialog).getByText('Cedar')).toBeInTheDocument();
    expect(within(dialog).queryAllByRole('radio', { checked: true })).toHaveLength(0);
  });

  it('links to outstanding projects without offering an evaluator a write', async () => {
    useStore.setState({ viewerRole: 'evaluator', prismProjects: [{ ...project('Birch', 7), stage: 'post-launch' }] });
    render(<PrismRecalibrationTab />);
    await userEvent.click(screen.getByText('Awaiting a Final review · 1'));
    expect(screen.getByRole('link', { name: 'Birch' })).toHaveAttribute('href', '/pipeline/Birch');
    expect(screen.queryByRole('button', { name: /Record review/ })).not.toBeInTheDocument();
  });

  it('never offers a duplicate review from an incomplete read', () => {
    useStore.setState({ loadFailures: ['postLaunchReviews'], prismProjects: [{ ...project('Pine', 7), stage: 'post-launch' }] });
    render(<PrismRecalibrationTab />);
    expect(screen.getByRole('status')).toHaveTextContent('History unavailable');
    expect(screen.queryByText(/Awaiting a Final review/)).not.toBeInTheDocument();
  });

  it('shows tested counts, suppresses small-year scores and resets the comparison when the gate changes', async () => {
    const projects = Array.from({ length: 61 }, (_, i) => project('Project ' + i, 7));
    const gateReviews = projects.map((p, i) => {
      const day = (i < 30 ? '2021' : i < 60 ? '2022' : '2023') + '-01-01';
      return { ...approval(p), reviewDate: day, createdAt: day, updatedAt: day, snapshot: gateSnapshot(p, day) };
    });
    const postLaunchReviews = projects.map((p, i) => {
      const day = i < 30 ? '2021-06-01' : '2024-06-01';
      return { ...review(p.id, i < 15), reviewedAt: day, createdAt: day, updatedAt: day };
    });
    useStore.setState({ prismProjects: projects, gateReviews, postLaunchReviews });
    const { container } = render(<PrismRecalibrationTab />);
    const table = screen.getByRole('table', { name: 'Forecasts by approval year' });
    const scores = (year: string) => within(table).getByRole('rowheader', { name: year }).closest('tr')!;
    expect(scores('2022')).toHaveTextContent('0.360');
    expect(scores('2022')).toHaveTextContent('0.250');
    expect(scores('2023')).toHaveTextContent('1 of 1');
    expect(scores('2023')).not.toHaveTextContent('0.360');
    expect(screen.getByText(/30 with too little earlier history/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Approval gate' }), '4');
    expect(screen.queryByRole('table', { name: 'Forecasts by approval year' })).not.toBeInTheDocument();
    expect(screen.getByText(/61 unmatched/)).toBeInTheDocument();
  });

  it('says in one line that it is a Pippin convention', () => {
    render(<PrismRecalibrationTab />);
    expect(screen.getByText('Pippin convention, not a Cooper method.')).toBeInTheDocument();
    expect(screen.queryByText(/Cooper has not published/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Each criterion needs/i)).not.toBeInTheDocument();
  });

  // Handoff block 5: an Initial review, months before the outcome, resolves nothing.
  it('counts projects with a Final post-launch review, not an Initial one', () => {
    useStore.setState({
      prismProjects: [project('a', 9), project('b', 2)],
      gateReviews: [approval(project('a', 9)), approval(project('b', 2))],
      postLaunchReviews: [review('a', true), review('b', false, 'initial')],
    });
    render(<PrismRecalibrationTab />);
    expect(screen.getByText(/Reviewed projects: 1/)).toBeInTheDocument();
  });

  it('says when no project has a Final review yet', () => {
    useStore.setState({ prismProjects: [project('a', 9)], postLaunchReviews: [review('a', true, 'initial')] });
    render(<PrismRecalibrationTab />);
    expect(screen.getByText('No project has a Final post-launch review yet.')).toBeInTheDocument();
    expect(screen.queryByText(/Review evidence/)).not.toBeInTheDocument();
    expect(screen.queryByText(/0 of 0/)).not.toBeInTheDocument();
  });

  // Owner default A5: counts, not a green "High" on a difference that small samples cannot carry.
  it('shows the counts and no suggestion below 10 projects a bucket, and no confidence badge', () => {
    polarized(9);
    render(<PrismRecalibrationTab />);

    expect(screen.getAllByText('n=18: 9 of 9 high met, 0 of 9 low met').length).toBeGreaterThan(0);
    expect(screen.queryByLabelText(/Suggested (increase|decrease)/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Confidence/i })).not.toBeInTheDocument();
    for (const label of ['High', 'Med', 'Low']) expect(screen.queryByText(label)).not.toBeInTheDocument();
  });

  // Review of PR 2: the counts were stated as fact before the reviews had loaded.
  it('states no count until the post-launch reviews have loaded', () => {
    useStore.setState({ isPostLaunchReviewsHydrated: false, loadPostLaunchReviews: vi.fn(() => new Promise<void>(() => {})) });
    render(<PrismRecalibrationTab />);
    expect(screen.queryByText(/Reviewed projects/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No project has a Final/)).not.toBeInTheDocument();
  });

  it('says when Final reviews exist but no reviewed project has a complete scorecard', () => {
    const unscored = { ...project('a', 9), prismEvaluations: [] };
    useStore.setState({ prismProjects: [unscored], postLaunchReviews: [review('a', true)] });
    render(<PrismRecalibrationTab />);
    expect(screen.getByText('No matching approval has a complete PRISM scorecard with the current criteria.')).toBeInTheDocument();
  });

  it('loads the post-launch reviews when they are not loaded yet', () => {
    const loadPostLaunchReviews = vi.fn(async () => {});
    useStore.setState({ isHydrated: true, isPostLaunchReviewsHydrated: false, loadPostLaunchReviews });
    render(<PrismRecalibrationTab />);
    expect(loadPostLaunchReviews).toHaveBeenCalled();
  });

  describe('table layout', () => {
    function withSuggestions() {
      polarized(10);
      return render(<PrismRecalibrationTab />);
    }

    it('renders the per-criterion table with its columns', () => {
      withSuggestions();
      for (const name of [/Criterion/i, /Current/i, /Suggested/i, /Predictive/i, /Sample/i]) {
        expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
      }
      expect(screen.getAllByText(/Product Advantage/).length).toBeGreaterThan(0);
    });

    it('titles the suggestions as a section, in the one heading rhythm', () => {
      withSuggestions();
      expect(screen.getByRole('heading', { level: 2, name: 'Per-criterion suggestions' })).toBeInTheDocument();
    });

    it('scrolls the table in a region the keyboard can reach', async () => {
      const { container } = withSuggestions();
      const region = screen.getByRole('region', { name: 'Per-criterion suggestions' });
      expect(region).toHaveAttribute('tabindex', '0');
      expect(region).toHaveClass('overflow-auto', 'focus-visible:ring-2');
      expect(region).toContainElement(screen.getByRole('table'));
      expect(await axe(container)).toHaveNoViolations();
    });

    it('lines the table up with the card title', () => {
      withSuggestions();
      expect(screen.getByRole('columnheader', { name: /Criterion/i })).toHaveClass('pl-6');
      expect(screen.getAllByRole('cell')[0]).toHaveClass('pl-6');
    });

    it('shows direction icon "Suggested increase" when suggested > current', () => {
      withSuggestions();
      expect(screen.getByLabelText(/Suggested increase/i)).toBeInTheDocument();
    });
  });
});
