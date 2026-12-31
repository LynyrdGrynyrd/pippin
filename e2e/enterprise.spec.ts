import { test, expect } from '@playwright/test';
import { collectErrors } from './page-errors';

test('the pilot offers a workbook and examples for each connected service', async ({ page }) => {
  const errors: string[] = [];
  collectErrors(page, errors);
  await page.goto('/enterprise');
  await expect(page.getByRole('link', { name: 'Plan capacity' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Download portfolio workbook' })).toBeVisible();
  const sample = page.getByRole('button', { name: 'Download sample workbook' });
  await expect(sample).toBeHidden();
  await page.getByText('Fictional workbook').press('Enter');
  const download = page.waitForEvent('download', { timeout: 20_000 });
  await sample.click();
  expect((await download).suggestedFilename()).toBe('specialty-materials.xlsx');
  expect(await (await download).failure()).toBeNull();
  for (const [name, marker] of [['Jira', 'Pippin idea'], ['Teams', 'Last gate passed'], ['SAP', 'Purchase order']] as const) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('tabpanel')).toContainText('Fictional example');
    await expect(page.getByRole('tabpanel')).toContainText(marker);
  }
  expect(errors).toEqual([]);
});

test('a planner finds and resolves a staffing clash and the assignment survives reload', async ({ page }) => {
  const errors: string[] = [];
  collectErrors(page, errors);
  await page.goto('/enterprise');
  await page.getByRole('main').getByRole('link', { name: 'Plan capacity' }).click();
  await expect(page.getByRole('heading', { name: 'Staffing clashes' })).toBeVisible();
  await expect(page.getByText(/8 h short/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Edit assignment for Kenji Watanabe on Laser-Marking Additive for Dark Polymers' }).click();
  await page.getByLabel('Hours per week').fill('8');
  await page.getByRole('button', { name: 'Save assignment' }).click();
  await expect(page.getByText('No staffing clashes')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No staffing clashes')).toBeVisible();
  expect(errors).toEqual([]);
});
