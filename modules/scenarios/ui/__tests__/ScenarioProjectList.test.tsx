import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { ScenarioProjectList } from '../ScenarioProjectList';

function listWith(ecv: number) {
  const project = makeProject({ name: 'Pigment', financials: { ...makeProject().financials, ecv } });
  render(<ScenarioProjectList activeProjects={[project]} includedIds={[]} onToggle={vi.fn()} onSetAll={vi.fn()} />);
}

describe('ScenarioProjectList', () => {
  it('writes a negative ECV with the sign before the dollar', () => {
    listWith(-807_000);
    expect(screen.getByText('-$807K ECV')).toBeInTheDocument();
  });

  it('writes ECV in the short format the pipeline uses', () => {
    listWith(8_124_537);
    expect(screen.getByText('$8.1M ECV')).toBeInTheDocument();
  });

  it('prints each tick: the checked box keeps its fill on paper', () => {
    render(<ScenarioProjectList activeProjects={[makeProject({ id: 'a', name: 'A' })]} includedIds={['a']} onToggle={vi.fn()} onSetAll={vi.fn()} />);
    const box = screen.getByRole('checkbox', { name: /^A/ });
    expect(box).toBeChecked();
    expect(box).toHaveClass('[print-color-adjust:exact]');
  });

  it('lists an AI-adoption project under AI Adoption, not under its hidden innovation type', () => {
    const tool = { ...makeProject({ id: 'ai', name: 'Copilot' }), trackType: 'ai-adoption' as const, processVariant: 'rapid' as const };
    render(<ScenarioProjectList activeProjects={[makeProject({ name: 'Pigment' }), tool]} includedIds={[]} onToggle={vi.fn()} onSetAll={vi.fn()} />);
    const heading = screen.getByText('AI Adoption');
    expect(heading.nextElementSibling?.textContent).toContain('Copilot');
    expect(heading.nextElementSibling?.textContent).not.toContain('Pigment');
  });

  it('finds a project outside the first thirty and keeps bulk actions scoped to the entire pool', () => {
    const projects = Array.from({ length: 140 }, (_, i) => makeProject({ id: String(i), name: 'Project ' + i }));
    const onSetAll = vi.fn();
    render(<ScenarioProjectList activeProjects={projects} includedIds={['101']} onToggle={vi.fn()} onSetAll={onSetAll} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(30);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a project' }), { target: { value: 'project 10' } });
    expect(screen.getByRole('checkbox', { name: /^Project 101/ })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Selected only' }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(onSetAll).toHaveBeenCalledWith(projects.map((p) => p.id));
  });
});
