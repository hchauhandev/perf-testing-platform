# Perf Dashboards - Readability Improvements

Date: 22 Oct 2026.
Status: drops A-D built on 22 Oct (not committed); E-G later.
Scope: the two Grafana dashboards in the "Performance" folder (Overview and Developer View) and the runner changes they need.

## 1. Notes captured (22 Oct)

| # | Note | Status |
|---|---|---|
| 1 | A sample dashboard exists for both developer and client, focused on speed testing. Load testing is not done yet, and its panel still has to be added. | TBD |
| 2 | Before vs after: add a dropdown per flow (screen) and show only the picked one, so the different workflows do not clutter the chart. | TBD |
| 3 | Performance over time: same idea, pick the graph or the data point for each run done over time. | TBD |
| 4 | Add pagination and a search bar to the data grids once the number of workflows grows. | TBD |
| 5 | Session name or id should be informative; today it is only a long number. Propose a plan. | TBD |
| 6 | Look at what "Which test session is this page showing?" actually tells the reader, and make it meaningful. | TBD |
| 7 | Later phases: alerts when there is an inconsistency or a spike. | TBD (later) |

## 2. Where things stand today

Measured on the dashboards and Prometheus on 22 Oct:

- 5 screens are measured: summary, grid, details, locations, review.
- 26 sessions exist, 12 of them real (the rest are `smoke`).
- Labels in use: `baseline`, `baseline-v2`, `optimise-start`, `optimised`, `optimised-v2`, `sr-drop`, `smoke`.
- Sessions are named by their start time in UTC, for example `20261022T082039Z`.
  Two sessions can share a label but cover different screens (`optimised-v2` exists once with all 5 screens and once with only review), and the name gives no hint of that.
- The Overview's "Baseline session" dropdown lists only sessions labelled exactly `baseline`, so `baseline-v2` cannot be picked as "before" today.
- The Overview's before/after chart, detail table and trend chart show every screen at once; with 5 screens they are already crowded.

## 3. Proposal per note

### 3.1 Note 5 - Informative session names (foundation for notes 2, 3 and 6)

Problem: `20261022T082039Z` says nothing to a reader, and is in UTC, not local time.

Proposal:

- Keep the current id as the internal key (results file name, Prometheus `session` label); it is stable and sortable.
- Add a readable name, built by the runner: `<local date and time> · <label> · <screens>`.
  Examples:
  - `2026-10-22 13:50 · optimised-v2 · all 5 screens`
  - `2026-10-22 14:03 · optimised-v2 · review only`
- Date first, in local time (IST), so the list sorts newest first and reads naturally.
- Optional `--note "rewrote the list procedure"` on the command line, stored with the session and shown on the session card (3.3), not in the name, so names stay short.
- The runner publishes one "session info" record per session to Prometheus, carrying: id, readable name, label, note, branch, commit, environment, screens covered, runs per screen, failed runs, start time and duration.
  Dashboards read names and details from this record instead of rebuilding them in every panel.
- A one-off backfill command reads the existing `results/*.json` files and publishes the info record for the 26 sessions already run, so old sessions get names too.

Dropdowns then show readable names; a hidden second variable turns the picked name back into the id for the queries.

### 3.2 Note 2 - Before vs after, one flow at a time

Proposal:

- New "Screen" dropdown on the Overview, single choice by default (summary first), with multi-select allowed for a side-by-side view.
  The before/after chart, the detail table and the trend chart all follow it.
  The "How long until each screen is usable?" table keeps showing every screen: it is the overview row of the page and stays useful as the list grows.
- Two explicit dropdowns instead of today's "Session" and "Baseline session":
  - **Before**: sessions whose label starts with `baseline` (fixes the `baseline-v2` gap), newest first.
  - **After**: all real sessions, newest first.
- The before/after chart shows, for the picked screen, two pairs of bars: typical wait and slow-day wait, before in grey, after in blue, with the 3 s goal as a dashed line.
- If the picked screen was not measured in one of the two sessions, the chart says "not measured in this session" instead of showing a zero.

### 3.3 Note 6 - "Which test session is this page showing?"

What it shows today: session id, label ("What it was for"), commit hash ("App code version"), environment and runs per screen, for the "after" session only.

Assessment:

- It answers "which session" only for someone who already knows the id and the label convention.
- No date or time, no note on what changed, no screens covered, no failed runs.
- The commit hash means nothing to a client, and there is no equivalent line for the "before" session, so the comparison is not anchored.

Proposal: replace it with a **"What are we comparing?"** card, one row each for Before and After:

| Column | Example |
|---|---|
| Session | 2026-10-22 13:50 · optimised-v2 · all 5 screens |
| What changed | rewrote the list procedure; grid status lookup cached (from `--note`) |
| Code | tracing-branch @ 4b9eb9fd |
| Where | Laptop, perf copy of the app (perf-local) |
| Runs | 20 per screen, 0 failed |
| Took | 7 min |

Built from the session info record (3.1), so no extra queries per panel.

### 3.4 Note 3 - Performance over time, per flow and per run

Proposal:

- The trend chart follows the Screen dropdown (3.2), so it shows one screen by default.
- Dots are coloured by kind of session: baselines grey, everything else blue, so a reader sees at a glance when an optimisation landed.
  Hovering a dot shows the session name.
- A "Show" switch with two choices:
  - **Sessions** (default): one dot per session, typical wait. What most readers need.
  - **Every run**: one dot per run (20 per session), from the stored run timelines. Shows spread and outliers; what developers need.
- The 3 s goal stays as a dashed line.

### 3.5 Note 4 - Pagination and search in the data grids

Grafana's table has two built-in switches that cover this without custom code:

- **Enable pagination**: shows a fixed number of rows per page.
- **Column filter**: a filter icon on each column header, with a search box inside the filter.

There is no single search box across a whole table, so for a page-wide search we add a free-text "Search screens" box at the top of the dashboard that filters every panel's screen list.

Proposal: switch on pagination (10 rows) and column filters on all tables in both dashboards now; add the search box when a second module is added (10+ screens), since with 5 screens it adds a control nobody needs yet.

### 3.6 Note 1 - Load testing panel

Proposal: no empty panel on either dashboard until load-test data exists, because an empty panel in front of a client looks unfinished.
When load testing lands (plan phase 4), it gets its own collapsed row on the Developer View, designed now so it is ready:

- Users at once vs slow-day wait (does it stay under 3 s at 50, 100, 300 users?).
- Errors per minute as users rise.
- Requests per second the system sustained.
- CPU and thread queue per service during the test (the panels that already exist).

The Overview gains one line only: "Holds up with N users at once: yes / no".

### 3.7 Note 7 - Alerts on inconsistency or spikes (later)

Proposal for phase 3, after nightly runs exist:

- Rule 1, slowdown: a screen's slow-day wait is more than 20% and more than 1 s worse than the previous session with the same label.
- Rule 2, noisy session: the spread within one session (slow-day minus typical) is unusually wide, which means the measurement itself is unreliable.
- Rule 3, failures: any failed run in a session.
- Built with Grafana alerting on the session numbers already in Prometheus; notifications to a Teams channel or email once one is chosen.
- Later still, replace the fixed thresholds with change-point detection on the history (Apache Otava), as noted in the research.

## 4. Implementation plan

| Drop | What | Touches | Effort |
|---|---|---|---|
| A | Readable session names, `--note`, session info record, backfill of existing sessions | runner (`core/`), one new script | 3-4 h |
| B | Overview: Screen dropdown, Before and After dropdowns, before/after chart per screen, "What are we comparing?" card | `si-overview.json` | 3-4 h |
| C | Trend chart per screen, coloured by kind of session, Sessions / Every run switch | `si-overview.json` | 2-3 h |
| D | Pagination and column filters on all tables in both dashboards | both dashboard files | 1 h |
| E | Search box | both dashboard files | 1 h, when the 2nd module lands |
| F | Load-testing row | Developer View | with plan phase 4 |
| G | Alerts | Grafana alerting config | with plan phase 3 |

Order: A first, because B, C and the card all read the readable names and session details it introduces; then B, C and D in one pass.
Each drop ends with screenshots of the changed dashboard for review before the next one starts.

## 5. Decisions

Decided 22 Oct:

1. Session name = local date and time + module name, for example `2026-10-22 13:50 · Inventory`.
   The name does not depend on which screens of the module were recorded; screens covered, label and note are shown on the "What are we comparing?" card instead.
   Implementation note: the runner needs a module name, so `config.yaml` gets a `module:` field (Inventory for the current journeys).
2. Before lists only the baseline sessions, meaning sessions run on the code that is not optimised (label starts with `baseline`).
3. The Screen dropdown defaults to one screen.

4. The "Every run" view is on the Developer View only.
5. Build A to D now.

Built (22 Oct):

- A: readable names, `--note`, `perf_session_info` record, `npm run perf:backfill` (26 sessions named).
- B: Overview with Screen, Before (baseline only) and After dropdowns, "What are we comparing?" card, every-screen table with "not measured" cells, before/after chart for the picked screen.
- C: history chart for the picked screen, grey baseline dots and blue optimisation dots; every-run chart on the Developer View, one colour per label.
- D: pagination and column filters on every table in both dashboards.
- Also: the Developer View's Session dropdown lists only sessions that measured the picked screen; the "Sessions (30 days)" tile and the separate detail table were folded into the every-screen table to reduce clutter.
