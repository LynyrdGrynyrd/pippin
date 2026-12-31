import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { useStore } from '@/composition/store';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import type { DiscussionEntry } from '@/modules/projects/model';
import { seedStore } from '@/composition/testing/seed-store';
import { resetDALForTests, setDAL } from '@/composition/store/dal-provider';
import { localStorageDAL } from '@/composition/data/dal-client';
import { STORAGE_KEYS } from '@/platform/storage/client-storage';
import { ReviewInbox } from '../ReviewInbox';
import { GateReviewsSection } from '../GateReviewsSection';

const viewer = { id: 'assigned-reviewer', name: 'Eli' };
const approvalRequest: DiscussionEntry = {
  id: 'one', after: null, at: '2025-01-01T00:00:00.000Z', gate: 4,
  author: { id: 'director', name: 'Drew' }, action: { kind: 'request', text: 'Approve the trial', to: viewer },
};

function show() {
  return render(<GateReviewsSection projectId="proj-1" gateNumber={3} />);
}

describe('Gate discussion', () => {
  beforeEach(() => {
    useStore.setState({ viewer: null, viewerRole: null, prismProjects: [makeProject()], isGateReviewsHydrated: true, gateReviews: [] });
  });

  it('records a local assignment without advancing a gate', async () => {
    const { container } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Request approval' }));
    const form = within(await screen.findByRole('form', { name: 'Request approval' }));
    expect(form.getByRole('button', { name: 'Send request' })).toBeDisabled();
    fireEvent.change(form.getByLabelText('Reviewer'), { target: { value: 'Eli' } });
    fireEvent.change(form.getByLabelText('Proposal'), { target: { value: 'Approve the retest plan' } });
    expect(await axe(container)).toHaveNoViolations();
    fireEvent.click(form.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('button', { name: 'Approve proposal' })).toBeVisible();
    expect(screen.getByText('Approve the retest plan')).toBeVisible();
    expect(useStore.getState().prismProjects[0]).toMatchObject({ stage: 'development', gateNumber: 3, gateDiscussion: [{ gate: 4 }] });
    expect(useStore.getState().gateReviews).toEqual([]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('retains the draft over a stale save and requires confirmation before applying it to the latest copy', async () => {
    setDAL(localStorageDAL);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    onTestFinished(() => {
      error.mockRestore();
      localStorage.clear();
      resetDALForTests();
    });
    const old = makeProject();
    seedStore({ prismProjects: [old], gateReviews: [] });
    await useStore.getState().loadPrismData();
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
    const message = await screen.findByLabelText('Comment');
    fireEvent.change(message, { target: { value: 'Keep the test log' } });
    fireEvent.change(screen.getByLabelText('Mention (optional)'), { target: { value: 'Lin' } });
    expect(message.closest('[data-editing="true"]')).toBe(screen.getByRole('region', { name: 'Gate discussion' }));
    const colleague = { ...old, name: 'Other tab', updatedAt: '2026-09-01T00:00:00.000Z' };
    localStorage.setItem(STORAGE_KEYS.projects, JSON.stringify([colleague]));
    fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));
    const retry = await screen.findByRole('button', { name: 'Use latest version' });
    expect(message).toHaveValue('Keep the test log');
    expect(screen.getByRole('button', { name: 'Post comment' })).toBeDisabled();
    expect(await localStorageDAL.projects.get(old.id)).toEqual(colleague);
    fireEvent.click(retry);
    fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));
    const read = await screen.findByRole('button', { name: 'Mark as read' });
    expect(await localStorageDAL.projects.get(old.id)).toMatchObject({
      name: 'Other tab', gateDiscussion: [{ action: { kind: 'comment', text: 'Keep the test log' } }],
    });
    render(<ReviewInbox />);
    expect(screen.getByRole('link', { name: /Mentioned you/ })).toHaveAttribute('href', expect.stringContaining('/pipeline/proj-1#discussion-'));
    fireEvent.click(read);
    expect(await screen.findByRole('button', { name: 'Reply' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Review inbox' })).toBeNull();
  });

  it('waits for the save before showing an approval and sends a single answer', async () => {
    const saving = Promise.withResolvers<void>();
    const appendDiscussion = vi.fn(() => saving.promise);
    setDAL({ ...localStorageDAL, projects: { ...localStorageDAL.projects, appendDiscussion } });
    onTestFinished(() => {
      saving.resolve();
      resetDALForTests();
    });
    useStore.setState({ viewer, viewerRole: 'evaluator', prismProjects: [makeProject({ gateDiscussion: [approvalRequest] })] });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Approve proposal' }));
    fireEvent.change(await screen.findByLabelText('Approval note'), { target: { value: 'Tested both batches' } });
    const confirm = screen.getByRole('button', { name: 'Confirm approval' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(appendDiscussion).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Proposal approved')).toBeNull();
    await act(async () => saving.resolve());
    expect(await screen.findByText('Proposal approved')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Approve proposal' })).toBeNull();
  });

  it('preserves a note for a closed proposal but never offers to retry it on the next revision', async () => {
    const first = makeProject({ gateDiscussion: [approvalRequest] });
    useStore.setState({ viewer, viewerRole: 'evaluator', prismProjects: [first] });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Approve proposal' }));
    const note = await screen.findByLabelText('Approval note');
    fireEvent.change(note, { target: { value: 'My comment on the first revision' } });
    const withdrawal: DiscussionEntry = { ...approvalRequest, id: 'withdrawal', action: { kind: 'withdraw', text: 'Replaced', requestId: 'one' } };
    const next = makeProject({
      updatedAt: '2025-03-01T00:00:00.000Z',
      gateDiscussion: [approvalRequest, withdrawal, { ...approvalRequest, id: 'two' }],
    });
    act(() => useStore.setState({ prismProjects: [next] }));
    expect(screen.queryByRole('button', { name: 'Use latest version' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm approval' })).toBeDisabled();
    expect(note).toHaveValue('My comment on the first revision');
    expect(screen.getByRole('alert')).toHaveTextContent(/no longer pending/);
  });

  it('does not offer comments or approval requests to viewers', () => {
    useStore.setState({ viewerRole: 'viewer', viewer: { id: 'v', name: 'Val' } });
    show();
    expect(screen.queryByRole('button', { name: 'Request approval' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add comment' })).toBeNull();
  });
});
