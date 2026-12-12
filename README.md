# Performance testing platform

Measures how long a screen takes until a person can actually use it, in a real browser, and links each slow run to server traces (API calls, SQL) in Grafana.

HTTP-only tools (JMeter, k6, NBomber) stop at the first response.
For Blazor Server and other SPA-style apps most of the wait happens after that, so they report slow screens as fast.

## Prerequisites

- Node 22+ and Docker Desktop.
- The app under test running locally (Release build, not under the debugger) with OpenTelemetry tracing enabled.

## Run

```bash
docker compose up -d                 # Grafana + Tempo at http://localhost:3000, opens on the Performance Overview
npm install
npx playwright install chromium
cp -r projects/_template projects/my-app   # then fill in config.yaml, the login and one file per screen
cp projects/my-app/.env.example projects/my-app/.env   # then fill in the test login
npm run perf -- my-app               # all journeys, runs from config
npm run perf -- my-app --journey example-screen --runs 5 --headed
```

Output:

- A table with min, p50, p90, p95, max and pass/fail against `targets.usable_p95_ms`.
- For the slowest run of each journey, two Grafana Explore links: the runner's own trace, and the server traces in that run's time window.
- `results/<project>-<session>.json` with config, app commit, machine, every run and its browser timings.
  Keep these files: comparing with history is how regressions are found.

## Grafana

Open http://localhost:3000 (admin / admin). It opens on **Performance Overview**.

Folders:

- **Performance**: the dashboards for everyone who follows the numbers, for every project.
  - *Performance Overview*: per screen, typical and slow-case usable time for the selected session, pass/fail against the 3 s target, before vs after a baseline session, and the trend over past sessions. Built only from the session numbers the runner sends (`perf_usable_ms`, `perf_runs`), so every query is a one-liner.
  - *Performance Developer View*: where the time goes. Steps of one screen load (median per session), slowest API routes and stored procedures, repeated calls (N+1 check), CPU and thread-pool queue per service, the slowest runs with trace links, and the slowest server-side traces. Server-side panels follow the time picker; the step panel follows the screen and session dropdowns.
- **Team only**: *Perf - Journeys*, the trace-based working dashboard (percentiles per run, slowest queries, repeated calls, slowest server traces).

Both dashboards start with **Project** and **Module** dropdowns; every panel follows them. Then on the Overview: Environment, Screen (one at a time), Before (baseline sessions only, i.e. unoptimised code) and After (any session). On the Developer View: Environment, Screen and Session (only sessions that measured that screen).
Every number the runner publishes carries `project` and `module`; the history chart plots each session at its own start time (`started_ms`), so republished sessions keep their real date.
Sessions appear by readable name (`2026-10-22 13:50 · Claims`); the runner publishes a `perf_session_info` record per session with its name, label, note, code, screens covered, runs and duration.
`npm run perf:backfill` republishes everything the dashboards read (summary numbers, session record, server breakdown) for every results file of every project (safe to repeat).
At the end of each session the runner also records, per screen, the app's slowest API routes and database queries: slow-day time, slowest time, calls per run and the trace of the slowest call (`perf_server_ms`, `perf_server_calls_per_run`). Only calls that started inside a measured run count, and the numbers are computed from the raw calls, because TraceQL's own percentiles are rounded to power-of-two buckets. The Developer View's API-route and stored-procedure tables read these, so they follow the Screen and Session dropdowns.
Grafana defaults to the light theme (`GF_USERS_DEFAULT_THEME`).

The dashboards are code: `lgtm/grafana/dashboards/performance/*.json` and `lgtm/grafana/dashboards/team/*.json`, provisioned by `lgtm/grafana/dashboards.yaml`.
After editing a dashboard file, apply with:

```bash
curl -u admin:admin -X POST http://localhost:3000/api/admin/provisioning/dashboards/reload
```

A change to `dashboards.yaml` or `docker-compose.yml` needs `docker compose up -d` instead.

`lgtm/tempo-config.yaml` is the image's Tempo config plus three changes: TraceQL metrics may look back 7 days, traces are kept 30 days, and a search may return up to 2000 matching spans per trace (an N+1 screen makes 100+ calls per run).
Prometheus keeps metrics 30 days (`PROMETHEUS_EXTRA_ARGS` in the compose file).

## How runs are linked to server traces

Each run is a span `journey: <name>` from service `perf-runner`.
The runner adds a `traceparent` header to requests for `baseUrl` only, so the first page request joins that trace.
Work started later (for example inside a Blazor Server circuit) cannot see the browser's trace id; it is found by the run's time window instead.
That is valid because runs are sequential and single-user.

## Add a project

Copy `projects/_template` to `projects/<name>`, fill in `config.yaml`, the login and one file per screen, and switch on OpenTelemetry in the app.
Full guide: `docs/guides/onboard-a-project.md`.
Running a session: `docs/guides/run-a-session.md`.

`core/` stays project-agnostic: the project's services, front end, modules and environments come from its `config.yaml`.
Settings every project shares, such as the Grafana address, live once in `platform.yaml` at the repo root.

Secrets are never committed.
Each project's test login is in `projects/<name>/.env` as `PERF_USER` and `PERF_PASSWORD`; an environment that needs another account gets `projects/<name>/.env.<environment>`, which wins over the project file.
The root `.env` holds platform-wide secrets only (the Grafana login on a hosted platform).
A variable already set in the shell wins over every file.

## History and background

- `results/` holds the sessions from the first application measured, October 2026, with the application's names replaced by neutral ones (`sample-app`, `summary`, `grid`, and so on).
  New result files are ignored by git, because this repository is public; keep them on the machine that runs the sessions.
- `docs/research/` is the reading behind the design: what to measure, how good teams test, and what the dashboards should show.
- `docs/proposals/dashboard-readability.md` is the reasoning behind the current dashboard layout.
- `docs/images/perf-platform-architecture.svg` is the architecture picture.

## Limits

Laptop runs with local services prove the method, not production numbers.
Use at least 20 runs for p95; the runner warns below that.
