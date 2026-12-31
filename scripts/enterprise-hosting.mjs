#!/usr/bin/env node
// One fixed hostname, team-mode process, network and database per company.
// The generated Compose plan contains variable references only.
const logging = { driver: 'json-file', options: { 'max-size': '10m', 'max-file': '3' } };

function readCompanies(args) {
  const ids = new Set();
  const hosts = new Set();
  if (!args.length) throw new Error('Provide at least one company as id=hostname.');
  return args.map((arg) => {
    const [id, host, extra] = arg.split('=');
    const labels = host?.split('.') ?? [];
    if (!/^[a-z][a-z0-9-]{0,30}[a-z0-9]$|^[a-z]$/.test(id) || extra !== undefined ||
      !host || host.length > 253 || labels.length < 2 || !/^[a-z]{2,63}$/.test(labels.at(-1)) ||
      !labels.every((part) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) {
      throw new Error('Use a lowercase company ID and a fixed DNS name, e.g. north=north.example.test.');
    }
    if (ids.has(id) || hosts.has(host)) throw new Error('Each company ID and hostname must be unique.');
    ids.add(id);
    hosts.add(host);
    return { id, host, prefix: id.toUpperCase().replaceAll('-', '_') + '_' };
  });
}

function checkEnvironment(companies) {
  const secrets = new Set();
  for (const { prefix } of companies) {
    const value = (key) => process.env[prefix + key];
    const auth = value('BETTER_AUTH_SECRET');
    if (!auth || auth.length < 32 || /\s/.test(auth)) {
      throw new Error(prefix + 'BETTER_AUTH_SECRET requires at least 32 characters without whitespace.');
    }
    const issuer = value('PIPPIN_OIDC_ISSUER');
    const clientId = value('PIPPIN_OIDC_CLIENT_ID');
    const clientSecret = value('PIPPIN_OIDC_CLIENT_SECRET');
    const directory = value('PIPPIN_DIRECTORY_TOKEN');
    if (issuer || clientId || clientSecret || directory) {
      const url = issuer && URL.canParse(issuer) ? new URL(issuer) : null;
      if (!url || url.protocol !== 'https:' || url.search || url.hash || url.username || url.password || !clientId || !clientSecret) {
        throw new Error(prefix + 'PIPPIN_OIDC settings require an HTTPS issuer, client ID and client secret.');
      }
      if (directory && directory.length < 32) throw new Error(prefix + 'PIPPIN_DIRECTORY_TOKEN requires at least 32 characters.');
    }
    for (const secret of [auth, clientSecret, directory]) {
      if (!secret) continue;
      if (secrets.has(secret)) throw new Error('Use a different secret for each company and purpose.');
      secrets.add(secret);
    }
  }
}

function hostingPlan(companies) {
  const routes = companies.map(({ id, host }) => host + ' {\n  reverse_proxy app-' + id + ':3000\n}\n').join('\n');
  const services = {
    caddy: {
      image: 'caddy:2-alpine',
      restart: 'unless-stopped',
      logging,
      ports: ['80:80', '443:443'],
      networks: companies.map(({ id }) => 'net-' + id),
      configs: [{ source: 'routes', target: '/etc/caddy/Caddyfile' }],
      volumes: ['certificates:/data'],
    },
  };
  const networks = {};
  const volumes = { certificates: {} };
  for (const { id, host, prefix } of companies) {
    const optional = (key) => '${' + prefix + key + ':-}';
    networks['net-' + id] = { driver: 'bridge' };
    volumes['db-' + id] = {};
    services['app-' + id] = {
      build: { context: '.', args: { NEXT_PUBLIC_AUTH_ENABLED: 'true', GIT_SHA: '${GIT_SHA:-}' } },
      restart: 'unless-stopped',
      logging,
      networks: ['net-' + id],
      volumes: ['db-' + id + ':/data'],
      environment: {
        PIPPIN_DB: 'file:/data/portfolio.db',
        PIPPIN_SITE_URL: 'https://' + host,
        BETTER_AUTH_URL: 'https://' + host,
        BETTER_AUTH_SECRET: '${' + prefix + 'BETTER_AUTH_SECRET:?Set a separate secret for this company}',
        PIPPIN_OWNER_EMAIL: optional('PIPPIN_OWNER_EMAIL'),
        PIPPIN_TRUSTED_IP_HEADER: 'x-forwarded-for',
        PIPPIN_OIDC_ISSUER: optional('PIPPIN_OIDC_ISSUER'),
        PIPPIN_OIDC_CLIENT_ID: optional('PIPPIN_OIDC_CLIENT_ID'),
        PIPPIN_OIDC_CLIENT_SECRET: optional('PIPPIN_OIDC_CLIENT_SECRET'),
        PIPPIN_DIRECTORY_TOKEN: optional('PIPPIN_DIRECTORY_TOKEN'),
      },
      healthcheck: {
        test: ['CMD', 'node', '-e', [
          "fetch('http://127.0.0.1:3000/api/ready')",
          ".then(response => response.json())",
          ".then(body => process.exit(body.status === 'ready' && body.mode === 'db' && body.authEnabled ? 0 : 1))",
          '.catch(() => process.exit(1))',
        ].join('')],
        interval: '10s', timeout: '5s', retries: 10, start_period: '30s',
      },
    };
  }
  return { name: 'pippin-enterprise', services, networks, volumes, configs: { routes: { content: routes } } };
}

const args = process.argv.slice(2);
const check = args[0] === '--check';
try {
  const companies = readCompanies(check ? args.slice(1) : args);
  if (check) checkEnvironment(companies);
  else process.stdout.write(JSON.stringify(hostingPlan(companies), null, 2) + '\n');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
