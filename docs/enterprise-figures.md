# Compare the demo figures with Pippin 0.10.0

From the repository root run `node scripts/enterprise-figures.mjs` with the project dependencies installed. The command requires Git, tar and the local commit `44671a1b7f780e02e06390a6976a0e6d87181ff3`. It never fetches that commit. A shallow checkout without it cannot run this check.

The command unpacks a Git archive in a fresh temporary directory outside the repository. It runs the same collector, `scripts/enterprise-figure-data.ts`, first there and then in the current working tree, including uncommitted edits. Each process resolves model and API imports from its own source tree. Both use the same installed dependencies. The command exchanges results in memory, reports counts or differing field paths, returns a nonzero exit code on mismatch and removes the temporary archive and sources.

## What the comparison covers

- Load both built-in demo portfolios and run the shared recalculation path. Compare the project records, including the rederived financials and PRISM evaluations, plus gate snapshots, monitoring, remaining costs, ECV outcomes, sensitivity, time to market and PRISM criterion impacts.
- Generate the public API answers for portfolio summary, project list and detail, risks and gate reviews. Validate the answers against each revision’s schemas before comparing the returned fields.
- Compare portfolio KPIs, ranks, charts, market totals, R&D metrics, gridlock, NPVI, bucket allocation and balance, objective coverage, scorecards, gate history, stage outcomes and portfolio snapshots. Date-parameterized reports use 1 January 2027. The list of upcoming launches uses the model’s current UTC day.
- Compare funding inputs, project selections, total resources, values, PI, exclusions and scenario deltas. Include the full portfolio and the PI-ranked and exact optimizers at budgets of $0, $500,000, $2 million and $10 million.
- Run 1,000 Monte Carlo iterations per project with a current ECV. Use triangular probability ranges from 0 to 1 with the demo estimate as mode and a uniform payoff range $1,000 either side of PV. The collector supplies identical random draws in both processes for the duration of each simulation. Compare sorted samples, histograms, percentiles, mean, spread and probability of a positive outcome. Omit only the run timestamp from the simulation result.

The comparator checks numbers exactly, including unrounded model outputs, and checks missing fields, nulls, text, flags and list order. It allows the newly added API field `launchReference` only when its value is null and the baseline has no such field. New functionality such as staffing has no baseline equivalent.

## Observed result

The local comparison matched both demos, Specialty Materials and Cooper Case Studies. It covered 19 projects, 18 PRISM evaluations and 11 simulations. The 17,730 numeric occurrences included 11,000 simulated samples and repeated values in different views. All 38 new launch reference fields were null across the 19 list rows and 19 detail responses. In a separate scratch run, changing one calculated ECV by $1 caused a failure at that field.

This is a regression check using fictional examples. It does not assess customer accuracy, timing, migration, the rendered UI, HTTP delivery, storage or behavior under another dependency set.
