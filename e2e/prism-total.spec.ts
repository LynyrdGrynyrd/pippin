import { expect, test } from '@playwright/test';

const PRISM = '/pipeline/proj-hffr-pa6/prism';

test('the PRISM total stays pinned on desktop and reflows with enlarged text on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(PRISM);
  const total = page.locator('[data-tour="prism-score"]');
  await expect(total).toHaveCSS('position', 'sticky');
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await total.scrollIntoViewIfNeeded();
  await expect(total).toBeInViewport({ ratio: 1 });
  await expect(total).not.toHaveCSS('position', 'sticky');
  expect(await total.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  // Enlarging text must not push the high end of the scale off the screen.
  const row = page.getByRole('toolbar', { name: / score$/ }).first();
  await expect(row).toBeVisible();
  const sizes = await row.getByRole('button').evaluateAll((scores) =>
    scores.map((score) => ({ width: score.getBoundingClientRect().width, spill: score.scrollWidth - score.clientWidth })),
  );
  expect(sizes).toHaveLength(10);
  expect(sizes.filter(({ width, spill }) => width < 32 || spill > 0)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('a long reviewer name can scroll away so the score buttons stay reachable', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(PRISM);
  await page.getByRole('button', { name: /^Rename / }).click();
  const name = 'W'.repeat(80);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const total = page.locator('[data-tour="prism-score"]');
  await expect(total.getByText(name)).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  expect(await total.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  const row = page.getByRole('toolbar', { name: / score$/ }).first();
  const first = row.getByRole('button').first();
  await first.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(total).not.toBeInViewport();
  await expect(first).toBeInViewport({ ratio: 1 });
  await first.focus();
  await page.keyboard.press('End');
  await expect(row.getByRole('button').last()).toBeFocused();
  await expect(row.getByRole('button').last()).toBeInViewport({ ratio: 1 });
});
