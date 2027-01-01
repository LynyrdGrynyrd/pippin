# Workspace setup

Open **Enterprise → Workspace setup** at `/enterprise#setup`. The checklist reads the portfolio each time it changes. There are no completion switches and nothing is saved by visiting the page. A step can reopen after a project changes, an assignment ends, a review is undone or a snapshot is removed.

## First working portfolio

1. Add an open project in Pipeline or bring project files through Migration. The checklist excludes the built-in sample project IDs, even in a mixed portfolio. It cannot identify fictional projects someone added separately.
2. Give each open project a lead. The link takes an editor to the first missing lead.
3. Check Financials on the first project with missing or provisional inputs. This step covers product projects with ECV gates 2 through 5 before Post-Launch. A confirmed negative value counts as an estimate. The setup checklist gives no funding recommendation. If the open projects are all outside this scope, the total leaves this step out.
4. Book an assignment on an open project for this week or later in Capacity. This counts the first booking. Check coverage and conflicts separately.
5. Open a gate meeting. The step counts any recorded decision on a project that is still in the workspace, even if the decision closed it. The approval count includes Go and Conditional Go only.
6. Save a named snapshot in Portfolio History. The latest capture must include every currently open project counted in setup. This checks coverage by ID. Follow **Executive dashboard** to see changes since then. A failed snapshot read offers a retry. If gate history is unavailable, the checklist marks that step unavailable.

These are operational checks. They cannot establish the quality of a business case, the completeness of staffing, customer adoption or production readiness.

## Access and backups

Browser mode stores the working copy in the current browser profile. Use **Export backup** for the portfolio JSON. Keep it private and restore it through Settings → Data Management.

In experimental team mode, use **Account security** for your own security settings. Directors can expand **Manage roles and invites** to use the same controls as Settings → Team. This opens member details and pending invitations on demand. Director access is required by the server. A staffing entry grants no account access. Close the panel before presenting. Its contents are excluded from Enterprise printouts.

- **Viewer** can read and export reports and submit ideas.
- **Evaluator** can also add their own scores.
- **Director** can edit projects and settings, record decisions and manage other members.

Copy a new invitation before closing the panel and share it privately. A link works once and expires after seven days. It does not establish that someone joined. Membership and invitations stay outside the completion count. Team operators should also follow the [database backup and recovery instructions](self-hosting.md#back-up).
