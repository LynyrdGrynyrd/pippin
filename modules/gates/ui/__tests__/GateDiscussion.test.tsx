import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { useStore } from '@/composition/store';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { seedStore } from '@/composition/testing/seed-store';
import { resetDALForTests, setDAL } from '@/composition/store/dal-provider';
import { localStorageDAL } from '@/composition/data/dal-client';
import { STORAGE_KEYS } from '@/platform/storage/client-storage';
import { ReviewInbox } from '../ReviewInbox';
import { GateReviewsSection } from '../GateReviewsSection';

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
    expect(document.querySelector('[data-editing="true"]')).toBeTruthy();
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

  it('does not offer comments or approval requests to viewers', () => {
    useStore.setState({ viewerRole: 'viewer', viewer: { id: 'v', name: 'Val' } });
    show();
    expect(screen.queryByRole('button', { name: 'Request approval' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add comment' })).toBeNull();
  });
});
