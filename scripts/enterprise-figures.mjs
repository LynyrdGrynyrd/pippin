// From the repository root, run node scripts/enterprise-figures.mjs with dependencies installed.
import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const baseline = '44671a1b7f780e02e06390a6976a0e6d87181ff3';
const collector = join(import.meta.dirname, 'enterprise-figure-data.ts');
const root = process.cwd();

function collect(cwd, script) {
  return new Promise((resolve, reject) => {
    const child = fork(script, [], {
      cwd, execArgv: ['--import', 'tsx'], serialization: 'advanced', timeout: 120_000,
      env: { NODE_ENV: 'test', TZ: 'UTC' },
    });
    let data;
    child.on('error', reject);
    child.on('message', (message) => { data = message; });
    child.on('exit', (code) => {
      if (code === 0 && data) resolve(data);
      else reject(new Error('Could not recalculate the demo portfolios'));
    });
  });
}

function compare(original, current) {
  const numbers = {};
  const differences = [];
  let additions = 0;
  function visit(before, after, path) {
    const group = path.split('.')[1];
    if (typeof before === 'number') {
      assert(Number.isFinite(before), 'Non-finite reference value at ' + path);
      numbers[group] = (numbers[group] ?? 0) + 1;
    }
    if (!before || typeof before !== 'object' || !after || typeof after !== 'object' || Array.isArray(before) !== Array.isArray(after)) {
      if (!Object.is(before, after)) differences.push(path);
      return;
    }
    assert([Object.prototype, Array.prototype].includes(Object.getPrototypeOf(before)), 'Unsupported output at ' + path);
    if (Object.getPrototypeOf(before) !== Object.getPrototypeOf(after)) {
      differences.push(path);
      return;
    }
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const field = path ? path + '.' + key : key;
      // The later optional launch reference has no equivalent in version 0.10.0.
      if (!Object.hasOwn(before, key) && after[key] === null && /^\w+\.api\.(?:details\.[^.]+\.project|projects\.projects\.\d+)\.launchReference$/.test(field)) {
        additions++;
        continue;
      }
      if (!Object.hasOwn(before, key) || !Object.hasOwn(after, key)) differences.push(field);
      else visit(before[key], after[key], field);
    }
  }
  visit(original, current, '');
  if (differences.length) {
    console.error('Mismatched paths', differences.length, differences.slice(0, 12));
    process.exitCode = 1;
    return;
  }
  const demos = Object.values(original);
  const projects = demos.flatMap((demo) => Object.values(demo.projects));
  const simulations = demos.flatMap((demo) => Object.values(demo.simulation)).filter(Boolean);
  assert(demos.length === 2 && projects.length && simulations.length);
  console.log('PASS', {
    baseline: baseline.slice(0, 7), portfolios: demos.length, projects: projects.length,
    evaluations: projects.reduce((count, entry) => count + entry.project.prismEvaluations.length, 0),
    simulations: simulations.length, samples: simulations.reduce((sum, run) => sum + run.ecvSamples.length, 0),
    numericFields: numbers, addedLaunchReferences: additions,
  });
}

const folder = mkdtempSync(join(tmpdir(), 'pippin-baseline-'));
try {
  // Only local sources. Each revision resolves its own @/ aliases with the same installed dependencies.
  const archive = join(folder, 'baseline.tar');
  execFileSync('git', ['archive', '--format=tar', '--output', archive, baseline], { env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } });
  execFileSync('tar', ['-xf', archive, '-C', folder]);
  symlinkSync(join(root, 'node_modules'), join(folder, 'node_modules'), 'dir');
  const oldCollector = join(folder, 'scripts', 'enterprise-figure-data.ts');
  copyFileSync(collector, oldCollector);
  const original = await collect(folder, oldCollector);
  const current = await collect(root, collector);
  compare(original, current);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
