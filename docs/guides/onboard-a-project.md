# Adding a Project to the Perf Platform

Audience: a developer who wants their project's screen speed measured and shown on the shared dashboards.
Result: the project appears in the **Project** dropdown of the Performance Overview and Developer View, with its own screens, sessions, before/after comparisons and server breakdown.
Typical effort: 1.5 to 2 days for a project with about 5 screens; most of it is deciding what "usable" means on each screen.
Works for apps on Azure, AWS or a local machine, in any language with OpenTelemetry support.

## 1. How it works, in one paragraph

A robot browser (Playwright) opens each of your screens 20 times and stops a stopwatch at the moment a person could use the screen.
Meanwhile your app reports what it did (API calls, database calls) through OpenTelemetry.
After each session the runner combines both: how long the user waited, and which of your calls were slow during those exact runs.
You provide three things: telemetry from the app, a config file, and one small file per screen.

## 2. Before you start

- [ ] **The screens to measure**, and for each one the exact moment it is usable (section 6 helps you decide).
- [ ] **A test login** that can open those screens, without multi-factor authentication (or see section 5).
- [ ] **Where the app runs** (local, test environment), and someone who can change its settings and deploy it.
- [ ] **The runner can reach the app**: same machine, same network, or over VPN.
- [ ] **A target**: the slow-day time the screens should meet (default 3 seconds).

## 3. Step 1 - Make the app report what it does (OpenTelemetry)

Every service of the app (web front end and each API) needs OpenTelemetry tracing switched on.
The platform needs four things from each service:

| Setting | Value | Why |
|---|---|---|
| Service name | A short name per service, e.g. `claims-web`, `claims-api` | Shown in the tables; listed in your config (Step 2) |
| Where to send | The platform's address: `http://localhost:4317` locally, or the hosted platform's HTTPS address | Where traces and metrics go |
| Environment | `deployment.environment=<env-name>`, exactly the environment name in your config | Keeps test and local numbers apart |
| Token (hosted platform only) | `X-Perf-Token=<token>` as an extra header | Only your apps can send data to the platform |

### .NET (ASP.NET Core, Blazor)

1. Add one extension method to a shared project of yours that registers OpenTelemetry tracing and metrics with the ASP.NET Core, HttpClient and SqlClient instrumentations and the OTLP exporter, and reads the settings in point 4.
2. Add these packages: `OpenTelemetry.Extensions.Hosting`, `OpenTelemetry.Instrumentation.AspNetCore`, `OpenTelemetry.Instrumentation.Http`, `OpenTelemetry.Instrumentation.SqlClient`, `OpenTelemetry.Exporter.OpenTelemetryProtocol`.
3. In each service's startup, add one line with that service's name: `services.AddAppTelemetry(Configuration, "claims-api");` (the name is yours to choose).
4. Settings (appsettings or App Service settings): `Telemetry__Enabled=true`, `Telemetry__OtlpEndpoint=<where to send>`, `OTEL_RESOURCE_ATTRIBUTES=deployment.environment=<env-name>`, and on the hosted platform `OTEL_EXPORTER_OTLP_HEADERS=X-Perf-Token=<token>`.

It is off unless `Telemetry__Enabled` is true, so the code can be merged safely before anyone switches it on.

### Node.js, Java, Python (no code change)

These use OpenTelemetry's ready-made agents, switched on by settings only:

| Language | Switch it on with |
|---|---|
| Node.js | `npm install @opentelemetry/auto-instrumentations-node` and start with `NODE_OPTIONS="--require @opentelemetry/auto-instrumentations-node/register"` |
| Java | Start with `-javaagent:opentelemetry-javaagent.jar` |
| Python | `pip install opentelemetry-distro opentelemetry-exporter-otlp`, run `opentelemetry-bootstrap -a install`, start with `opentelemetry-instrument <your command>` |

Settings for all three: `OTEL_SERVICE_NAME=<service name>`, `OTEL_EXPORTER_OTLP_ENDPOINT=<where to send>`, `OTEL_RESOURCE_ATTRIBUTES=deployment.environment=<env-name>`, and on the hosted platform `OTEL_EXPORTER_OTLP_HEADERS=X-Perf-Token=<token>`.

**Done when:** you open any screen of the app by hand, and within a minute Grafana > Explore > Tempo with the query `{ resource.deployment.environment = "<env-name>" }` shows traces from your services.

## 4. Step 2 - Create the project folder

1. Copy `projects/_template` to `projects/<your-project>` (short, lower case, no spaces, e.g. `claims-portal`).
2. Open `projects/<your-project>/config.yaml` and replace every `<...>`:

| Field | What to put | Example |
|---|---|---|
| `project` | Same as the folder name | `claims-portal` |
| `module` | The area of the app these screens belong to; shown in session names and the Module dropdown | `Claims` |
| `environments` | One entry per place the app runs: its web address and the API addresses to check before a session | `local`, `test` |
| `defaultEnvironment` | The entry used when you do not say `--env` | `local` |
| `setup.afterLogin` | Pages to open once after logging in to set up state (for example to pick a default tenant) | `[]` |
| `targets.usable_p95_ms` | The slow-day goal in milliseconds | `3000` |
| `telemetry.frontendService` | The service name of the web front end | `claims-web` |
| `telemetry.services` | Every service name of the project, front end included | `[claims-web, claims-api]` |
| `journeys` | One entry per screen (Step 4) | - |

The environment names must match the `deployment.environment` value from Step 1 exactly.
A screen that belongs to another module of the same app gets its own `module:` line in its journey entry.

## 5. Step 3 - Teach the robot to log in

1. Copy `.env.example` in your project folder to `.env` and fill in `PERF_USER` and `PERF_PASSWORD` with the test login.
   The file stays on the machine that runs the sessions and is never committed.
   If one environment needs another account, put the same two names in `.env.<environment>`, e.g. `.env.test`; it wins over `.env`.
2. In `journeys/login.ts`, replace the login address and the three selectors (user name box, password box, sign-in button) with your login page's own.
   Easiest way to find them: open the login page in Chrome, right-click a box, Inspect, and use its label text or id.

If the app logs in through Microsoft (Entra ID) with multi-factor authentication, ask for a test account without it.
If that is not possible, the login can be done once by hand and the browser state reused; ask the platform maintainer.

## 6. Step 4 - One file per screen

Copy `journeys/example-screen.ts` once per screen, then for each:

- `name`: short, lower case, shown in the Screen dropdown, e.g. `claim-list`.
- `path`: the address of the screen after the web address, e.g. `/claims?status=open`.
  If the screen needs state set by a menu click, use the same address the menu link uses.
- `waitUntilUsable`: the exact moment a person can work on the screen.

Add each screen to `journeys:` in `config.yaml`.

### Choosing "usable"

Ask: "what does a person look at before they start working on this screen?"
Then wait for that element, filled with real data.

| Good "usable" signals | Bad ones (finish too early or never) |
|---|---|
| The first data row of the main list | The page title or the menu |
| A form field that shows a loaded value | A spinner or "Loading..." text disappearing on its own |
| Every dropdown in the list has its options | The browser's `load` event |
| A chart that has drawn its data | `networkidle` (live-updating apps never go idle) |

Watch for screens that draw the table first and fill it later: they show a placeholder row ("Loading...") inside the table.
A journey that waits for "any row" then stops on the placeholder and reports a fake fast time.
The template's second wait (for the placeholder to disappear) covers this; adjust its selector to your app.

Check each screen with the browser visible: `npm run perf -- <your-project> --journey <screen> --runs 2 --headed --label smoke`.
The browser should stop exactly when the screen is ready, not before and not long after.

## 7. Step 5 - First sessions

```bash
npm run perf -- <your-project> --label smoke --runs 2
```

```bash
npm run perf -- <your-project> --label baseline --note "first measurement"
```

**Done when:**

- the session finishes with no failed runs;
- the Performance Overview shows your project in the **Project** dropdown, your module in **Module**, and your screens in **Screen**;
- the Developer View's API-route and stored-procedure tables show your services, with working "Open timeline" links.

## 8. Effort

| Step | Typical time |
|---|---|
| 1. Telemetry | .NET about half a day; Node, Java, Python 1-2 hours |
| 2. Project folder | 30 minutes |
| 3. Login | 30 minutes to 2 hours |
| 4. Screens | 1-2 hours each, mostly agreeing on "usable" |
| 5. First sessions | About 1 hour |

## 9. If something goes wrong

| Symptom | Likely cause | Fix |
|---|---|---|
| Project missing from the Project dropdown | No session has finished yet; numbers are sent when a session ends | Let one session finish, then reload the dashboard |
| Every run times out | `waitUntilUsable` waits for an element that never appears | Run with `--headed`, inspect the screen, fix the selector |
| Times look too fast | "Usable" fires on a placeholder or loading row | Wait for real data (section 6) |
| API and stored-procedure tables empty | Service names in `telemetry.services` differ from the app's, or the environment name differs | Compare with Explore > Tempo; names must match exactly |
| Stored-procedure table empty but API table filled | The app does not trace database calls | Add the database instrumentation package for your language |
| "Services not reachable" at the start | An address in `environments.<env>.services` is wrong or down | Open it in a browser; fix the config |
| Login fails | Wrong selectors, the login file missing from the project folder, or the account needs MFA | Section 5 |
