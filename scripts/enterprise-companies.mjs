// Exercise the production team server on loopback only. See docs/enterprise-hosting.md.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { access, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { request } from '@playwright/test';

const host = '127.0.0.1';
const build = resolve('.next/standalone/server.js');
const secret = () => randomBytes(32).toString('hex');

async function choosePort() {
  const server = createServer().listen(0, host);
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

async function start(company, firstRun) {
  company.port ??= await choosePort();
  if (process.exitCode) throw new Error('Company check interrupted.');
  const origin = 'http://' + host + ':' + company.port;
  // Keep the developer's database, secrets and identity provider out of this run.
  const child = spawn(process.execPath, [build], {
    stdio: 'ignore',
    env: {
      HOSTNAME: host, PORT: String(company.port), NEXT_TELEMETRY_DISABLED: '1',
      BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: company.secret,
      PIPPIN_DB: 'file:' + join(company.directory, 'portfolio.db'),
      ...(firstRun ? { PIPPIN_OWNER_EMAIL: company.email } : {}),
    },
  });
  company.child = child;
  await once(child, 'spawn');
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    assert(child.exitCode === null && child.signalCode === null, company.id + ' server exited during startup');
    const ready = await fetch(origin + '/api/ready', {
      redirect: 'error', signal: AbortSignal.timeout(10_000),
    }).then((response) => response.ok ? response.json() : null).catch(() => null);
    if (ready) {
      assert(ready.status === 'ready' && ready.mode === 'db' && ready.authEnabled && ready.nodeEnv === 'production',
        'Build with NEXT_PUBLIC_AUTH_ENABLED=true first.');
      return origin;
    }
    await pause(250);
  }
  throw new Error(company.id + ' server did not become ready.');
}

async function stop({ child }) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const finished = once(child, 'exit');
  child.kill();
  const timeout = setTimeout(() => child.kill('SIGKILL'), 5000);
  try { await finished; } finally { clearTimeout(timeout); }
}

async function exercise(company, firstRun) {
  const origin = await start(company, firstRun);
  // Different ports on the same host need independent cookie jars, like separate browsers.
  const client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin }, maxRedirects: 0 });
  const call = async (path, data) => {
    const response = data ? await client.post(path, { data }) : await client.get(path);
    assert(response.ok(), company.id + ' ' + path + ' returned ' + response.status());
    return response.json();
  };
  const { name, email, password, title } = company;
  const id = company.id + '-idea';
  try {
    if (firstRun) {
      await call('/api/auth/sign-up/email', { name, email, password });
      const now = new Date().toISOString();
      await call('/api/dal/ideas', {
        id, title, description: 'Fictional pilot', submittedBy: name, status: 'submitted',
        submittedAt: now, createdAt: now, updatedAt: now,
      });
    } else {
      await call('/api/auth/sign-in/email', { email, password });
    }
    const members = await call('/api/dal/members');
    assert.deepEqual(members.map((m) => [m.name, m.email, m.role, m.you]), [[name, email, 'director', true]]);
    const ideas = await call('/api/dal/ideas');
    assert.deepEqual(ideas.map((idea) => [idea.id, idea.title, idea.submittedBy]), [[id, title, name]]);
    const audit = await call('/api/dal/audit');
    const changes = audit.entries.filter((entry) => entry.entity === 'ideas');
    assert.deepEqual(changes.map((e) => [e.recordId, e.action, e.actor, e.name]), [[id, 'create', members[0].id, name]]);
    if (firstRun) company.saved = { members, ideas, changes };
    else assert.deepEqual({ members, ideas, changes }, company.saved);
    console.log(company.id, firstRun ? 'created' : 'reloaded', title, 'with director and audit actor', name);
  } finally {
    await client.dispose();
  }
}

await access(build);
const directory = await mkdtemp(join(tmpdir(), 'pippin-companies-'));
const companies = [
  { id: 'north', name: 'Nia Reed', title: 'Harbour lamp' },
  { id: 'south', name: 'Sol Day', title: 'Orchard crate' },
].map((company) => ({
  ...company, email: company.id + '@example.test', password: secret(), secret: secret(),
  directory: join(directory, company.id),
}));
function interrupt() {
  process.exitCode = 1;
  for (const { child } of companies) child?.kill();
}
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);
try {
  for (const company of companies) {
    await mkdir(company.directory);
    await exercise(company, true);
  }
  for (const company of companies) {
    await stop(company);
    await exercise(company, false);
  }
} finally {
  await Promise.all(companies.map(stop));
  await rm(directory, { recursive: true, force: true });
}
