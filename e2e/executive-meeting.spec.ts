import { test, expect } from '@playwright/test';

test('directors can compare staffing, record one decision and recover the minutes after reload', async ({ page }) => {
  await page.goto('/portfolio/review');
  await page.getByRole('link', { name: 'Start meeting' }).click();
  const agenda = page.getByRole('navigation', { name: 'Meeting agenda' });
  await expect(agenda.getByRole('button').first()).toContainText('Chemically Recycled PE Film Grade');

  await page.getByRole('tab', { name: 'What if' }).click();
  await page.getByRole('checkbox', { name: /Laser-Marking/ }).check();
  await page.getByRole('checkbox', { name: /Halogen-Free/ }).check();
  await expect(page.getByRole('region', { name: 'Without selection' })).toContainText('7 open projects');
  await expect(page.getByRole('region', { name: 'Current portfolio' })).toContainText('9 open projects');
  await expect(page.getByRole('region', { name: 'Without selection' })).toContainText('0 staffing clashes');
  await expect(page.getByRole('region', { name: 'Current portfolio' })).toContainText('1 staffing clash');
  await page.getByRole('tab', { name: 'Agenda' }).click();
  await agenda.getByRole('button', { name: /Halogen-Free/ }).click();
  await page.getByRole('button', { name: 'Record decision' }).click();
  const dialog = page.getByRole('dialog', { name: 'Gate 5 Review' });
  await dialog.getByRole('radio', { name: 'Kill' }).click();
  await dialog.getByRole('radio', { name: 'Technical', exact: true }).click();
  const reason = 'The prototype failed the insulation test.';
  await dialog.getByLabel(/Rationale/).fill(reason);
  await dialog.getByRole('button', { name: 'Record Review' }).click();
  await expect(page.getByText('Decision recorded', { exact: true })).toBeVisible();
  await expect(agenda.getByRole('button', { name: /Halogen-Free/ })).toContainText('Kill');
  await expect(page.getByRole('button', { name: 'Record decision' })).toHaveCount(0);
  await page.reload();
  await page.getByRole('tab', { name: 'Decisions' }).click();
  const minutes = page.getByRole('region', { name: 'Decision minutes' });
  await expect(minutes).toContainText(reason);
  await expect(minutes.getByRole('link', { name: /Recorded gate sheet for Halogen-Free/ })).toHaveAttribute('href', /one-pager\?review=.+/);
  await page.getByRole('link', { name: 'End meeting' }).click();
  await expect(page.getByRole('link', { name: 'Start meeting' })).toBeVisible();
});
