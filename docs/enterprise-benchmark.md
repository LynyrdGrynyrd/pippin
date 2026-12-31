# Enterprise pilot checks

These are local checks with fictional data. They measure how long the app takes to show information. They exclude the time a portfolio manager spends interpreting it, preparing a presentation or agreeing a decision.

## Task times

Each cell gives the median in seconds, followed by the range across five trials. These are the first complete timing runs in each configuration.

| Build and mode | Load a pipeline | Prepare a gate meeting | Find a staffing clash |
| --- | ---: | ---: | ---: |
| 0.10.0 · browser | 4.90 (1.94–5.09) | 5.56 (4.24–6.77) | Unavailable |
| Pilot · browser | 4.94 (3.60–6.91) | 7.15 (4.83–9.00) | 2.73 (2.45–3.65) |
| 0.10.0 · team | 3.87 (3.12–10.69) | 6.70 (4.70–10.82) | Unavailable |
| Pilot · team | 6.30 (4.87–8.08) | 11.67 (10.81–13.53) | 5.04 (3.00–8.13) |

The pilot took longer on both shared tasks in this run, especially in team mode. The host had a four-CPU quota and ran other builds and tests. Load varied considerably. Additional baseline checks timed out at the agenda in both modes. Some team server logs recorded a failed session lookup on both revisions. Repeat on an idle machine, alternating builds, before attributing a difference to code or setting a service target.

The run used Linux, Node 24.22.3 and Playwright with headless Chromium 156.0.8078.79 at 1440 × 900, with service workers blocked. It covers one director and the small built-in portfolio, with no external network, company sign-in or concurrent editing. The [team rehearsal](enterprise-rehearsal.md) covers a separate database workload.

## Reproduce the tasks

1. Build Pippin 0.10.0 at `44671a1` and the [pilot](enterprise.md) in separate working directories with the locked dependencies. The pilot under test was the feature branch based on `08fc71de` with the enterprise changes present. Both report version 0.10.0. Record the revision and build mode alongside the version.
2. For each revision run a production build with browser storage and another with team sign-in enabled. Use `npm run build` and `npm start` with the matching [team settings](self-hosting.md) for the second build. Serve on loopback. Check that `/api/ready` reports production and the expected mode, `localStorage` or `db`.
3. Start with a clean browser profile or an empty SQLite file and one disposable director. Open the dashboard and use **Load Sample Data** if needed. Wait for **Specialty Materials** and the list of projects to review. Save this initial Playwright storage state in memory. Setup, sign-in and seeding finish before timing starts.
4. Run five trials per build and mode, one at a time. Start each trial in a fresh browser context restored from the initial state. Use the same tab for the three tasks in order. Start a monotonic timer before each direct navigation. Stop when the indicated items are visible. Reject a trial with a browser error or a missing expected result.

| Task | Start | Stop |
| --- | --- | --- |
| Load a pipeline | Open `/pipeline` | Project count out of 11 and the link to Chemically Recycled PE Film Grade are visible. |
| Prepare a gate meeting | Open `/portfolio/review` | In **Gate agenda (4)** open the film grade's one-pager. Wait for **Decision** and **Money for Testing**. |
| Find a staffing clash | Open `/capacity` | **Staffing clashes** shows Kenji Watanabe and **8 h short**. |

The baseline has no **Capacity** link and returned HTTP 404 for `/capacity` in both modes. There is no elapsed time for that task on the baseline. No manual staffing workaround was measured.

## Check the figures

On all four builds, choose **Export CSV** from the pipeline. Match rows by project name. Compare the gate number, TRL, payoff, four costs, four probabilities, ECV, PI, cost still ahead, PRISM score, PRISM estimate of Ps, MRL, customers in qualification and trial counts logged and passed. All 220 cells matched across the four exports, including 203 values and 17 blanks.

The film grade's one-pager showed the same figures in all four builds. These included a **Gate 4 ECV of $8.8M**, Gate 4 PI of 3.26 and $1.2M for Testing. Today's $4.4M ECV was marked provisional with Pd unconfirmed at 50%. This checks displayed precision. The [model comparison](enterprise-figures.md) checks unrounded results separately.

## Reading old files

The [fictional project table](showcase/pilot-projects.csv) has ten projects. For each project the answer key takes the literal gate number in D, TRL in G, payoff in J, four costs in K through N and four probabilities in O through R. Compare the reader's numeric inputs with that key by project, field, filename, location and value. Count a missing expected match as missed and an extra reading as invented.

Read four files together. Use the table as CSV and copy it to the **Funding** sheet of a workbook with a title row above the headers. Make one slide per project with **Project**, **Dev cost** in dollars and **Pc** as a percentage. In Word, add a heading, then **Project**, **Development cost** and **Testing cost** on separate paragraphs for each project. Give Pilot Tidewrap a development cost of $320,000 in the minutes. The other files say $300,000. The reader flagged this one conflict and required a choice or an explicit skip.

| Source | Expected | Correct | Missed | Invented |
| --- | ---: | ---: | ---: | ---: |
| Fictional project CSV | 110 | 110 | 0 | 0 |
| XLSX workbook | 110 | 110 | 0 | 0 |
| PPTX slides | 20 | 20 | 0 | 0 |
| DOCX minutes | 20 | 20 | 0 | 0 |
| **Total readings** | **260** | **260** | **0** | **0** |

These counts include repeated numbers across files. The check measures the reader before saving or calculating figures. It covers deliberately labelled text, without scans or free-form narratives. The [migration tests](../composition/data/migration/__tests__/gate-files.test.ts) also exercise unsupported units, formulas and missing inputs. In both browser and team modes, the [fictional walkthrough](../e2e/migration.spec.ts) retained Harbor Weave's selected $180,000 estimate and the competing $160,000 source after reload.

No real programme files or independently held answers were available. For a customer trial, have a reviewer prepare the key before import. Include every conflicting answer as a separate entry and check the link to its original location. Record unsupported formats and failed files alongside the counts. Keep the files and answer key out of source control.
