# Enterprise pilot

Use a fresh browser profile with fictional data. A browser stores its own edits on this origin. A team server stores shared records in one company's database. Keep live records out of a demo. The pilot makes no claim about adoption, price, accuracy on customer files or readiness for production.

## Walk through a gate meeting

1. Open **Enterprise**. On a new Specialty Materials portfolio choose **Plan capacity**. Kenji Watanabe has a shortfall of eight hours. Change the Laser-Marking assignment to eight hours a week and reload. Only assignments to active projects reserve hours. People in this plan are independent of sign-in accounts.
2. Choose **Migration → Try fictional files**. Compare the $160,000 spreadsheet entry with the $180,000 meeting note. Select one or skip the field, review changes, then confirm. Open **Imported sources** to see the location and original excerpt, including the alternative. Check the current financials and use the source link to return. A later manual edit can differ from an imported estimate.
3. Open **Enterprise → Open review**. Check the gate, funding and staffing decisions with the portfolio owner. The [connectors](connectors.md) panel offers a sample workbook and fictional examples independent of the current portfolio.

The reader accepts CSV, TSV and XLSX tables with a Project column, plus labelled text in PPTX, DOCX and TXT. Put the project name first, for example `Project: Harbor Weave`, followed by lines such as `Development cost: $160,000`. Repeat the project name on each slide. Split batches at 20 files, 10 MB or 5,000 inputs. Give each file a distinct name.

Check skipped fields and every conflict. The reader has no OCR or general prose interpretation. It sends no document to a model. A skipped field leaves an existing value alone. The normal project importer calculates derived values using Pippin's own formulas. Project financials keep the latest imported source set for each selected field, up to 250 references per project. Excerpts and filenames travel with project data. Keep the original files separately under the company's retention policy.

Before importing a payoff that would produce an ECV, the workbench checks for missing costs and unconfirmed probabilities at the applicable gate. Supply the missing sources or deselect **Payoff PV** to import the available inputs without the projection. Pippin's usual starting values for a new project are separate from the imported sources.

## Operate a company service

Follow [team setup and recovery](self-hosting.md) and [hosting several companies](enterprise-hosting.md). Give each company a distinct origin, process, database, backup path, identity client and secrets. The reverse proxy selects the service by its fixed hostname. Never switch a database based on a request parameter. The operator and proxy remain shared trust boundaries.

### Company sign-in and directory

Bootstrap a director as in team setup. Supply `PIPPIN_OIDC_ISSUER` (exact HTTPS issuer), `PIPPIN_OIDC_CLIENT_ID` and `PIPPIN_OIDC_CLIENT_SECRET` in the server environment. Register `https://<company host>/api/auth/callback/company` with the provider. Use OIDC discovery with signing keys, authorization code with PKCE and the openid, profile and email scopes. Enable MFA with the provider. Company sign-in matches the issuer and immutable subject. An email match alone cannot join an account. Local sign-in and director invitations remain available.

To provision users, also set a separate random `PIPPIN_DIRECTORY_TOKEN` of at least 32 characters. Configure the directory's SCIM base URL as `https://<company host>/api/scim/v2`. Use a bearer token over HTTPS, suppress request and response logging, and keep credentials outside the repository. This is a subset of SCIM 2.0.

| Operation | Contract |
| --- | --- |
| POST /Users | Set userName to the email and externalId to the exact OIDC subject for this client. An optional displayName is supported. New members start as viewers. The director assigns roles in Settings. |
| GET /Users | Active directory users for this issuer. Supports userName eq "value", startIndex and count, up to 100 per page. |
| GET /Users/{id} | Fetch one directory-managed member by the returned Pippin ID. |
| PATCH /Users/{id} | A single Replace operation with path active and boolean false removes the account, sessions and API tokens. The last director must remain. |
| DELETE /Users/{id} | Same removal. Provision again to return as a viewer with a new ID. |

Group sync, directory renames and dormant account reactivation require further work. Check the subject mapping, callback URL and provisioning requests with a test tenant before relying on automatic removal.

### Audit and recovery

Directors can open **Enterprise → Audit history → View changes** to see recent activity, including sign-ins and session endings. A session can end for several reasons, including removal by a director.

Choose a **Project** by name or enter a **Record ID**, then select **View changes**. The project list shows the current names and includes the ID when names match. Use the ID to find a deleted project's history. **Older changes** moves back 50 events at a time and keeps the filter. **Clear filter** returns to all records.

Migration 0067 begins recording row creation, updates and deletion in the same SQLite transaction as the change. It records actor ID, record ID, operation, time and updated column names. An API actor has an `api:` prefix. Provisioning uses `directory`. Operations outside a request use the related account where available or `system`. The service omits field values, including passwords and source excerpts. History covers writes, with no reconstruction of earlier activity, read log or field-level history inside JSON columns.

The append-only triggers operate within the database. A database administrator controls that file. Maintain protected off-host copies and test restores with the service closed to users. Check membership, current directory state, tokens and sessions after a restore. A JSON export alone omits that state and the audit history.

## Reproduce the local checks

- Compare [figures against 44671a1](enterprise-figures.md) for both sample portfolios.
- Repeat the [browser and team walkthroughs](enterprise-benchmark.md) and check the fictional file reader.
- Run the [concurrent edit and recovery rehearsal](enterprise-rehearsal.md) against a disposable SQLite database.
- Follow the [two-company check](enterprise-hosting.md) to verify separate local services before considering live hosting.

## Evidence required before a live pilot

- Choose hosting, data location and a price to investigate. Confirm interest and current costs with three to five portfolio managers before treating the sales estimate as evidence.
- Obtain approval for test accounts and a file-handling agreement. Have an independent reviewer assess isolation and access controls before any real customer data is used.
- Have an independent evaluator hold the programme records and answer key. Count correct, missed and unsupported numbers and verify every reference. Compare figures against revision `44671a1` in browser and team modes. Keep raw records and keys outside the checkout and logs.
- Exercise live connectors, concurrent browser saves, recovery and backups on the proposed host. Record setup hours, corrections at the first gate meeting and whether the company returns for the next one. Keep synthetic checks separate from customer outcomes.
