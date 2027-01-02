# Two-minute walkthrough

A script for showing Pippin to a first-time visitor, on the sample data. Use a fresh browser window at 1440 px wide, so the sample data and its strip show. `e2e/walkthrough.spec.ts` follows these beats by the names in bold: rename a screen or a control and it fails.

| Time | Screen | Do | Say |
|-|-|-|-|
| 0:00 | Landing page | Click **Case Study**. | Pippin is a free, open-source portfolio tool built on Bob Cooper's published methods. This case study walks one project through Gate 4. |
| 0:15 | Case study, then the dashboard | Click **Open the dashboard**. On **Dashboard**, point at **4 projects need a gate review** and the first **Record decision** button. | Four projects need a gate review. Each entry lists the reasons, and you can record the decision right here. |
| 0:30 | Pipeline | Click **Pipeline** in the sidebar. Tab to the **PI** column header and press Enter twice (highest first). Tab down to the second row, **Halogen-Free Flame-Retardant PA6**, and press Enter. | Productivity index is ECV divided by the money still to spend. Sorting by it shows where the next dollar works hardest. |
| 0:45 | Project overview | Scroll through **Customer Qualification** and **Gate Reviews**. | Each customer's trials are tracked here, and every gate decision is recorded against its criteria, so the history explains why the project is still funded. |
| 1:00 | PRISM | Click **PRISM** under the project name. Point at the seven criteria on the first card, then click **Group**. Under **Team Score**, point at **74.4**, then at **Ps (PRISM estimate)** (**69%**) and the note beside it. | Three raters scored seven weighted criteria: 74.4 of 100. That predicts a 69% chance of success, an approximation, as the note says. |
| 1:15 | Financials | Click **Financials**. Point at **$8.3M on average. 56% chance of a gain.**, then at **What Can Happen**. Open the **Monte Carlo** tab and click **Run 10,000 Simulations**; the **ECV Distribution** appears. | Money already spent drops out: $8.3 million on average, and a 56% chance of a gain. Ten thousand simulations show how sure that average is. |
| 1:30 | One-pager | Click **One-pager**, then **Print**. Show the preview and cancel. | The one-pager is the brief a gatekeeper reads before the meeting, ready to print. |
| 1:40 | Portfolio, then its review | Click **Portfolio** in the sidebar and point at **$22.9M** and the **Portfolio Map**. Click **Portfolio Review** in the sidebar and point at **Ranked by Productivity Index**. | Six of nine open projects have estimates totaling $22.9M. The review lists the next decisions and ranks projects for the meeting. |
| 1:55 | Case study | Click **Dashboard** in the sidebar, then **Case Study** in the sample-data strip. | This demo saves changes in your browser. You can export a copy, load your own projects or host Pippin for your team. |

Timed dry run (owner): under 2:15.

## A shorter path on a phone

In a fresh browser profile, choose **Open the dashboard**, then **Review portfolio**. Under **Gate agenda**, open **Chemically Recycled PE Film Grade**. Look for **Money for Testing** under **The Ask**. You can see the request without recording a decision.

For a 3-minute gate-meeting demo covering portfolio presets, deliverable links, CapEx/OpEx CFO metrics, and BYOK AI-PRISM jury runs, see the [Innovation Director walkthrough](director-walkthrough.md).
