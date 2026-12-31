# Host several companies

Each company gets a Pippin team server, a private Docker bridge and a volume for its SQLite database and daily copies. Caddy connects each listed hostname to its own server. Only Caddy publishes ports 80 and 443. The bridge allows outbound connections for company sign-in.

The Docker host, its operators and Caddy are shared. Anyone administering the host can access every company on it. Use a dedicated host and a separate plan for a company that needs its own infrastructure. The generated plan is an opt-in pilot configuration. Browser mode and the [single-team setup](self-hosting.md) work independently.

## Check the plan offline

Run from the checkout root with Node and Docker Compose 2.23.1 or later. These fictional domains illustrate the mapping. The generator writes a Compose file in JSON syntax with secret references only. Keep it outside the checkout. Use a fresh output path.

```sh
node scripts/enterprise-hosting.mjs north=north.example.test south=south.example.test > ../pilot.compose.json
docker compose --project-directory . -f ../pilot.compose.json config --no-interpolate --quiet
```

Use a permanent lowercase company ID starting with a letter, up to 32 letters, digits or interior hyphens. Each ID and hostname must appear exactly once. Keep the ID with that company through domain changes and upgrades. Reusing an ID assigns its existing data volume to the new route. The Compose project name is `pippin-enterprise`.

## Supply company settings

Inject variables into the operator's shell through a private secret manager. The prefix is the uppercase ID with hyphens changed to underscores, followed by an underscore. For `north`, use the names below. For `south`, use `SOUTH_` in place of `NORTH_`.

| Variable | Use |
| --- | --- |
| `NORTH_BETTER_AUTH_SECRET` | A unique random value of at least 32 characters without whitespace. Preserve it with this company's recovery material. |
| `NORTH_PIPPIN_OWNER_EMAIL` | Required for an empty database. Only this account can claim the first director role. Remove it after enrollment and recreate this service. |
| `NORTH_PIPPIN_OIDC_ISSUER` | Optional company sign-in. Supply the exact HTTPS issuer and both client settings. |
| `NORTH_PIPPIN_OIDC_CLIENT_ID` | The company's OIDC application ID. |
| `NORTH_PIPPIN_OIDC_CLIENT_SECRET` | A client secret issued for this company alone. |
| `NORTH_PIPPIN_DIRECTORY_TOKEN` | Optional directory provisioning with company sign-in. Use a separate random value of at least 32 characters. |

Run both checks in the same environment. The first checks for missing or reused secrets and incomplete identity settings. Quiet mode keeps the resolved configuration out of logs. Each service checks for the owner on its own first start.

```sh
node scripts/enterprise-hosting.mjs --check north=north.example.test south=south.example.test
docker compose --project-directory . -f ../pilot.compose.json config --quiet
```

## Start an approved pilot

Use the approved domains in both the plan and the checks. Arrange DNS and host access for the intended audience before starting Caddy. It requests TLS certificates for those names. Restrict access to the initial director during enrollment. The app builds from this checkout's Dockerfile with team sign-in enabled.

```sh
docker compose --project-directory . -f ../pilot.compose.json up -d --build --wait
```

Check each hostname's `/api/ready` for HTTP 200, `status` equal to `ready`, `mode` equal to `db` and `authEnabled` equal to `true`. Complete first sign-up separately for each company. After removing the owner variable for North, apply the change with the following command.

```sh
docker compose --project-directory . -f ../pilot.compose.json up -d --wait app-north
```

## Operate one company at a time

Follow [backup, restore and rollback](self-hosting.md#back-up) with the same Compose options and the company's service name in place of `app`. Store each company's verified copies in its own restricted backup location. For example, with a new file in North's backup folder, run

```sh
umask 077
docker compose --project-directory . -f ../pilot.compose.json exec -T app-north node team-admin.mjs backup > ../north-copy.db
docker compose --project-directory . -f ../pilot.compose.json exec -T app-north node team-admin.mjs check - < ../north-copy.db
```

Rehearse a restore on an isolated machine using that company's original secret. Before an upgrade, record the revision and verify a backup per company. For retirement, take the service down, remove its hostname from the next plan, and retain the volume and backups according to the company's retention agreement.

## Rehearse two companies locally

With development dependencies installed, run the following from the checkout root. Skip the first command if the current standalone build already has team sign-in enabled.

```sh
NEXT_PUBLIC_AUTH_ENABLED=true npm run build
node scripts/enterprise-companies.mjs
```

The check starts two production processes on separate loopback ports. Each gets a temporary SQLite directory, random credentials and a fictional director. Each director submits an idea. The check reads the member list, ideas and audit history through the app, then restarts each server without its owner setting. It signs in again and compares the records, including the audit actor's ID and name.

Expect four lines showing North and South creating and reloading their ideas. The script stops both processes and removes its temporary data. This exercises the team servers offline. Verify Docker networking, Caddy routing and TLS separately on the approved pilot.
