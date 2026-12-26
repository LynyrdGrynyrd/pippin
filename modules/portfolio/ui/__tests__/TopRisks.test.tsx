import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/canvas-fixtures';
import type { PrismProject, ProjectRisk, RiskLevel } from '@/modules/projects/model';
import { TopRisks } from '../TopRisks';

function risk(id: string, likelihood: RiskLevel, impact: RiskLevel, extra: Partial<ProjectRisk> = {}): ProjectRisk {
  return { id, title: `Risk ${id}`, category: 'technical', likelihood, impact, status: 'open', createdAt: '2026-12-01T00:00:00.000Z', ...extra };
}

function project(id: string, risks: ProjectRisk[], status: PrismProject['status'] = 'active'): PrismProject {
  return { ...makeProject({ gate: 3 }), id, name: `Project ${id}`, status, risks };
}

describe('TopRisks', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T12:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('lists the five most severe open risks of open projects, each linked to its project', () => {
    const projects = [
      project('a', [risk('a1', 'low', 'low'), risk('a2', 'high', 'high', { owner: 'Plant lead', reviewDate: '2026-12-10' }), risk('a3', 'medium', 'medium')]),
      project('b', [risk('b1', 'medium', 'high'), risk('b2', 'low', 'medium'), risk('b3', 'high', 'low')]),
      project('killed', [risk('k1', 'high', 'high')], 'killed'),
    ];
    render(<TopRisks projects={projects} />);

    const items = within(screen.getByRole('list', { name: 'Top risks' })).getAllByRole('listitem');
    expect(items.map((item) => within(item).getByText(/^Risk /).textContent)).toEqual(['Risk a2', 'Risk b1', 'Risk a3', 'Risk b3', 'Risk b2']);
    expect(items[0]).toHaveTextContent('Project a · Owner Plant lead');
    expect(items[0]).toHaveTextContent('Review due Dec 10, 2026');
    expect(within(items[1]!).getByRole('link', { name: 'Project b' })).toHaveAttribute('href', '/pipeline/b');
    expect(screen.getByRole('button', { name: '1 more open risk' })).toBeInTheDocument();
  });

  it('exposes overdue and same-day reviews below the top five without double-counting those already visible', async () => {
    const user = userEvent.setup();
    const top = Array.from({ length: 5 }, (_, i) => risk(`top${i}`, 'high', 'high', { reviewDate: '2026-12-01' }));
    const others = [
      risk('today', 'medium', 'medium', { reviewDate: '2026-12-16' }),
      risk('later', 'medium', 'low', { reviewDate: '2026-12-17' }),
      risk('late', 'low', 'low', { reviewDate: '2026-12-10', owner: 'Team lead' }),
      risk('closed', 'low', 'low', { status: 'closed', reviewDate: '2026-12-01' }),
    ];
    render(<TopRisks projects={[project('a', top), project('b', others)]} />);
    const toggle = screen.getByRole('button', { name: /3 more open risks/, expanded: false });
    expect(toggle).toHaveTextContent('1 overdue');
    expect(toggle).toHaveTextContent('1 due today');
    expect(screen.queryByText('Risk late')).toBeNull();
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const items = within(screen.getByRole('list', { name: 'More open risks' })).getAllByRole('listitem');
    expect(items.map((item) => within(item).getByText(/^Risk /).textContent)).toEqual(['Risk today', 'Risk later', 'Risk late']);
    expect(items[0]).toHaveTextContent('Review due Dec 16, 2026 · Today');
    expect(items[1]).toHaveTextContent('Review Dec 17, 2026');
    expect(items[2]).toHaveTextContent('Review due Dec 10, 2026 · Overdue');
    expect(items[2]).toHaveTextContent('Owner Team lead');
    expect(within(items[2]!).getByRole('link', { name: 'Project b' })).toHaveAttribute('href', '/pipeline/b');
    await user.keyboard(' ');
    expect(screen.queryByText('Risk late')).toBeNull();
    expect(toggle).toHaveFocus();
  });

  it('says so when no risk is open', () => {
    render(<TopRisks projects={[project('a', [risk('a1', 'high', 'high', { status: 'closed' })])]} />);
    expect(screen.getByText('No open risks.')).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    vi.useRealTimers();
    const risks = Array.from({ length: 6 }, (_, i) => risk(String(i), 'high', 'high'));
    const { container } = render(<TopRisks projects={[project('a', risks)]} />);
    await userEvent.setup().click(screen.getByRole('button', { name: '1 more open risk' }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
