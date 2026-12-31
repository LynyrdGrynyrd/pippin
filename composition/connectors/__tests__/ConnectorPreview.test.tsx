import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import 'vitest-axe/extend-expect';
import { expect, it, vi } from 'vitest';
import { downloadFile } from '@/shared/lib/download-file';
import { ConnectorPreview } from '../ConnectorPreview';

vi.mock('@/shared/lib/download-file', () => ({ downloadFile: vi.fn() }));

it('lets a visitor download the fictional workbook and inspect all three offline handoffs', async () => {
  const user = userEvent.setup();
  const { container } = render(<ConnectorPreview />);
  expect(await axe(container)).toHaveNoViolations();
  const examples = screen.getByText('Fictional workbook').closest('details')!;
  expect(examples.open).toBe(false);
  await user.click(screen.getByText('Fictional workbook'));
  expect(examples.open).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Download sample workbook' }));
  await vi.waitFor(() => expect(downloadFile).toHaveBeenCalledWith('specialty-materials.xlsx', expect.any(Blob)));
  for (const [name, text] of [['Jira', 'LAB-42'], ['Teams', 'Halogen-Free Flame-Retardant PA6'], ['SAP', '4500000099']] as const) {
    await user.click(screen.getByRole('tab', { name }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Fictional example');
    expect(screen.getByRole('tabpanel')).toHaveTextContent(text);
  }
  expect(screen.getByRole('tabpanel')).toHaveTextContent('$650,000');
  expect(await axe(container)).toHaveNoViolations();
});
