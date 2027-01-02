# Public demo and release checklist

Netlify deploys application changes on `main` to [the public demo](https://prism-os.netlify.app). It runs in browser mode with no accounts or database. Netlify skips changes limited to documentation, tests and CI. Record the commit under test, date and links to checks. Keep private settings, logs with user data and environment values out of public comments.

## Last verified deployment

On 2027-01-02, the live demo reported `v0.12.0` (`73e8f1d8aeeb9478707285bd1e793acdf3985833`, `mode: "localStorage"`, `authEnabled: false`). All six [PR #115 CI checks](https://github.com/LynyrdGrynyrd/pippin/actions/runs/53306762436) passed (`quality`, `docker-smoke` x86 + ARM, `e2e`, `engines-e2e`, `db-e2e`) and all six [v0.12.0 release jobs](https://github.com/LynyrdGrynyrd/pippin/actions/runs/53310150339) published GHCR images and MCP assets (`pippin-mcp.mjs`, `pippin-mcp-licenses.md`). Live HTTP checks confirmed HSTS (`max-age=31536000; includeSubDomains; preload`), no `x-powered-by`/`x-nonce`, `404` on `/sign-in`, `/sign-up`, `/auth/mfa-setup`, and `/_next/image`, `Disallow: /` in `/robots.txt`, and `POST /api/ai/prism-score` returning `403` cross-origin and `400` without `x-provider-api-key` (both `cache-control: no-store`). Live Playwright checks passed `e2e/production-smoke.spec.ts` (including all 18 methodology pages on retry with `--timeout=90000`, 1 local-output check skipped) and `e2e/walkthrough.spec.ts` (2/2).

Earlier record: on 2026-12-28 (`9b7a29b8`, [PR #54](https://github.com/LynyrdGrynyrd/pippin/pull/54)). The checklist below covers future builds. The owner still needs to confirm private operations, the timed rehearsal and sign-off in section 5.

## 1. Build

- [ ] From the repository root, verify the browser build has no auth or database configuration in the environment or local env files. `node -p "Object.keys(process.env).filter(k => /^(PIPPIN_DB|NEXT_PUBLIC_AUTH_ENABLED|BETTER_AUTH_)/.test(k))"` should show an empty list.
- [ ] `npm ci && npm run verify` passes.
- [ ] `npm run test:e2e` passes. It builds the app and serves it with `npm start`.

## 2. Config

Start a local production build. Set `BASE=http://localhost:3000` in a second terminal for the checks.

```bash
PIPPIN_SITE_URL=http://localhost:3000 npm run build && HOSTNAME=localhost PORT=3000 PIPPIN_SITE_URL=http://localhost:3000 npm start
```

| Done | Check (pre-launch finding, roadmap item) | Command | Expect |
|-|-|-|-|
| [ ] | Auth is on only for `true`; `.env.example` keeps auth and database lines commented (F4, X-10) | `grep -c "=== 'true'" platform/runtime/auth-flag.ts; grep -cE '^(PIPPIN_DB\|NEXT_PUBLIC_AUTH_ENABLED)=' .env.example` | `1`, then `0` |
| [ ] | HSTS, no `X-Powered-By`, no echoed nonce (F5, X-10) | `curl -sI $BASE/dashboard \| grep -iE '^(strict-transport-security\|x-powered-by\|x-nonce):'` | only `strict-transport-security: max-age=63072000; includeSubDomains` (on Netlify: its own `max-age=31536000; includeSubDomains; preload`) |
| [ ] | Zod runs jitless, so the CSP sees no eval (F6, X-10) | `grep -c 'jitless: true' shared/lib/zod.ts` | `1`; `e2e/production-smoke.spec.ts` passed in step 1 |
| [ ] | Auth pages answer 404 (F7, X-10) | `for p in sign-in sign-up auth/mfa-setup; do curl -s -o /dev/null -w "$p %{http_code}\n" $BASE/$p; done` | three `404` |
| [ ] | Global error page, server error log, health probe (F8, X-11) | `ls app/global-error.tsx instrumentation.ts; curl -s $BASE/api/health` | both files; `"mode":"localStorage"` and `"authEnabled":false` |
| [ ] | Image optimizer off (F9, X-11) | `curl -s -o /dev/null -w "%{http_code}\n" "$BASE/_next/image?url=%2Ficon-512.png&w=640&q=75"` | `404` |
| [ ] | sharp and libvips left out of the output, licences logged (F10, X-11) | `find .next/standalone -path '*@img*' -o -path '*node_modules/sharp*' \| wc -l; grep -cE 'sharp\|caniuse-lite' docs/architecture/dependency-audit.md` | `0`, then `2` |
| [ ] | The data-in-browser notice (F12, X-08) | `grep -c 'Your data stays in this browser' composition/data/ui/DemoDataBanner.tsx` | `1`; `e2e/first-visit.spec.ts` passed in step 1 |
| [ ] | Clear All removes the reviewer name (F13, X-08) | `npx vitest run composition/data/__tests__/replace-all.test.ts -t 'reviewer name'` | 1 passed |
| [ ] | No indexing, absolute share URL, plain card (F14, X-11) | `curl -s $BASE/robots.txt; curl -s $BASE/ \| grep -oE '(og:url\|twitter:card)" content="[^"]*"'` | `Disallow: /`; og:url is `PIPPIN_SITE_URL`; card `summary` |
| [ ] | `.observer.lock` untracked (F16, X-11) | `git ls-files .observer.lock` | nothing |
| [ ] | Dependency advisories (F17, X-11) | `npm audit --omit=dev --audit-level=high` and `ls .github/dependabot.yml` | Both exit 0. Record any lower-severity advisories separately. |
| [ ] | Startup work off the first paint (PERF-2, X-12) | `e2e/first-paint.spec.ts` in step 1 | passed |
| [ ] | Data safety: a confirm before every replace, rollback when a write fails, a complete export (F1, F11, F18, S1, S4, S5; X-08, X-09) | `npx vitest run composition/data`; `e2e/persistence.spec.ts` in step 1 | all passed |

## 3. Content

- [ ] Review changes since the last deployment against the [changelog](../../CHANGELOG.md), including export format and database migrations.
- [ ] Run `git grep -n "Stage[-]Gate" -- app modules composition shared`. Confirm that each occurrence is in a citation, a code comment, a trademark notice or a test of one of those uses.
- [ ] The owner checks the sample data and screenshots against a private list of real company and employer names. Keep the list and any matches private.
- [ ] Report 09 is not committed: `git ls-files docs/research/09-competitive-landscape.md; git status --short | grep 09-competitive` prints nothing.
- [ ] The GitHub links on the landing page open publicly. Research PDFs stay out of the repository (F3). Use a GitHub no-reply address for commits (F15).
- [ ] The company logos stay (F2, owner decision 2026-12-09).

## 4. Verify the deployed site

Use the production URL in `BASE`. Confirm the serving commit after Netlify finishes. If a documentation-only merge skipped the build, compare with the most recent application deployment.

```bash
BASE=https://prism-os.netlify.app
curl -fsS "$BASE/api/ready"
PLAYWRIGHT_BASE_URL="$BASE" npx playwright test e2e/production-smoke.spec.ts e2e/walkthrough.spec.ts
```

- [ ] Readiness returns HTTP 200, `status` is `ready`, `mode` is `localStorage`, `authEnabled` is false and `gitSha` matches the deployed commit.
- [ ] Confirm the section 2 header, robots, image and share-card checks on production. The share URL should match `BASE`. Netlify supplies the site's URL automatically or the owner can set `PIPPIN_SITE_URL` explicitly.
- [ ] The production smoke checks and walkthrough pass. In a fresh browser profile, the sample Pipeline lists 11 projects. Confirm that the sample review prints on two Letter pages.

## 5. Owner checks and sign-off

- [ ] Confirm the site uses `netlify.toml` and the Next.js plugin. Verify a Netlify spend cap or usage alert with a named recipient (F9). A usage alert alone does not stop charges.
- [ ] Confirm a monitor outside Netlify detects failures on `/api/health`, including the wrong app mode, and somebody receives alerts (F8). Record the owner and last alert test.
- [ ] Time a [walkthrough](walkthrough.md) with a fresh profile. Record the time and any wrong turns. The target is under 2 minutes 15 seconds.
- [ ] Record sign-off against the verified commit and reconcile any remaining items in #54. Deploying the site does not grant approval to publish packages.

### Optional hourly monitor

In the upstream repository, run **Actions → Demo uptime → Run workflow** once. Enable failed-run notifications for GitHub Actions and confirm the recipient. To opt in to scheduled checks, set the repository variable `PIPPIN_DEMO_MONITOR` to `true` under **Settings → Secrets and variables → Actions → Variables**. Remove the variable to stop scheduled checks. No secret or service account is needed.

The [workflow](../../.github/workflows/demo-uptime.yml) checks the public site at minute 17 of each hour. Three failed attempts, ten seconds apart, fail the job. Scheduled Actions may run late or stop after repository inactivity. Use a dedicated external monitor if you need guaranteed paging or faster detection.

## 6. Distribute packages separately

- [ ] Record the intended version, commit and release notes. Confirm the [migration and rollback plan](../self-hosting.md#update) with a restored test backup.
- [ ] Run the **Release** workflow manually at the candidate revision. It builds and smoke-tests both browser and team images on x86-64 and ARM64. It builds the MCP bundle. Manual runs do not publish.
- [ ] Check `npm run build:mcp` locally. Verify that `dist/pippin-mcp.mjs` can read a fresh sample export, that the returned counts match the app and that `dist/pippin-mcp-licenses.md` accompanies it.
- [ ] After approval, confirm the published GitHub release matches the package version, both versioned images support both architectures and both MCP files appear on the release. A working Netlify deployment alone cannot establish package availability.
