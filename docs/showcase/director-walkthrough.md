# Three-minute gate-meeting walkthrough (Innovation Director)

A companion script to the [two-minute walkthrough](walkthrough.md) for showing Pippin's `v0.12.0` portfolio governance, CFO metrics, and multi-model AI-PRISM workflow during an Innovation Director review. Use a fresh browser profile at 1440 px wide with the sample portfolio loaded.

| Time | Screen | Do | Say |
|-|-|-|-|
| 0:00 | **Settings → Portfolio** | Rename the portfolio to your business unit, switch **Industry preset** (e.g., *Specialty materials & chemicals*, *Industrial & physical hardware*, or *General / software & digital*), and click **Save**. | Tailor the workspace to your R&D line in seconds—non-materials teams hide polymer-specific fields without deleting stored project history. |
| 0:30 | **Project overview → Deliverables** | Open **Halogen-Free Flame-Retardant PA6** from **Pipeline**. Add a gate deliverable link (validated `http://` or `https://` URL), set its status to *Ready*, and open **Gate Reviews** / **Gate Sheet** to see it surfaced for the coming gate. | Every gate artifact stays linked directly beside the project brief and gate sheet—no hunting across shared drives during the review. |
| 1:05 | **Financials → Costs & Unrisked Metrics** | Click **Financials**. Expand **CapEx share** inside **Costs ($)** and enter a capital equipment share for Development or Launch; observe derived **OpEx** and any over-estimate warning. Scroll to **Unrisked Financial Metrics** (**Unrisked NPV**, **IRR**, **Discounted Payback**, plus **CapEx / OpEx** totals and shares). | Cooper's gate-specific ECV and PI stay mathematically pure on total stage costs, while finance gets unrisked NPV, IRR, payback, and CapEx vs. OpEx side by side. |
| 1:45 | **PRISM → Run with API (BYOK)** | Click **PRISM**, choose **Add AI Rater**, and open the **Run with API** tab. Select 2–3 models (e.g., Claude, ChatGPT, Gemini), paste tab-only API keys, note the privacy banner and **Clear keys**, and run **Run AI-PRISM** (or review the **AI Jury** chart for existing runs). | Keys stay in this browser tab only and never persist to storage or exports. Multi-model runs populate Cooper's CORE consensus beside the team score without replacing human votes. |
| 2:30 | **Portfolio Review** | Open **Portfolio Review** in the sidebar. Point at the portfolio name header, **CapEx still ahead · OpEx still ahead** (when recorded), **Ranked by Productivity Index**, and **Board pack** / **Start meeting**. | Close the gate meeting with one PI-ranked funding decision view, live agenda signals, and a print-ready board pack. |

## Notes

- Keep human and AI scores strictly separated: AI runs (whether pasted, agent-submitted, or run via **Run with API**) never enter the team's PRISM score or `Ps (PRISM estimate)`.
- When presenting without live API keys, use the pre-seeded AI jury runs or paste sample JSON on **Paste JSON**.
