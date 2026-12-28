# Can a team explain what it should fund?

Run five separate 45-minute sessions with people who prepare or attend gate meetings. Aim for two portfolio managers, two project leads and one R&D director. Use codes P01 to P05. Keep contact details separate from the observations.

## Before the session

> I’m testing a tool for scoring product ideas and making funding decisions. Could I watch you try it for 45 minutes? Bring an example you know well with made-up names and numbers. I’ll have one ready if you prefer. You can stop at any time.

Send only [the ten fictional projects](pilot-projects.csv). Have them save the original CSV to their desktop. Keep this guide and the answers below with the facilitator. Copy [the worksheet](pilot-worksheet.md) once per participant.

Use the [browser demo](https://prism-os.netlify.app/) in a **fresh private browser session** on each person's computer. Close earlier private windows first. Stay out of team mode and personal portfolios. Record the build from [the readiness page](https://prism-os.netlify.app/api/ready) separately.

Reserve 4 minutes for consent and setup, 35 for tasks and 6 for the debrief. Ask permission to take anonymized notes. Leave recording off unless they separately agree to its purpose, who may see it and a deletion date. Avoid confidential inputs. At the end close all private windows. Downloads and recordings need separate cleanup.

## Read aloud

> I’m testing the tool. Please think out loud. If something is hard to find, I’ll wait a little before helping. You can skip any step.

Give one prompt at a time. Avoid page names and pointing. After two minutes stuck, ask what they expected. If they need a hint, give just enough to continue and mark the task assisted. If time runs out, record which tasks you skipped.

| Task | Minutes | Prompt |
|---|---:|---|
| 1 | 1 | What would you use this for? Who else would use it? |
| 2 | 4 | Add a product already in development. Use your example with invented details, or the example below. |
| 3 | 5 | Is the project worth what you still have to spend? Show me the figures behind your answer. |
| 4 | 6 | Score the project as your team would. Tell me what the score means. |
| 5 | 4 | It’s the gate meeting. Decide what to do, record why and show me where someone else would find that decision. |
| 6 | 4 | Bring in the ten projects from the spreadsheet. Keep your project and its decision. |
| 7 | 5 | Your director needs to stop two of the ten new projects. Which two would you recommend and why? What could change your mind? |
| 8 | 6 | Keep a record of today’s portfolio. Pilot Tidewrap’s development estimate then rises from $300,000 to $400,000. Show me what changed in the portfolio and why. |

**Fallback for tasks 2–5.** Harbor Sleeve is a reusable cover for transport boxes. It is in development. The lead is Team Red and the sponsor is the Packaging Director. The team expects $3.5 million in year one with a 0% discount rate. No costs have been spent so far. Development, testing and launch cost $400,000, $200,000 and $300,000. The chances of development, validation and commercial success are 80%, 75% and 65%. Ask them to make reasonable assumptions for the scorecard.

## Facilitator checks

- **Tasks 2–5.** Let them choose a gate outcome. Look for evidence, a reason and a saved decision that another person could act on. For the fallback example, expected commercial value (ECV) is $625,000. Different payment dates or costs change it. A PRISM score alone cannot establish that an investment pays off.
- **Task 6.** Settings → Data Management → Add and Update from CSV previews ten additions. Replacing all data would discard their work. If they approach a destructive confirmation, stop and record a blocker. Restore the intended state before continuing, and note the help.
- **Task 7.** Among the ten entries, Pilot Drift (−$520,500 ECV) and Pilot Shoal (−$207,000 ECV) are the only negative ones. The display may round amounts. Credit a different pair if the participant makes the tradeoff explicit and supports it with evidence. Do not ask them to actually stop the projects.
- **Task 8.** Save a named snapshot in Portfolio History, change only the development estimate in Financials, then compare the saved portfolio with the current one. Tidewrap’s ECV falls from $1,866,000 to $1,766,000. Comparable ECV falls by $100,000. The approved budget and spending have not changed.

If they cannot finish the import, make the additions yourself to enable tasks 7 and 8. Mark task 6 accordingly. Record any help on later tasks separately.

## Debrief

Ask what they use today, which number they trusted least and why, and whether they would open the tool for a real decision next week. Ask what they would do first. Use the [five-session tracker](pilot-worksheet.md#five-session-tracker) to decide what to fix. A participant's willingness to return is separate from completing the tasks.

## Repeatable browser timing check

Independently of the interviews, start a local browser-mode production build with `npm run build` and `npm start`. From another terminal at the repository root run `node scripts/pilot-timings.mjs http://127.0.0.1:3000` using its actual port. Install Chromium with `npx playwright install chromium` if needed. The script uses isolated test contexts, imports rows from the pilot CSV scaled to 50 and 300 open projects, saves a snapshot and applies task 8’s change.

For each size it reports five runs and medians in milliseconds on Chromium at 1440 × 900. Each run starts a fresh context with the same saved portfolio. The four intervals cover navigation to the correct Dashboard count, searching Pipeline until one match remains, entering a PRISM score until the browser stores it, and opening Portfolio History until the expected change appears. Keep the device, browser version and dataset constant between builds. Results include browser automation time and local server load. They measure browser mode only.
