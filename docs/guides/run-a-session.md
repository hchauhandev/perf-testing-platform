# How to Run a Perf Session

One session = N cold runs of each screen of a project, on one environment, with one label.
Twenty runs of two screens take about 7 minutes.

## Before you start

- Docker Desktop is running, and Grafana answers at http://localhost:3000 (admin / admin).
  If not: `docker compose up -d` in the repository folder.
- `projects/<project>/.env` has `PERF_USER` and `PERF_PASSWORD` (a test account; never your own).
  Copy `projects/<project>/.env.example` to start.
- The app under test is running as a Release build, not under the debugger, with OpenTelemetry switched on.
- Nothing heavy is running on the machine (calls, builds, other browsers).
  The numbers include whatever else the machine is doing.

## 1. Run the session

```bash
npm run perf -- <project> --label <label>
```

Every session gets a readable name from its start time and the module, for example `2026-10-22 13:50 · Claims`; that name is what the dashboard dropdowns show.
Add `--note "what changed"` to say what this session measures (shown on the Overview's "What are we comparing?" card); it matters most when the code did not change, for example a stored procedure changed only in the database.

Labels are how sessions are compared later, so choose them deliberately:

| Label | Use it for |
|---|---|
| `baseline` (or `baseline-v2`, ...) | The "before" numbers on the unoptimised code; only labels starting with `baseline` appear in the Overview's Before dropdown |
| `<short-name-of-the-change>` | The "after" numbers once an optimisation is in, e.g. `list-query` |
| `smoke` | Quick checks that the runner works; ignored by the dashboards |

Useful options:

- `--runs 5` for a quick look (p95 needs 20 or more to mean anything).
- `--journey <screen>` for one screen only.
- `--env <environment>` to measure another environment from the project's config.
- `--headed` to watch the browser.

## 2. What you get

- The terminal prints runs, p50, p95, min, max and PASS/FAIL against the target, plus Grafana links for the slowest run.
- `results/<project>-<session>.json` holds every run with its timings, steps, the app's commit, environment and label.
  Keep these files; they are the history.
- Grafana receives the run timelines (Tempo) and the session summary numbers (Prometheus), tagged with the same label, commit and environment.

## 3. Several sessions in a row

`scripts/overnight.ps1` runs sessions unattended, for example overnight, and carries on if one fails.
Use the same start time, number of sessions and gap for the "before" and "after" nights, so both meet the same conditions.

## 4. If something goes wrong

| Symptom | Do this |
|---|---|
| `Services not reachable` | Start the app and its services; check the addresses in the project's config |
| The app showed its error page, or `run setup again` | Re-run the command; login and session state are set up again automatically |
| Every run times out | Run with `--headed` and check the screen's `waitUntilUsable` selector |
| Numbers much slower than usual | Check what else the machine was doing; re-run when it is idle |
| Nothing appears in Grafana | `docker compose up -d`; then re-run, the runner cannot resend a finished session |
