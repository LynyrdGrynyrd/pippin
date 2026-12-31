import { expect, test } from '@playwright/test';

test('a phone keeps both week buttons beside the date and the board totals in pairs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/capacity');
  const previous = page.getByRole('button', { name: 'Previous week', exact: true });
  const next = page.getByRole('button', { name: 'Next week', exact: true });
  await expect(previous).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect((await previous.boundingBox())?.y).toBe((await next.boundingBox())?.y);

  for (const path of ['/dashboard?view=executive', '/portfolio/review?pack=1']) {
    await page.goto(path);
    const totals = page.locator('main dl').first().locator('dt');
    await expect(totals.first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect((await totals.nth(0).boundingBox())?.y).toBe((await totals.nth(1).boundingBox())?.y);
    expect((await totals.nth(2).boundingBox())?.y).toBe((await totals.nth(3).boundingBox())?.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  }
});
