import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { axe } from 'vitest-axe';
import 'vitest-axe/extend-expect';

const state = vi.hoisted(() => ({
  prismPortfolio: { id: 'demo-portfolio-materials' } as { id: string } | null,
  prismProjects: [{ id: 'proj-hffr-pa6' }] as { id: string; status?: string }[],
  portfolioSettings: {},
  welcomeDismissed: false,
  dismissWelcome: vi.fn(),
  viewerRole: null as 'director' | 'evaluator' | 'viewer' | null,
}));

vi.mock('@/composition/store', () => ({
  useStore: (selector: (s: typeof state) => unknown) => selector(state),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { DemoDataBanner } from '../DemoDataBanner';

const NOTICE = 'Your data stays in this browser. Export JSON to keep a copy.';

describe('DemoDataBanner, the first-visit strip', () => {
  beforeEach(() => {
    state.prismPortfolio = { id: 'demo-portfolio-materials' };
    state.prismProjects = [{ id: 'proj-hffr-pa6' }];
    state.welcomeDismissed = false;
    state.dismissWelcome.mockReset();
    state.viewerRole = null;
  });

  it.each([
    ['demo-portfolio-materials', 'proj-hffr-pa6', 'Sample data: Specialty Materials.'],
    ['demo-portfolio-cooper-2025', 'proj-robo-picker', 'Sample data: Cooper Case Studies.'],
  ])('names the sample set for %s', (portfolioId, projectId, message) => {
    state.prismPortfolio = { id: portfolioId };
    state.prismProjects = [{ id: projectId }];
    render(<DemoDataBanner />);
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it('over sample data, one status region holds the tour, the case study and the data actions', () => {
    render(<DemoDataBanner />);
    const strip = screen.getByRole('status');
    expect(screen.getAllByRole('status')).toHaveLength(1);
    // Numbers from a company the visitor has never heard of: the strip says whose they are.
    expect(within(strip).getByText('Changes stay in this browser.')).toBeInTheDocument();
    const review = within(strip).getByRole('link', { name: 'Review portfolio' });
    expect(review).toHaveAttribute('href', '/portfolio/review');
    expect(strip.querySelector('a,button')).toBe(review);
    for (const name of ['Take a Tour', 'Start Fresh', 'Import', 'Dismiss']) {
      expect(within(strip).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(within(strip).getByRole('link', { name: 'Case Study' })).toHaveAttribute('href', '/case-study');
    // The name starts with the visible label and says what the template is for.
    expect(within(strip).getByRole('link', { name: 'Template for CSV import' })).toHaveAttribute('href', '/pippin-import-template.csv');
    expect(screen.queryByText('Explore Demo Data')).not.toBeInTheDocument();
    expect(strip).toHaveClass('print:hidden');
  });

  // An import over sample data kept the sample portfolio's id, so the strip went on naming the sample.
  it('shows nothing over their own projects in what began as a sample', () => {
    state.prismProjects = [{ id: 'my-project' }];
    const { container } = render(<DemoDataBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('distinguishes projects added alongside the sample before offering Start Fresh', () => {
    state.prismProjects = [{ id: 'proj-hffr-pa6' }, { id: 'imported' }, { id: 'my-project' }];
    render(<DemoDataBanner />);
    const strip = screen.getByRole('status');
    expect(strip).toHaveTextContent('1 of 3 projects came from the Specialty Materials sample.');
    expect(strip).toHaveTextContent('Start Fresh removes all projects and edits from this browser.');
    expect(strip).not.toHaveTextContent('A made-up company');
    expect(within(strip).getByRole('button', { name: 'Start Fresh' })).toBeInTheDocument();
  });

  it('names the sample in a mixed team portfolio without offering a viewer a reset', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTH_ENABLED', 'true');
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    state.viewerRole = 'viewer';
    state.prismPortfolio = { id: 'demo-portfolio-cooper-2025' };
    state.prismProjects = [{ id: 'proj-robo-picker' }, { id: 'my-project' }];
    render(<DemoDataBanner />);
    const strip = screen.getByRole('status');
    expect(strip).toHaveTextContent('1 of 2 projects came from the Cooper Case Studies sample.');
    expect(strip).toHaveTextContent('Your team shares this data on the server.');
    expect(strip).not.toHaveTextContent(/Start Fresh|this browser/);
  });

  it('over an empty portfolio, it offers sample data, an import and a first project instead', () => {
    state.prismPortfolio = { id: 'my-portfolio' };
    state.prismProjects = [];
    render(<DemoDataBanner />);
    const strip = screen.getByRole('status');
    expect(within(strip).getByText('No projects yet.')).toBeInTheDocument();
    expect(within(strip).getByText(NOTICE)).toBeInTheDocument();
    expect(within(strip).getByRole('link', { name: 'Review gate files' })).toHaveAttribute('href', '/migration');
    for (const name of ['Load Sample Data', 'Import', 'Add Project']) {
      expect(within(strip).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(within(strip).getByRole('link', { name: 'Template for CSV import' })).toBeInTheDocument();
    expect(within(strip).queryByRole('button', { name: 'Start Fresh' })).not.toBeInTheDocument();
    expect(strip.querySelector('a,button')).toBe(within(strip).getByRole('button', { name: 'Add Project' }));
    expect(within(strip).queryByRole('button', { name: 'Take a Tour' })).toBeNull();
    expect(within(strip).queryByRole('button', { name: 'Dismiss' })).toBeNull();
    expect(within(strip).getByRole('link', { name: 'Case Study' })).toHaveAttribute('href', '/case-study');
  });

  it.each(['viewer', 'evaluator'] as const)('offers an empty team %s the case study without unavailable actions', (role) => {
    vi.stubEnv('NEXT_PUBLIC_AUTH_ENABLED', 'true');
    state.viewerRole = role;
    state.prismProjects = [];
    render(<DemoDataBanner />);
    const strip = within(screen.getByRole('status'));
    expect(strip.getByText(/Your team shares this data on the server/)).toBeVisible();
    expect(strip.queryByText(/this browser/)).toBeNull();
    expect(strip.getByRole('link', { name: 'Case Study' })).toBeInTheDocument();
    expect(strip.queryAllByRole('button')).toHaveLength(0);
    expect(strip.queryByRole('link', { name: 'Review gate files' })).toBeNull();
  });

  it('omits the tour when the remaining sample projects are all closed', () => {
    state.prismProjects = [{ id: 'proj-hffr-pa6', status: 'completed' }];
    render(<DemoDataBanner />);
    expect(screen.queryByRole('button', { name: 'Take a Tour' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Review portfolio' })).toBeVisible();
  });

  it('over sample data, a viewer gets the tour and the case study but none of the data actions', () => {
    state.viewerRole = 'viewer';
    render(<DemoDataBanner />);
    const strip = screen.getByRole('status');
    expect(within(strip).getByRole('button', { name: 'Take a Tour' })).toBeInTheDocument();
    expect(within(strip).getByRole('link', { name: 'Case Study' })).toBeInTheDocument();
    for (const name of ['Start Fresh', 'Import']) {
      expect(within(strip).queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(within(strip).queryByRole('link', { name: 'Template for CSV import' })).not.toBeInTheDocument();
  });

  it('shows nothing over the visitor’s own data', () => {
    state.prismPortfolio = { id: 'my-portfolio' };
    const { container } = render(<DemoDataBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows nothing once dismissed', () => {
    state.welcomeDismissed = true;
    const { container } = render(<DemoDataBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  // Once dismissed, an empty portfolio had no way to load sample data or add a project.
  it('still offers sample data and a first project over an empty portfolio once dismissed, with no Dismiss', () => {
    state.welcomeDismissed = true;
    state.prismPortfolio = { id: 'my-portfolio' };
    state.prismProjects = [];
    render(<DemoDataBanner />);
    const strip = screen.getByRole('status');
    for (const name of ['Load Sample Data', 'Add Project']) {
      expect(within(strip).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(within(strip).queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
  });

  // Dismiss hit-tested at 28 px where the other icon buttons take 44.
  it('gives Dismiss the same enlarged hit area as the dialog Close button', () => {
    render(<DemoDataBanner />);
    expect(screen.getByRole('button', { name: 'Dismiss' })).toHaveClass("after:absolute", "after:-inset-2", "after:content-['']");
  });

  it('Dismiss stores the choice and hands focus to the page heading', async () => {
    const user = userEvent.setup();
    render(
      <>
        <h1>Portfolio Dashboard</h1>
        <DemoDataBanner />
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(state.dismissWelcome).toHaveBeenCalledOnce();
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('in DB mode says the data is the team\'s, on the server, not this browser\'s', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTH_ENABLED', 'true');
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    render(<DemoDataBanner />);
    const strip = screen.getByRole('status');
    expect(within(strip).getByText('Your team shares this data on the server. Export JSON to keep a copy.')).toBeInTheDocument();
    expect(within(strip).queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it.each([
    ['sample data', 'demo-portfolio-materials', [{ id: 'proj-hffr-pa6' }]],
    ['sample and other projects', 'demo-portfolio-materials', [{ id: 'proj-hffr-pa6' }, { id: 'my-project' }]],
    ['an empty portfolio', 'my-portfolio', []],
  ])('passes axe over %s', async (_label, portfolioId, projects) => {
    state.prismPortfolio = { id: portfolioId };
    state.prismProjects = projects;
    const { container } = render(<DemoDataBanner />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
