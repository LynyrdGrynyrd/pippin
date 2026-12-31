import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { useStore } from '@/composition/store';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { capturePortfolio, snapshotSummary } from '@/modules/portfolio/model/portfolio-snapshot';
import { WorkspaceSetup } from '../workspace-setup';

const project = makeProject({ name: 'Project One' });
const snapshot = capturePortfolio([project], 'Board', 'snapshot', '2026-12-01T10:00:00.000Z');
const portfolio = { ...MATERIALS_SET.portfolio, snapshots: [snapshot] };

describe('Workspace setup', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00') });
    useStore.setState({ prismProjects: [project], prismPortfolio: portfolio, isHydrated: true, isGateReviewsHydrated: true, loadFailures: [] });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    useStore.setState(useStore.getInitialState());
  });

  it('excludes sample records and closed projects, with no implied progress from a sample capture', async () => {
    const { projects } = MATERIALS_SET;
    const sample = capturePortfolio(projects, 'Sample', 'old', snapshot.capturedAt);
    useStore.setState({
      prismProjects: [...projects, makeProject({ status: 'killed' })],
      prismPortfolio: { ...portfolio, snapshots: [sample] },
    });
    const { container } = render(<WorkspaceSetup team={false} />);
    const setup = screen.getByRole('region', { name: 'Workspace setup' });
    expect(setup).toHaveTextContent('11 sample projects excluded');
    expect(setup).toHaveTextContent('0 of 6 complete');
    expect(screen.getByRole('link', { name: 'Add projects' })).toHaveAttribute('href', '/pipeline');
    expect(screen.getByRole('button', { name: 'Export backup' })).toBeVisible();
    expect(screen.queryByText('Manage roles and invites')).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
    act(() => useStore.setState({ prismProjects: [...projects, project] }));
    expect(setup).toHaveTextContent('3 of 6 complete');
    expect(setup).toHaveTextContent('0 of 1 open projects in the latest snapshot');
  });

  it('counts only current bookings on open projects and actual gate decisions, including a Hold', () => {
    const plan = portfolio.settings.capacityPlan!;
    useStore.setState({
      prismPortfolio: { ...portfolio, settings: { ...portfolio.settings,
        capacityPlan: { ...plan, assignments: [{ ...plan.assignments[0]!, monday: '2026-12-21', weeks: 1, projectId: project.id }] },
      } },
      gateReviews: [{
        id: 'hold', projectId: project.id, gateNumber: 4, reviewDate: '2026-12-20', decision: 'hold',
        createdAt: '2026-12-20T12:00:00.000Z', updatedAt: '2026-12-20T12:00:00.000Z',
        attendees: [], deliverables: [], rationale: 'Supply', mustMeet: [], shouldMeet: [],
      }],
    });
    const { rerender } = render(<WorkspaceSetup team={false} />);
    expect(screen.getByText('6 of 6 complete')).toBeVisible();
    expect(screen.getByText(/1 decision · 0 approvals/)).toBeVisible();
    vi.setSystemTime(new Date('2026-12-28T12:00:00'));
    rerender(<WorkspaceSetup team={false} />);
    expect(screen.getByText('5 of 6 complete')).toBeVisible();
    act(() => useStore.setState({ loadFailures: ['gateReviews'] }));
    expect(screen.queryByText(/1 decision/)).toBeNull();
    expect(screen.getByText(/Decision history unavailable/)).toBeVisible();
  });

  it('links to real gaps, with no credit for a blank cost, missing lead or provisional chance', () => {
    const financials = { ...project.financials, devCost: 0 };
    useStore.setState({ prismProjects: [{ ...project, lead: '  ', financials }] });
    render(<WorkspaceSetup team={false} />);
    expect(screen.getByText('2 of 6 complete')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Assign lead' })).toHaveAttribute('href', '/pipeline/proj-1?edit=lead');
    expect(screen.getByRole('link', { name: 'Review estimates' })).toHaveAttribute('href', '/pipeline/proj-1/financials');
    expect(screen.getByText(/Development cost not entered/)).toBeVisible();
    act(() => useStore.setState({ prismProjects: [{ ...project, financials: { ...project.financials, probabilityCommercialSuccess: 0.5 } }] }));
    expect(screen.getByText('3 of 6 complete')).toBeVisible();
    expect(screen.getByText(/Unconfirmed 50%/)).toBeVisible();
    act(() => useStore.setState({ prismProjects: [{ ...project, trackType: 'ai-adoption', processVariant: 'rapid' }] }));
    expect(screen.getByText('3 of 5 complete')).toBeVisible();
    expect(screen.getByRole('list', { name: 'Setup steps' })).toHaveTextContent('No open projects require an ECV');
  });

  it('checks a team snapshot against actual IDs and keeps the administration panel director-only', async () => {
    const readSnapshot = vi.fn().mockResolvedValue(snapshot);
    useStore.setState({
      viewerRole: 'director', readSnapshot,
      prismPortfolio: { ...MATERIALS_SET.portfolio, snapshotIndex: [snapshotSummary(snapshot)] },
    });
    const request = vi.fn(async (url: string) => Response.json(url.endsWith('/members') ?
      [{ id: 'd', role: 'director', name: 'Jo', email: 'jo@example.test', you: true, twoFactorEnabled: true }] :
      [{ id: 'i', role: 'viewer', expiresAt: Date.parse('2026-12-30T00:00:00.000Z') }]));
    vi.stubGlobal('fetch', request);
    const { container } = render(<WorkspaceSetup team />);
    expect(await screen.findByText('4 of 6 complete')).toBeVisible();
    expect(readSnapshot).toHaveBeenCalledWith('snapshot');
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Manage roles and invites' }));
    const members = await screen.findByRole('table', { name: 'Members' });
    expect(members).toHaveTextContent('Jo (you)');
    expect(await screen.findByRole('table', { name: 'Open invites' })).toHaveTextContent('Viewer');
    expect(await axe(container)).toHaveNoViolations();
    act(() => useStore.setState({ viewerRole: 'viewer' }));
    expect(screen.queryByText('Jo (you)')).toBeNull();
    expect(screen.queryByText('Manage roles and invites')).toBeNull();
    expect(screen.getByRole('link', { name: 'Account security' })).toHaveAttribute('href', '/auth/mfa-setup');
    expect(within(screen.getByRole('region', { name: 'Workspace setup' })).queryByText('Assign lead')).toBeNull();
    expect(request).toHaveBeenCalledTimes(2);
  }, 20000);
});
