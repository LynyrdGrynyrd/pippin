import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { describe, expect, it, vi } from 'vitest';
import { SaveScenarioCopy } from '../SaveScenarioCopy';

const trigger = () => screen.getByRole('button', { name: 'Save a copy' });
const input = () => screen.getByRole('textbox', { name: 'Copy name' });
const submit = () => screen.getByRole('button', { name: 'Save copy' });

describe('SaveScenarioCopy', () => {
  it('focuses the suggested name, trims the edit on Enter and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<SaveScenarioCopy name="  June  " disabled={false} onSave={onSave} />);
    await user.tab();
    await user.keyboard('{Enter}');
    expect(input()).toHaveFocus();
    expect(input()).toHaveValue('June (copy)');
    await user.clear(input());
    await user.type(input(), '  July  {Enter}');
    expect(onSave).toHaveBeenCalledExactlyOnceWith('July');
    await waitFor(() => expect(trigger()).toHaveFocus());
    expect(fireEvent.keyDown(trigger(), { key: 'Enter', repeat: true })).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('explains a blank name at the field and saves the correction only once', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<SaveScenarioCopy name="Plan" disabled={false} onSave={onSave} />);
    await user.click(trigger());
    await user.clear(input());
    await user.type(input(), '   ');
    await user.click(submit());
    expect(onSave).not.toHaveBeenCalled();
    expect(input()).toHaveFocus();
    expect(input()).toHaveAccessibleDescription('Enter a name for the copy.');
    expect(await axe(screen.getByRole('dialog'))).toHaveNoViolations();
    await user.type(input(), 'New plan');
    expect(screen.queryByRole('alert')).toBeNull();
    const save = submit();
    fireEvent.click(save);
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledExactlyOnceWith('New plan');
  });

  it('keeps the suffix within the name limit and resets cancelled edits on each opening', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const { rerender } = render(<SaveScenarioCopy name={'x'.repeat(200)} disabled={false} onSave={onSave} />);
    await user.click(trigger());
    expect(input()).toHaveValue('x'.repeat(193) + ' (copy)');
    expect(input()).toHaveAttribute('maxlength', '200');
    await user.clear(input());
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(trigger()).toHaveFocus());
    // An emoji that straddles the limit must not leave half a character in the new name.
    const prefix = 'y'.repeat(192);
    rerender(<SaveScenarioCopy name={prefix + '🚀'} disabled={false} onSave={onSave} />);
    await user.click(trigger());
    expect(input()).toHaveValue(prefix + ' (copy)');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger()).toHaveFocus());
    expect(onSave).not.toHaveBeenCalled();
  });

  it('blocks opening and submitting while the optimizer is running', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const dialog = (disabled: boolean) => <SaveScenarioCopy name="Plan" disabled={disabled} onSave={onSave} />;
    const { rerender } = render(dialog(true));
    expect(trigger()).toBeDisabled();
    rerender(dialog(false));
    await user.click(trigger());
    rerender(dialog(true));
    expect(submit()).toBeDisabled();
    fireEvent.submit(input().closest('form')!);
    expect(onSave).not.toHaveBeenCalled();
  });
});
