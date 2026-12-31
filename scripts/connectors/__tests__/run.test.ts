// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { getProject, listProjects, settled } from '@/composition/mcp/portfolio-answers';
import { runConnector } from '../run';

const env: Partial<NodeJS.ProcessEnv> = {
  PIPPIN_SITE_URL: 'https://company.example.test',
  PIPPIN_API_TOKEN: 'sample-owner',
  JIRA_SITE_URL: 'https://board.example.test',
  JIRA_ACCOUNT_EMAIL: 'agent@example.test',
  JIRA_API_TOKEN: 'sample-board',
  TEAMS_WORKFLOW_URL: 'https://workflow.example.test/trigger?sig=sample-workflow',
  SAP_SITE_URL: 'https://purchasing.example.test',
  SAP_ACCESS_TOKEN: 'sample-sap',
};
const data = settled(MATERIALS_SET);
const id = 'proj-hffr-pa6';
const project = getProject(data, id);
let dir: string;
const request = vi.fn<typeof fetch>();

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pippin-connectors-'));
  vi.stubGlobal('fetch', request.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

it('runs the fictional preview without credentials and requires explicit activation for every live command', async () => {
  const preview = await runConnector(['preview'], {});
  expect(preview).toContain('Halogen-Free Flame-Retardant PA6');
  expect(preview).toContain('11 projects');
  for (const args of [['jira', 'LAB-42'], ['teams', id], ['excel', 'report.xlsx'], ['sap', id, '4500000099', '00010', 'Testing', 'order.json']]) {
    await expect(runConnector(args, env)).rejects.toThrow('--apply');
  }
  expect(request).not.toHaveBeenCalled();
});

it('submits exactly one sourced idea through the Pippin API and reports an idempotent replay', async () => {
  request.mockResolvedValueOnce(Response.json({ key: 'LAB-42', fields: { summary: 'Trial a resin', comments: 'omit this' } }))
    .mockResolvedValueOnce(Response.json({ changeId: 'c', record: { id: 'i', name: 'new' }, repeated: true, undoneBy: null, changed: [], project: null }));
  expect(await runConnector(['jira', 'LAB-42', '--apply'], env)).toMatch(/already/i);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenNthCalledWith(1, 'https://board.example.test/rest/api/3/issue/LAB-42?fields=summary',
    expect.objectContaining({ redirect: 'error', headers: expect.objectContaining({ Authorization: expect.stringMatching(/^Basic /) }) }));
  const [url, options] = request.mock.calls[1]!;
  expect(url).toBe('https://company.example.test/api/v1/ideas');
  expect(options?.headers).toMatchObject({ Authorization: 'Bearer sample-owner' });
  expect(JSON.parse(String(options?.body))).toEqual({
    title: 'Jira LAB-42',
    description: 'Trial a resin\n\nhttps://board.example.test/browse/LAB-42',
    tags: ['Jira'],
  });
});

it('only sends a Teams message for an exact project id and strips portfolio details', async () => {
  request.mockResolvedValueOnce(Response.json(project)).mockResolvedValueOnce(new Response(null, { status: 202 }));
  await runConnector(['teams', id, '--apply'], env);
  const [url, options] = request.mock.calls[1]!;
  expect(url).toEqual(env.TEAMS_WORKFLOW_URL);
  expect(options?.headers).not.toHaveProperty('Authorization');
  const payload = JSON.parse(String(options?.body));
  expect(payload.attachments[0].content.type).toBe('AdaptiveCard');
  expect(options?.body).toContain('Halogen-Free Flame-Retardant PA6');
  expect(options?.body).toContain('2027-03-10');
  expect(options?.body).toContain('https://company.example.test/pipeline/proj-hffr-pa6');
  expect(options?.body).not.toContain(project.project.lead);
  expect(options?.body).not.toContain('sample-owner');
  request.mockResolvedValueOnce(Response.json(project));
  await expect(runConnector(['teams', 'another', '--apply'], env)).rejects.toThrow(/id/);
  expect(request).toHaveBeenCalledTimes(3);
});

it('retains SAP net price and pricing unit with two sources, leaving the estimate and spent amount separate', async () => {
  const dest = join(dir, 'comparison.json');
  const order = { PurchaseOrder: '4500000099', PurchaseOrderItem: '00010', NetPriceAmount: '42.50', NetPriceQuantity: '10', OrderPriceUnit: 'KG', DocumentCurrency: 'USD' };
  request.mockResolvedValueOnce(Response.json(project)).mockResolvedValueOnce(Response.json({ d: order }));
  const args = ['sap', id, '4500000099', '00010', 'Testing', dest, '--apply'];
  await runConnector(args, env);
  const result = JSON.parse(readFileSync(dest, 'utf8'));
  expect(result).toMatchObject({
    order, stage: 'Testing', estimateUsd: 650000, spentUsd: 210000,
    projectSource: 'https://company.example.test/api/v1/projects/proj-hffr-pa6',
    purchaseSource: expect.stringContaining("A_PurchaseOrderItem(PurchaseOrder='4500000099',PurchaseOrderItem='00010')"),
  });
  expect(request.mock.calls[1]![1]?.headers).toMatchObject({ Authorization: 'Bearer sample-sap' });
  expect(request.mock.calls.every(([, options]) => options?.method === 'GET')).toBe(true);
  request.mockResolvedValueOnce(Response.json(project)).mockResolvedValueOnce(Response.json({ d: { ...order, PurchaseOrderItem: '00011' } }));
  await expect(runConnector(args, env)).rejects.toThrow(/different/);
});

it('exports Excel values, units, missing reasons and versions as data even when names resemble formulas', async () => {
  const dest = join(dir, 'pipeline.xlsx');
  const list = listProjects(data, {});
  list.projects[0]!.name = '=1+1 & <trial>';
  list.projects[0]!.resourcesRemainingUnit = 'person-days';
  request.mockImplementation(async () => Response.json(list));
  await runConnector(['excel', dest, '--apply'], env);
  const archive = unzipSync(readFileSync(dest));
  const sheet = strFromU8(archive['xl/worksheets/sheet1.xml']!);
  expect(sheet.match(/<row /g)).toHaveLength(12);
  expect(sheet).toContain('=1+1 &amp; &lt;trial&gt;');
  expect(sheet).not.toContain('<f>');
  expect(sheet).toContain('<v>' + project.project.ecv + '</v>');
  expect(sheet).toContain(project.project.version);
  expect(sheet).toContain('person-days');
  expect(sheet).not.toContain('>null<');
  writeFileSync(dest, 'keep');
  await expect(runConnector(['excel', dest, '--apply'], env)).rejects.toThrow();
  expect(readFileSync(dest, 'utf8')).toBe('keep');
});

it('rejects invalid destinations and invalid keys before contact and reports only service and status on refusal', async () => {
  for (const site of ['http://pippin.test', 'https://pippin.test/path', 'https://name@pippin.test', 'invalid']) {
    await expect(runConnector(['teams', id, '--apply'], { ...env, PIPPIN_SITE_URL: site })).rejects.toThrow();
  }
  await expect(runConnector(['jira', 'LAB/42', '--apply'], env)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(new Response('private data', { status: 403 }));
  await expect(runConnector(['teams', id, '--apply'], env)).rejects.toThrow(/^Pippin returned HTTP 403\.$/);
  expect(request).toHaveBeenCalledTimes(1);
});
