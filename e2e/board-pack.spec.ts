import { expect, test } from '@playwright/test';

test('downloads an editable board pack with the meeting scenario, then returns to the selection @engines', async ({ page }) => {
  await page.goto('/portfolio/review?meeting=1');
  await page.getByRole('tab', { name: 'What if' }).click();
  await page.getByRole('checkbox', { name: /Laser-Marking/ }).check();
  await page.getByRole('button', { name: 'Board pack' }).click();
  await expect(page.getByRole('region', { name: 'What if' })).toContainText('Laser-Marking');
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PowerPoint' }).click();
  const download = await file;
  expect(download.suggestedFilename()).toMatch(/^board-pack-.*\.pptx$/);
  expect(await download.failure()).toBeNull();
  await page.getByRole('button', { name: 'Back to meeting' }).click();
  await expect(page.getByRole('checkbox', { name: /Laser-Marking/ })).toBeChecked();
});
