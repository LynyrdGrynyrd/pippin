// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

const north = 'north=north.example.test';
const south = 'south=south.example.test';
const run = (args: string[], env: Record<string, string> = {}) =>
  spawnSync(process.execPath, ['scripts/enterprise-hosting.mjs', ...args], { encoding: 'utf8', env: { NODE_ENV: 'test', ...env } });

describe('company hosting plan', () => {
  it('maps only the listed domains and gives each company a separate network, database volume and secret bindings', () => {
    const secret = randomBytes(32).toString('hex');
    const result = run([north, south], { NORTH_BETTER_AUTH_SECRET: secret });
    expect(result.status).toBe(0);
    expect(result.stdout + result.stderr).not.toContain(secret);
    const { services, networks, volumes, configs } = JSON.parse(result.stdout);
    expect(Object.keys(services).sort()).toEqual(['app-north', 'app-south', 'caddy']);
    expect(services.caddy.ports).toEqual(['80:80', '443:443']);
    expect(services.caddy.networks).toEqual(['net-north', 'net-south']);
    expect(services.caddy.environment).toBeUndefined();
    expect(configs.routes.content).toBe('north.example.test {\n  reverse_proxy app-north:3000\n}\n\nsouth.example.test {\n  reverse_proxy app-south:3000\n}\n');
    for (const name of ['north', 'south']) {
      const app = services['app-' + name];
      expect(app.ports).toBeUndefined();
      expect(app.networks).toEqual(['net-' + name]);
      expect(networks['net-' + name].driver).toBe('bridge');
      expect(app.volumes).toEqual(['db-' + name + ':/data']);
      expect(volumes['db-' + name]).toEqual({});
      expect(app.build.args.NEXT_PUBLIC_AUTH_ENABLED).toBe('true');
      expect(app.environment.BETTER_AUTH_URL).toBe('https://' + name + '.example.test');
      expect(app.environment.PIPPIN_SITE_URL).toBe(app.environment.BETTER_AUTH_URL);
      expect(app.environment.PIPPIN_DB).toBe('file:/data/portfolio.db');
      expect(app.healthcheck.test.join(' ')).toContain('/api/ready');
      for (const key of ['BETTER_AUTH_SECRET', 'PIPPIN_OWNER_EMAIL', 'PIPPIN_OIDC_ISSUER', 'PIPPIN_OIDC_CLIENT_ID', 'PIPPIN_OIDC_CLIENT_SECRET', 'PIPPIN_DIRECTORY_TOKEN']) {
        expect(app.environment[key]).toContain('${' + name.toUpperCase() + '_' + key + ':');
      }
    }
  });

  it('rejects ambiguous routing or names before emitting any plan', () => {
    for (const args of [[], [north, 'other=north.example.test'], [north, 'north=other.example.test'], ['ab=*.example.test'],
      ['ab=https://north.example.test'], ['a_b=example.test'], ['ab=example.test:443'], ['ab=example.test\n']]) {
      const result = run(args);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('company');
    }
  });

  it('checks secret separation and complete identity settings without printing values', () => {
    const first = randomBytes(32).toString('hex');
    const second = randomBytes(32).toString('hex');
    const args = ['--check', north, south];
    const env = { NORTH_BETTER_AUTH_SECRET: first, SOUTH_BETTER_AUTH_SECRET: second };
    expect(run(args, env).status).toBe(0);
    for (const invalid of [{}, { ...env, SOUTH_BETTER_AUTH_SECRET: first }, { ...env, NORTH_PIPPIN_OIDC_CLIENT_SECRET: second }]) {
      const check = run(args, invalid);
      expect(check.status).toBe(1);
      expect(check.stdout + check.stderr).not.toContain(first);
      expect(check.stdout + check.stderr).not.toContain(second);
    }
  });
});
