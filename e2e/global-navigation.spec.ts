import { expect, test } from '@playwright/test';

test('finds a project by keyboard, keeps the field steady and opens the gate meeting', async ({ page }) => {
  await page.goto('/dashboard');
  const trigger = page.getByRole('button', { name: 'Search projects and pages' });
  await expect(page.getByRole('button', { name: 'Start Fresh' })).toBeVisible();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search projects and pages' });
  const input = dialog.getByRole('combobox');
  await expect(input).toBeFocused();
  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
  const top = () => input.evaluate((field) => field.getBoundingClientRect().top);
  const before = await top();
  await input.fill('laser marking');
  await expect(dialog.getByRole('option', { selected: true })).toHaveAttribute('href', '/pipeline/proj-laser-mark');
  expect(await top()).toBe(before);
  await input.press('Enter');
  await expect(page).toHaveURL(/\/pipeline\/proj-laser-mark$/);
  await expect(page.locator('main h1')).toBeFocused();

  await trigger.focus();
  await page.keyboard.press('Meta+k');
  await expect(input).toBeFocused();
  await input.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await input.fill('meeting');
  await input.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Meeting agenda' })).toBeVisible();
});

test('opens a project directly from the compact header', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Start Fresh' })).toBeVisible();
  await page.getByRole('button', { name: 'Search projects and pages' }).click();
  const dialog = page.getByRole('dialog', { name: 'Search projects and pages' });
  await dialog.getByRole('combobox').fill('laser marking');
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole('option', { name: /Laser-Marking/ }).click();
  await expect(page).toHaveURL(/\/pipeline\/proj-laser-mark$/);
  await expect(dialog).toBeHidden();
});

test('project names and leads stay readable in search with doubled text on a phone', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Start Fresh' })).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('button', { name: 'Search projects and pages' }).click();
  const dialog = page.getByRole('dialog', { name: 'Search projects and pages' });
  await dialog.getByRole('combobox').fill('laser');
  const result = dialog.getByRole('option', { selected: true });
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 760 });
    await expect(result.getByText('Kenji Watanabe')).toBeVisible();
    const name = result.getByText('Laser-Marking Additive for Dark Polymers');
    expect(await name.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
});
