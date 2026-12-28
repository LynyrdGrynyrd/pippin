// Run with a local production browser-mode build. See docs/showcase/watch-a-user.md.
import { readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { chromium } from '@playwright/test';

const site = new URL(process.argv[2] || 'http://127.0.0.1:3000');
assert(['127.0.0.1', 'localhost'].includes(site.hostname), 'Use a local server.');
const ready = await (await fetch(new URL('/api/ready', site))).json();
assert(ready.mode === 'localStorage' && ready.nodeEnv === 'production' && !ready.authEnabled,
  'Start a browser-mode production build.');
const [columns, ...rows] = (await readFile(new URL('../docs/showcase/pilot-projects.csv', import.meta.url), 'utf8')).trim().split(/\r?\n/);
assert.equal(rows.length, 10);
const browser = await chromium.launch();
const options = { baseURL: site.origin, viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' };

// Setup uses the app's importer, financial form and snapshot action. None are timed.
async function prepare(size) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const projects = Array.from({ length: size }, (_, i) => `Batch ${String(i + 1).padStart(3, '0')} ${rows[i % rows.length]}`);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start Fresh' }).waitFor();
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Data Management' }).click();
  await page.getByTestId('import-csv-file-input').setInputFiles({
    name: 'pilot.csv', mimeType: 'text/csv', buffer: Buffer.from([columns, ...projects].join('\n')),
  });
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace all data' }).click();
  await page.getByText(`Imported from CSV: ${size} projects`).waitFor();
  await page.goto('/portfolio#history');
  const history = page.locator('#history');
  await history.getByLabel('Snapshot name').fill('Initial estimate');
  await history.getByRole('button', { name: 'Save snapshot' }).click();
  await history.getByRole('list', { name: 'Pipeline ECV over time' }).getByText(/Initial estimate/).waitFor();
  const target = 'Batch 001 Pilot Tidewrap';
  const id = await page.evaluate((name) => JSON.parse(localStorage.getItem('prismos-prism-projects')).find((p) => p.name === name).id, target);
  await page.goto(`/pipeline/${id}/financials`);
  const estimate = page.getByLabel('Development estimate (D, $)');
  await estimate.fill('400000');
  await estimate.press('Tab');
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem('prismos-prism-projects')).find((p) => p.id === key).financials.devCost === 400000, id);
  const storageState = await context.storageState({ indexedDB: true });
  await context.close();
  return { id, target, storageState };
}

async function timed(action) {
  const start = performance.now();
  await action();
  return Math.round(performance.now() - start);
}

async function run(size, { id, target, storageState }) {
  const context = await browser.newContext({ ...options, storageState });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const dashboard = await timed(async () => {
    await page.goto('/dashboard', { waitUntil: 'commit' });
    await page.locator('#tour-kpi-cards').getByText(String(size), { exact: true }).waitFor();
  });
  await page.goto('/pipeline');
  const search = page.getByPlaceholder('Search projects...');
  await page.getByText(`${size} of ${size} projects`, { exact: true }).waitFor();
  const pipeline = await timed(async () => {
    await search.fill(target);
    await page.getByText(`1 of ${size} projects`, { exact: true }).waitFor();
  });
  await page.goto(`/pipeline/${id}/prism`);
  const criterion = page.getByRole('button', { name: /Weight \d+%/ }).first();
  if (await criterion.getAttribute('aria-expanded') === 'false') await criterion.click();
  const seven = page.getByRole('toolbar', { name: / score$/ }).first().getByRole('button', { name: 'Score 7 of 10' });
  await seven.focus();
  const score = await timed(async () => {
    await seven.press('Enter');
    await page.waitForFunction((key) => {
      const stored = localStorage.getItem('prismos-prism-projects');
      if (!stored.includes('"score":7')) return false;
      const project = JSON.parse(stored).find((p) => p.id === key);
      return project.prismEvaluations.some((e) => e.raterScores.some((r) =>
        r.criterionScores.some((c) => c.subFactorScores.some((s) => s.score === 7))));
    }, id);
  });
  const comparison = await timed(async () => {
    await page.goto('/portfolio#history', { waitUntil: 'commit' });
    await page.locator('#history').getByText('-$100,000 comparable ECV change').waitFor();
  });
  await context.close();
  assert.deepEqual(errors, []);
  return { dashboard, pipeline, score, comparison };
}

try {
  console.log(JSON.stringify({ build: ready.gitSha, browser: browser.version(), unit: 'ms' }));
  for (const size of [50, 300]) {
    const sample = await prepare(size);
    const runs = [];
    for (let i = 0; i < 5; i++) runs.push(await run(size, sample));
    const median = Object.fromEntries(Object.keys(runs[0]).map((key) => [key, runs.map((r) => r[key]).sort((a, b) => a - b)[2]]));
    console.log(JSON.stringify({ size, runs, median }));
  }
} finally {
  await browser.close();
}
