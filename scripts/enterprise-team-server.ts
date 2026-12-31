/** Start only a trusted local build and keep the team's secrets out of diagnostics. */
import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { access, readdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

export const host = '127.0.0.1';

export class Failure extends Error {}
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Failure(message);
}

export async function checkBuild(build: string) {
  check(!(await readdir(build)).some((file) => /^\.env($|\.)/.test(file)), 'Use a standalone build without environment files');
  for (const item of ['server.js', 'public', '.next/static', 'drizzle']) await access(join(build, item));
}

export async function choosePort() {
  const server = createServer().listen(0, host);
  await once(server, 'listening');
  const address = server.address();
  await new Promise<void>((done) => server.close(() => done()));
  check(address && typeof address === 'object', 'No loopback port');
  return address.port;
}

export async function stop(child: ChildProcess | undefined) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const finished = once(child, 'exit');
  child.kill();
  const timeout = setTimeout(() => child.kill('SIGKILL'), 5000);
  try { await finished; } finally { clearTimeout(timeout); }
}

export async function ready(child: ChildProcess, origin: string) {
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
