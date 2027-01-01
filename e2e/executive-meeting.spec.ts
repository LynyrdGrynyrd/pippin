import { readFile } from 'node:fs/promises';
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

test('the phone picker keeps the current decision brief under a named heading', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/portfolio/review?meeting=1');
  const picker = page.getByRole('combobox', { name: 'Select agenda project' });
  await expect(picker).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Decision brief' })).toBeAttached();
  await picker.selectOption({ index: 1 });
  await expect(page.getByRole('heading', { name: 'Strain-Indicating Pigment System' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous project' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('the meeting controls reflow with doubled text in every meeting view', async ({ page }) => {
  await page.goto('/portfolio/review?meeting=1');
  await expect(page.getByRole('tab', { name: 'Agenda' })).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 760 });
    for (const name of ['Agenda', 'What if', 'Decisions', 'Actions']) {
      await page.getByRole('tab', { name }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name + ' at ' + width).toBeLessThanOrEqual(width);
    }
  }
});

test('a keyboard user can skip the queue and follow the direction of stacked tabs', async ({ page }) => {
  await page.goto('/portfolio/review?meeting=1');
  const agenda = page.getByRole('tab', { name: 'Agenda' });
  await agenda.focus();
  const skip = page.getByRole('link', { name: 'Skip to decision brief' });
  await expect(skip).toBeAttached({ timeout: 4000 });
  await page.keyboard.press('Tab');
  if (await page.getByRole('tabpanel').evaluate((el) => el === document.activeElement)) await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Decision brief' })).toBeFocused();
  const first = page.getByRole('navigation', { name: 'Meeting agenda' }).getByRole('button').first();
  await first.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Decision brief' })).toBeFocused();
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect(page.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical');
  await agenda.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('tab', { name: 'What if' })).toBeFocused();
});

test('exports only the gate actions shown, with a route back to their recorded evidence @engines', async ({ page }) => {
  await page.goto('/portfolio/review?meeting=1&view=actions');
  const actions = page.getByRole('region', { name: 'Open gate actions' });
  await expect(actions).toBeVisible();
  await actions.getByRole('searchbox').fill('Priya');
  await expect(actions.getByRole('heading', { name: /Strain-Indicating Pigment System/ })).toHaveCount(0);
  const downloading = page.waitForEvent('download');
  await actions.getByRole('button', { name: 'Export actions to CSV' }).click();
  const download = await downloading;
  const csv = await readFile((await download.path())!, 'utf8');
  expect(csv).toContain('Priya Natarajan');
  expect(csv).toContain('gd-cpe-g3');
  expect(csv).not.toContain('gd-strain-g3');
  await actions.getByRole('button', { name: 'Clear filters' }).click();
  await expect(actions.getByRole('heading', { name: /Strain-Indicating Pigment System/ })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(actions.getByRole('searchbox')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
