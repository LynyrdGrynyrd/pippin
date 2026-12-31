/** Two editors per project, using the production team UI. See docs/enterprise-rehearsal.md. */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { access, mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { chromium, type Browser, type Page } from '@playwright/test';
import { BASE_VERSION_HEADER, READ_VERSIONS_HEADER } from '@/composition/data/api/base-version';
import type { TeamVersions } from '@/composition/data/dal';
import { emptySnapshot, ReplaceAllSnapshotSchema } from '@/composition/data/replace-all-snapshot';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import type { AuditPage } from '@/db/audit-history';
import { newProject, settleProject, type PrismProject } from '@/modules/projects/model';

const host = '127.0.0.1';
const secret = () => randomBytes(32).toString('hex');
const ownerEmail = 'editor-0@example.test';
const projectId = (index: number) => 'rehearsal-' + index;
const pathFor = (index: number) => '/pipeline/' + projectId(index);

// Do not print server logs, Playwright errors (which can contain passwords and invite URLs) or responses.
class Failure extends Error {}
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Failure(message);
}
let phase = 'checking arguments and standalone build';

async function choosePort() {
  const server = createServer().listen(0, host);
  await once(server, 'listening');
  const address = server.address();
  await new Promise<void>((done) => server.close(() => done()));
  check(address && typeof address === 'object', 'No loopback port');
  return address.port;
}

async function stop(child: ChildProcess | undefined) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const finished = once(child, 'exit');
  child.kill();
  const timeout = setTimeout(() => child.kill('SIGKILL'), 5000);
  try { await finished; } finally { clearTimeout(timeout); }
}

async function ready(child: ChildProcess, origin: string) {
  await once(child, 'spawn');
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    check(child.exitCode === null && child.signalCode === null, 'Production server exited');
    const result = await fetch(origin + '/api/ready', {
      redirect: 'error', signal: AbortSignal.timeout(5000),
    }).then((r) => r.ok ? r.json() : null).catch(() => null);
    if (result) {
      check(result.app === 'pippin' && result.status === 'ready' && result.mode === 'db'
        && result.authEnabled && result.nodeEnv === 'production', 'Need the production team build');
      return;
    }
    await pause(250);
  }
  throw new Failure('Server did not become ready');
}

function sample(count: number) {
  const snapshot = emptySnapshot(MATERIALS_SET.portfolio.settings);
  const now = '2026-01-01T00:00:00.000Z';
  for (let i = 0; i < count; i++) {
    const project = newProject({
      id: projectId(i), name: 'Fictional project ' + i, portfolioId: snapshot.portfolio.id,
      stage: 'development', gateNumber: 3, innovationType: 'incremental', processVariant: 'full',
      trackType: 'commercial', financials: MATERIALS_SET.projects[i % MATERIALS_SET.projects.length]!.financials,
      sponsor: 'Original sponsor', lead: 'Original lead', description: 'Fictional pilot',
    }, now);
    snapshot.projects.push(settleProject(project, project, now));
  }
  return ReplaceAllSnapshotSchema.parse(snapshot);
}

async function read<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get('/api/dal/' + path, { maxRedirects: 0 });
  check(response.ok(), 'Read ' + path + ' returned ' + response.status());
  return response.json();
}

async function projects(page: Page) {
  const rows = await read<PrismProject[]>(page, 'projects');
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}

type Patch = { status: number; base: string | undefined };
type Editor = { page: Page; actor: string; index: number; patches: Patch[] };
type Pair = { lead: Editor; sponsor: Editor; index: number };

// A stale first save takes one additional round trip, even though the user clicks just once.
const secondRound = ({ patches }: Pick<Editor, 'patches'>) => patches.slice(patches[0]?.status === 409 ? 2 : 1);

async function profile(browser: Browser, origin: string, index: number, password: string,
  options: { invite?: string; returning?: true } = {}) {
  const context = await browser.newContext({ baseURL: origin, serviceWorkers: 'block' });
  context.setDefaultTimeout(90_000);
  await context.route('**/*', (route) => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const page = await context.newPage();
  const patches: Patch[] = [];
  const endpoint = origin + '/api/dal/projects/' + projectId(Math.floor(index / 2));
  let consoleConflicts = 0;
  let refused = 0;
  let problem = '';
  page.on('pageerror', () => { problem = 'Uncaught page error'; });
  page.on('response', (res) => {
    const request = res.request();
    if (request.method() === 'PATCH' && res.url() === endpoint) {
      patches.push({ status: res.status(), base: request.headers()[BASE_VERSION_HEADER] });
    } else if (res.status() >= 400) problem = 'Unexpected HTTP ' + res.status();
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (message.location().url === endpoint && /^Failed to load resource: .*409\b/.test(message.text())) consoleConflicts++;
    else if (message.text().startsWith('DAL write failed:') && patches.at(-1)?.status === 409) refused++;
    else problem = 'Unexpected browser console error';
  });
  const name = 'Editor ' + index;
  const signUp = '/sign-up' + (options.invite ? '?token=' + encodeURIComponent(options.invite) : '');
  await page.goto(options.returning ? '/sign-in' : signUp);
  if (!options.returning) await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Email', { exact: true }).fill('editor-' + index + '@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: options.returning ? 'Sign In' : 'Create Account', exact: true }).click();
  await page.waitForURL('/dashboard');
  const { viewer } = await read<TeamVersions>(page, 'versions');
  check(viewer.id && viewer.name === name && viewer.role === 'director', 'Unexpected editor identity');
  await page.goto('about:blank');
  return {
    page, actor: viewer.id, index, patches,
    verify() {
      check(!problem, problem + ' in profile ' + index);
      check(consoleConflicts <= patches.filter((p) => p.status === 409).length && refused <= 1
        && (!refused || secondRound({ patches })[0]?.status === 409), 'Unmatched browser error');
    },
  };
}

const edit = (page: Page) => page.getByRole('button', { name: 'Edit project' });
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true }).click();
const draft = (editor: Editor) => 'Proposed sponsor ' + editor.index;
const leadValue = (pair: Pair) => 'Lead ' + pair.lead.index;
const sponsorValue = (pair: Pair) => 'Sponsor ' + pair.sponsor.index;

async function openForm(page: Page, index: number, lead: string, sponsor: string) {
  await page.goto(pathFor(index));
  await edit(page).click();
  check(await page.getByLabel('Lead').inputValue() === lead && await page.getByLabel('Sponsor').inputValue() === sponsor,
    'Editor did not see the stored fields');
}

async function record(page: Page, pair: Pair, sponsor: string, changes: [Editor, 'lead' | 'sponsor'][]) {
  const id = projectId(pair.index);
  const project = await read<PrismProject>(page, 'projects/' + id);
  check(project.id === id && project.lead === leadValue(pair) && project.sponsor === sponsor,
    'A stored project field differs from the acknowledged edit');
  const history = await read<AuditPage>(page, 'audit?record=' + id);
  const [creation, ...updates] = history.entries.slice().reverse();
  check(history.next === null && creation?.action === 'create' && updates.length === changes.length,
    'Missing or extra audit entries');
  for (const [i, [editor, field]] of changes.entries()) {
    const row = updates[i]!;
    check(row.recordId === id && row.entity === 'projects' && row.action === 'update' && row.actor === editor.actor
      && row.fields.split(',').includes(field), 'Wrong project, actor or field in audit receipt');
  }
  return { history, project };
}

function competitors(pair: Pair, base: string, round = (e: Editor) => e.patches) {
  const a = round(pair.lead)[0];
  const b = round(pair.sponsor)[0];
  check(a && b && a.base === base && b.base === base && [a.status, b.status].sort().join() === '200,409',
    'Expected two editors saving the same version, one accepted and one stale');
  return a.status === 200 ? [pair.lead, pair.sponsor] as const : [pair.sponsor, pair.lead] as const;
}

async function exercise(pairs: Pair[], before: PrismProject[]) {
  const all = pairs.flatMap(({ lead, sponsor }) => [lead, sponsor]);
  const owner = all[0]!.page;
  phase = 'opening the same project in each pair of profiles';
  await Promise.all(pairs.flatMap((pair) => [pair.lead, pair.sponsor].map(async (editor) => {
    await openForm(editor.page, pair.index, 'Original lead', 'Original sponsor');
    if (editor === pair.lead) await editor.page.getByLabel('Lead').fill(leadValue(pair));
    else await editor.page.getByLabel('Sponsor').fill(sponsorValue(pair));
  })));

  phase = 'saving distinct fields';
  // Every form is open and dirty before any Save is clicked. Only the application retries.
  await Promise.all(all.map(async ({ page }) => { await save(page); await edit(page).waitFor(); }));
  const first = await Promise.all(pairs.map(async (pair) => {
    const original = before.find((p) => p.id === projectId(pair.index))!;
    const [accepted, stale] = competitors(pair, original.updatedAt);
    check(accepted.patches.length === 1 && stale.patches.length === 2 && stale.patches[1]?.status === 200,
      'Expected one successful automatic retry');
    const changes: [Editor, 'lead' | 'sponsor'][] = [accepted, stale].map((e) => [e, e === pair.lead ? 'lead' : 'sponsor']);
    const { project } = await record(owner, pair, sponsorValue(pair), changes);
    return { pair, changes, base: project.updatedAt };
  }));

  phase = 'saving competing sponsors';
  await Promise.all(pairs.flatMap((pair) => [pair.lead, pair.sponsor].map(async (editor) => {
    await openForm(editor.page, pair.index, leadValue(pair), sponsorValue(pair));
    await editor.page.getByLabel('Sponsor').fill(draft(editor));
  })));
  await Promise.all(all.map(async ({ page }) => {
    const alert = page.getByRole('alert').filter({ hasText: 'someone else changed the same fields' });
    await save(page);
    await edit(page).or(alert).waitFor();
  }));
  phase = 'verifying the refusal and preserving both drafts';
  return Promise.all(first.map(async ({ pair, changes, base }) => {
    const [winner, other] = competitors(pair, base, secondRound);
    check(secondRound(winner).length === 1 && secondRound(other).length === 1, 'Unexpected second save before resolution');
    const alert = other.page.getByRole('alert').filter({ hasText: 'someone else changed the same fields' });
    check((await alert.textContent())?.includes(draft(winner)) && await other.page.getByLabel('Sponsor').inputValue() === draft(other),
      'Conflict did not show the saved value and retain the unsaved draft');
    changes.push([winner, 'sponsor']);
    const { project } = await record(owner, pair, draft(winner), changes);
    const agreed = draft(winner) + ' and ' + draft(other);
    await other.page.getByLabel('Sponsor').fill(agreed);
    await save(other.page);
    await edit(other.page).waitFor();
    check(secondRound(winner).length === 1 && secondRound(other).length === 2 && secondRound(other)[1]?.status === 200
      && secondRound(other)[1]?.base === project.updatedAt,
      'Expected only the explicit resolution to be saved');
    changes.push([other, 'sponsor']);
    const { history } = await record(owner, pair, agreed, changes);
    return { pair, agreed, history };
  }));
}

async function main() {
  const { values } = parseArgs({ options: {
    pairs: { type: 'string', default: '2' }, projects: { type: 'string', default: '20' },
    'build-dir': { type: 'string', default: '.next/standalone' },
  } });
  const count = Number(values.pairs);
  const size = Number(values.projects);
  check(Number.isInteger(count) && count >= 1 && count <= 8, 'Choose 1 to 8 pairs');
  check(Number.isInteger(size) && size >= count && size <= 1000, 'Choose at least one project per pair, up to 1000');
  const build = resolve(values['build-dir']);
  check(!(await readdir(build)).some((file) => /^\.env($|\.)/.test(file)), 'Use a standalone build without environment files');
  for (const item of ['server.js', 'public', '.next/static', 'drizzle']) await access(join(build, item));
  const port = String(await choosePort());
  const origin = 'http://' + host + ':' + port;
  const directory = await mkdtemp(join(tmpdir(), 'pippin-browser-'));
  const password = secret();
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    HOSTNAME: host, PORT: port, NEXT_TELEMETRY_DISABLED: '1', BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: secret(), PIPPIN_DB: 'file:' + join(directory, 'portfolio.db'),
  };
  let server: ChildProcess | undefined;
  let browser: Browser | undefined;
  const interrupt = () => { process.exitCode = 1; void browser?.close(); void stop(server); };
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  const deadline = setTimeout(interrupt, 10 * 60_000);
  try {
    phase = 'starting the team server and Chromium';
    const file = join(build, 'server.js');
    server = spawn(process.execPath, [file], { stdio: 'ignore', env: { ...env, PIPPIN_OWNER_EMAIL: ownerEmail } });
    await ready(server, origin);
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
    browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}) });
    phase = 'creating the fictional owner';
    const owner = await profile(browser, origin, 0, password);
    const editors = [owner];
    for (let i = 1; i < 2 * count; i++) {
      phase = 'creating invited editor ' + i;
      // Each signup is an ordinary request from the same machine. Space them out.
      await pause(3500);
      const invite = await owner.page.request.post('/api/dal/invites', {
        headers: { origin }, data: { role: 'director' }, maxRedirects: 0,
      });
      check(invite.status() === 201, 'Invite returned ' + invite.status());
      editors.push(await profile(browser, origin, i, secret(), { invite: (await invite.json()).token }));
    }
    check(new Set(editors.map((e) => e.actor)).size === editors.length, 'Expected distinct editors');
    phase = 'loading the fictional portfolio';
    const { versions } = await read<TeamVersions>(owner.page, 'versions');
    const seed = await owner.page.request.post('/api/dal/replace-all', {
      headers: { origin, [READ_VERSIONS_HEADER]: JSON.stringify(versions) }, data: sample(size), maxRedirects: 0,
    });
    check(seed.ok(), 'Portfolio import returned ' + seed.status());
    const before = await projects(owner.page);
    check(before.length === size, 'Incomplete import');
    const pairs = Array.from({ length: count }, (_, index) => ({
      index, lead: editors[index * 2]!, sponsor: editors[index * 2 + 1]!,
    }));
    const started = Date.now();
    const results = await exercise(pairs, before);
    const elapsedMs = Date.now() - started;
    const after = await projects(owner.page);
    const expected = before.map((original, i) => {
      const edited = results.find(({ pair }) => projectId(pair.index) === original.id);
      return edited ? { ...original, lead: leadValue(edited.pair), sponsor: edited.agreed, updatedAt: after[i]?.updatedAt } : original;
    });
    check(isDeepStrictEqual(expected, after), 'Unexpected project changes');

    phase = 'restarting and signing in again';
    await Promise.all(editors.map((e) => e.page.context().close()));
    for (const editor of editors) editor.verify();
    const acknowledgedEdits = editors.flatMap((e) => e.patches).filter((p) => p.status === 200).length;
    const matchingAuditUpdates = results.flatMap((r) => r.history.entries).filter((e) => e.action === 'update').length;
    check(acknowledgedEdits === matchingAuditUpdates && acknowledgedEdits === 4 * count, 'Unmatched save');
    await stop(server);
    check(!process.exitCode, 'Interrupted');
    server = spawn(process.execPath, [file], { stdio: 'ignore', env });
    await ready(server, origin);
    const fresh = await profile(browser, origin, 0, password, { returning: true });
    check(fresh.actor === owner.actor, 'Sign-in returned a different owner');
    phase = 'comparing projects and audit entries after restart';
    check(isDeepStrictEqual(after, await projects(fresh.page)), 'Persisted portfolio changed');
    for (const { pair, agreed, history } of results) {
      const persisted = await read<AuditPage>(fresh.page, 'audit?record=' + projectId(pair.index));
      check(isDeepStrictEqual(history, persisted), 'Persisted audit trail changed');
      await openForm(fresh.page, pair.index, leadValue(pair), agreed);
    }
    fresh.verify();
    check(!process.exitCode, 'Interrupted');
    console.log(JSON.stringify({ editors: editors.length, projects: size, sharedProjects: count, elapsedMs,
      automaticRetries: count, conflictsResolvedInForm: count, acknowledgedEdits, matchingAuditUpdates, restartVerified: true }));
  } finally {
    clearTimeout(deadline);
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
    try { await browser?.close(); } finally {
      await stop(server);
      await rm(directory, { force: true, recursive: true });
    }
  }
}

main().catch((error: unknown) => {
  console.error('Browser rehearsal failed while ' + phase + (error instanceof Failure ? '. ' + error.message : '.'));
  process.exitCode = 1;
});
