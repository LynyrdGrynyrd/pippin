import { expect, test } from '@playwright/test';

test('rotating a phone to landscape keeps each tour step clear of its highlight', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 704 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dashboard?tour');
  const tour = page.getByRole('dialog');
  const target = page.locator('.driver-active-element');
  for (let i = 1; i <= 4; i++) {
    await expect(tour).toContainText(`${i} of 4`);
    await expect(tour.getByRole('button', { name: i === 4 ? 'Finish' : 'Next' })).toBeFocused();
    if (i === 1) await page.setViewportSize({ width: 704, height: 320 });
    await expect(tour).toBeInViewport({ ratio: 1 });
    await expect(target).toBeInViewport({ ratio: 0.9 });
    await expect.poll(async () => {
      const a = await target.boundingBox();
      const b = await tour.boundingBox();
      return !!a && !!b && (a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
    }, { message: `Step ${i} obscures its highlight` }).toBe(true);
    await page.keyboard.press('Enter');
  }
  await expect(tour).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('enlarged text keeps the tour controls and step number in reach', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/dashboard');
  const start = page.getByRole('button', { name: 'Take a Tour' });
  await expect(start).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await start.click();
  const tour = page.getByRole('dialog');
  for (let i = 1; i <= 4; i++) {
    const progress = tour.getByText(`${i} of 4`);
    await expect(progress).toBeVisible();
    await expect(tour.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    await expect(tour).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => {
      const number = await progress.boundingBox();
      const back = await tour.getByRole('button', { name: 'Back' }).boundingBox();
      return !!number && !!back && (number.x + number.width <= back.x || number.y + number.height <= back.y);
    }, { message: `Back covers step ${i} of 4` }).toBe(true);
    await tour.getByRole('button', { name: i === 4 ? 'Finish' : 'Next' }).click();
  }
  await expect(tour).toBeHidden();
});
