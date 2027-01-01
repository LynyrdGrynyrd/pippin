import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { unzipSync, strFromU8 } from 'fflate';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import type { DiscussionEntry } from '@/modules/projects/model';
import { boardPack } from '../board-pack';
import { presentation } from '../board-presentation';

const author = { id: 'local-browser', name: 'Avery' };
const reviewer = { id: 'local-browser', name: 'Kit' };
const request: DiscussionEntry = {
  id: 'ask 1', gate: 4, after: null, author, at: '2026-07-01T12:00:00.000Z',
  action: { kind: 'request', text: 'Private proposal terms', to: reviewer, due: '2026-07-09' },
};
const answer: DiscussionEntry = {
  ...request, id: 'answer', author: reviewer, action: { kind: 'approve', requestId: request.id, text: 'Private response' },
};
const source = {
  field: 'development_cost', label: 'Development cost', file: 'Private forecast.xlsx', location: 'Budget!C4',
  selected: true, raw: 'Private draft', value: '800000',
};
const project = makeProject({ id: 'demo sample', gateDiscussion: [request] });
project.financials.importEvidence = [source, { ...source, selected: false, value: '600000' }];
const today = '2026-07-10';
const input = { name: 'Demo', today, day: '2026-06-01', projects: [project], reviews: [], plan: undefined, flagged: [], excluded: new Set<string>() };
const rows = (entries: DiscussionEntry[]) => boardPack({ ...input, projects: [{ ...project, gateDiscussion: entries }] })
  .groups.find(g => g.title === 'Proposal reviews')?.rows;

describe('Meeting evidence', () => {
  it('reports the current proposal, marks a local reviewer unverified and omits private text from slides and notes', async () => {
    const pack = boardPack(input);
    expect(rows([request])).toMatchObject([{
      value: 'Review overdue', context: expect.stringMatching(/Kit.*unverified/i),
      href: '/pipeline/demo%20sample#discussion-ask%201',
    }]);
    expect(pack.groups.find(group => group.title === 'Imported inputs')?.rows).toMatchObject([
      { value: '1 changed', href: '/migration#sources-demo%20sample' },
    ]);
    const files = unzipSync(new Uint8Array(await presentation(pack)));
    const xml = Object.entries(files).filter(([path]) => path.endsWith('.xml')).map(([, bytes]) => strFromU8(bytes)).join('');
    expect(xml).toContain('Review overdue');
    expect(xml).toContain('1 changed');
    expect(xml).not.toMatch(/Private (proposal|forecast|draft|response)/);
  });

  it('follows revisions and ignores imported, earlier and closed proposals, including at the same gate', () => {
    expect(rows([request, answer])?.[0]?.value).toBe('Proposal approved');
    expect(rows([request, { ...answer, action: { kind: 'changes', requestId: request.id, text: 'Check' } }])?.[0]?.value).toBe('Changes requested');
    expect(rows([request, answer, { ...request, id: 'new' }])?.[0]?.value).toBe('Review overdue');
    expect(rows([{ ...request, imported: true }, { ...answer, imported: true }])).toBeUndefined();
    expect(rows([{ ...request, gate: 3 }])).toBeUndefined();
    const last = { ...MATERIALS_SET.gateReviews[0]!, projectId: project.id, gateNumber: 4 as const };
    const closed = boardPack({ ...input, reviews: [last] });
    expect(closed.groups.some(group => group.title === 'Proposal reviews')).toBe(false);
  });

  it('separates a due-today proposal from an overdue one and keeps a matching source out of the board exceptions', async () => {
    const { MeetingEvidence } = await import('../MeetingEvidence');
    const matched = { ...project, financials: { ...project.financials, devCost: 800000 } };
    expect(boardPack({ ...input, projects: [matched] }).groups.some(g => g.title === 'Imported inputs')).toBe(false);
    const { container } = render(<MeetingEvidence project={matched} previous={null} today="2026-07-09" />);
    expect(screen.getByText('Awaiting review')).toBeVisible();
    expect(screen.getByRole('link', { name: /Review proposal/ })).toHaveAttribute('href', '/pipeline/demo%20sample#discussion-ask%201');
    expect(screen.getByRole('link', { name: /Check sources/ })).toHaveAttribute('href', '/migration#sources-demo%20sample');
    expect(screen.getByText('1 matched')).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });
});
