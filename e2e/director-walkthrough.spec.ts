import { expect, test } from '@playwright/test';
import { PS_DISCLAIMER, PS_PRISM_LABEL } from '../modules/prism/model';
import { PRISM_CRITERIA } from '../modules/prism/model/prism-criteria';

const FLAGSHIP_ID = 'proj-hffr-pa6';
const ALL_SCORES = Object.fromEntries(PRISM_CRITERIA.flatMap((c) => c.subFactors.map((sf) => [sf.id, 8])));

test.describe('Innovation Director v0.12.0 walkthrough', () => {
  test('exercises portfolio rename, industry preset, deliverables, CapEx/OpEx CFO metrics, and BYOK AI-PRISM jury', async ({ page }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (error) => errors.push(error.message));

    // Mock the stateless BYOK relay so the test never calls external LLM APIs or spends credits.
    await page.route('**/api/ai/prism-score', async (route) => {
      const body = JSON.parse(route.request().postData() ?? '{}') as { provider: string; model: string };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Cache-Control': 'no-store' },
        body: JSON.stringify({
          ok: true,
          provider: body.provider,
          model: body.model,
          scores: ALL_SCORES,
          count: 20,
          rawOutput: JSON.stringify({ scores: ALL_SCORES, ps: 99, recommendation: 'Go' }),
          output: { recommendation: 'Go' },
          dropped: [],
          ignored: ['ps'],
        }),
      });
    });

    // 1. Settings -> Portfolio: rename and switch industry preset.
    await page.goto('/settings');
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    const nameInput = page.getByLabel('Portfolio name');
    await nameInput.fill('Specialty Polymers R&D');
    await page.getByLabel('Industry preset').click();
    await page.getByRole('option', { name: 'General / software & digital' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Settings saved')).toBeVisible();

    await page.goto(`/pipeline/${FLAGSHIP_ID}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Halogen-Free Flame-Retardant PA6' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Customer Qualification' })).toBeHidden();

    await page.goto('/settings');
    await page.getByLabel('Industry preset').click();
    await page.getByRole('option', { name: 'Specialty materials & chemicals' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Settings saved')).toBeVisible();

    // 2. Project overview -> Deliverables + Gate Sheet.
    await page.goto(`/pipeline/${FLAGSHIP_ID}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Customer Qualification' })).toBeVisible();
    await page.getByRole('button', { name: 'Add link' }).click();
    await page.getByLabel('Title').fill('Gate 5 Launch Readiness Pack');
    await page.getByLabel('URL').fill('https://example.com/gate-5-pack');
    await page.getByLabel('Status').click();
    await page.getByRole('option', { name: 'Ready' }).click();
    await page.getByRole('button', { name: 'Save link' }).click();
    await expect(page.getByRole('link', { name: 'Gate 5 Launch Readiness Pack' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('link', { name: 'Gate 5 Launch Readiness Pack' })).toBeVisible();

    await page.goto(`/pipeline/${FLAGSHIP_ID}/one-pager`);
    await expect(page.getByRole('link', { name: 'Gate 5 Launch Readiness Pack' })).toBeVisible();

    // 3. Financials -> CapEx/OpEx split + Unrisked CFO metrics + Portfolio Review.
    await page.goto(`/pipeline/${FLAGSHIP_ID}/financials`);
    const capexToggle = page.getByRole('button', { name: 'CapEx share' });
    await capexToggle.click();
    await expect(capexToggle).toHaveAttribute('aria-expanded', 'true');
    const launchCapex = page.getByLabel('Launch CapEx ($)');
    await launchCapex.fill('200000');
    await launchCapex.blur();

    await expect(page.getByRole('heading', { level: 2, name: 'Unrisked Financial Metrics' })).toBeVisible();
    await expect(page.getByText('Unrisked NPV')).toBeVisible();
    await expect(page.getByText('IRR')).toBeVisible();
    await expect(page.getByText('Discounted Payback')).toBeVisible();
    await expect(page.getByText(/CapEx:.*OpEx:/)).toBeVisible();

    await page.goto('/portfolio/review');
    await expect(page.getByText(/Specialty Polymers R&D/)).toBeVisible();
    await expect(page.getByText(/CapEx still ahead:.*OpEx still ahead:/)).toBeVisible();

    // 4. PRISM -> Run with API (BYOK) multi-model CORE jury.
    await page.goto(`/pipeline/${FLAGSHIP_ID}/prism`);
    await page.getByRole('button', { name: 'Add AI Rater' }).click();
    await page.getByRole('tab', { name: 'Run with API' }).click();
    await page.getByRole('checkbox', { name: 'Claude (Anthropic)' }).click();
    await page.getByRole('checkbox', { name: 'Gemini (Google)' }).click();
    const claudeKey = 'sk-ant-demo-never-localstorage';
    const geminiKey = 'AIza-demo-never-localstorage';
    await page.getByLabel('Claude API key').fill(claudeKey);
    await page.getByLabel('Gemini API key').fill(geminiKey);

    const sessionKeys = await page.evaluate(() => window.sessionStorage.getItem('pippin-byok-keys-v1'));
    expect(sessionKeys).toContain(claudeKey);
    expect(sessionKeys).toContain(geminiKey);
    const localDump = await page.evaluate(() => JSON.stringify(window.localStorage));
    expect(localDump).not.toContain(claudeKey);
    expect(localDump).not.toContain(geminiKey);

    await page.getByRole('button', { name: 'Run AI-PRISM' }).click();
    await expect(page.getByText(`20/20 scores · ${PS_PRISM_LABEL} 75%`)).toHaveCount(2);
    await expect(page.getByRole('tabpanel', { name: 'Run with API' }).getByText(PS_DISCLAIMER)).toBeVisible();

    await page.getByRole('button', { name: 'Clear keys' }).click();
    expect(await page.evaluate(() => window.sessionStorage.getItem('pippin-byok-keys-v1'))).toBeNull();

    await page.getByRole('button', { name: 'Add to AI Jury' }).click();
    await page.getByRole('tab', { name: 'Group' }).click();
    await expect(page.getByText(/Run via API/)).toHaveCount(2);

    const team = page.getByRole('region', { name: 'Team Score' });
    await expect(team.getByText('74.4', { exact: true })).toBeVisible();
    await expect(team.getByText('69%', { exact: true })).toBeVisible();

    expect(errors).toEqual([]);
  });
});
