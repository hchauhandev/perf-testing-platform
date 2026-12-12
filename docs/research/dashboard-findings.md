# Performance Dashboards - What We Learned and Why We Build It This Way

Purpose: the reference for what the perf-platform dashboards show, what they leave out, and why.
Target today: the first module measured, so that gains from its optimisation can be shown clearly.
Full research with every source: `docs/research/dashboard-research.md`.

## 1. What we are trying to do

- Measure how long a screen takes until a person can actually use it, in a real browser, many times, on a fixed setup.
- Show that number simply: today, over the past days, and before vs after optimisation.
- When a screen is slow, let a developer find the step, the API call and the stored procedure behind it in a few clicks.
- Keep the dashboards small enough that someone who has never used Grafana can read them.

## 2. Where the lessons come from

We looked at how teams that are good at this present performance data, using only their own published material or their public dashboards.

- Organisations: Wikimedia (public Grafana), Mozilla, Chromium, GitHub, Shopify, Etsy, Netflix, Slack, Pinterest, Airbnb, Uber, Skyscanner.
- Tools that run real browsers, like we do with Playwright: Checkly, Elastic, Grafana k6, Datadog, sitespeed.io, SpeedCurve, Sentry.
- Tools that show server traces for .NET and SQL: Microsoft's Aspire dashboard, the OpenTelemetry project's own dashboards, Grafana, Azure Application Insights, Honeycomb, SQL Query Store.
- How results are shown to non-technical people: Google case studies, Akamai, SpeedCurve, GOV.UK, Salesforce, Microsoft Power Apps, ServiceNow.

## 3. The findings

Each finding says what good teams do, and what we do because of it.

### Finding 1 - One headline number per screen: time until usable

Salesforce calls it "Experienced Page Time", Power Apps "Time to interactive", Slack "time to usable".
Google itself says to use a custom metric for the moment that matters in your app, because the standard web scores stop too early.
For a Blazor Server app they stop far too early: the page arrives in under a second, then the real data loads over a live connection.

What we do: the headline for every screen is "time until usable", measured by Playwright when the real content is visible.
We never use the browser "load" event, "network idle" or a Lighthouse score.

### Finding 2 - Show the typical case and the slow case, never the average

Wikimedia, Google's SRE book, sitespeed.io and SpeedCurve all say the same: the average hides the slow runs people complain about, and percentiles must never be averaged.
Lab tests use the median of N runs; a slow-case percentile needs about 20 runs to mean anything.

What we do: every screen shows "typical" (median) and "slow case" (p95), from at least 20 runs per session, with the run count always visible.

### Finding 3 - Break the total into steps that add up

Chromium's rule for diagnostic numbers: the parts must add up to the top-level number, with an explicit "unexplained" remainder.
Without this, a 14-second run with 0.8 seconds of server work looks like a mystery.

What we do: each screen shows its total split into server builds page, browser loads scripts, live connection starts, data loads, and unexplained.
This is how we found that outside scripts (support chat, product tours) blocked a screen for 10 seconds.

### Finding 4 - The developer screen follows one shape everywhere

Grafana, Microsoft's Aspire and Application Insights, and the OpenTelemetry project's own dashboards all go: per-service request rate, errors and slow-case time; then a table of operations and a table of outbound dependencies, with databases treated as peers; then the slowest traces; then a timeline with a "critical path" filter.

What we do: the developer dashboard for the module has exactly those tables, limited to the app's own APIs and stored procedures.

### Finding 5 - Known problems are found by rule, not by eye

Sentry publishes exact rules: 10 or more identical calls starting within 5 ms of each other is an "N+1"; sequential calls that could run in parallel; a query over 500 ms.
Azure's Query Performance Insight has a "chatty" view for queries that run too often.

What we do: the developer dashboard has yes/no panels for repeated calls, sequential calls and slow stored procedures, each showing the evidence.
Our grid screen already trips the N+1 rule with 46 identical calls per load.

### Finding 6 - Keep few graphs; move the rest away

Pinterest kept their dashboard "limited to our most useful graphs" and moved memory and long-task charts to a team-only page.
Honeycomb's advice: a dashboard is a list of starter questions; expire the ones nobody uses.
Noise is cut at the source: static files, health checks, third-party calls and harmless 404s never become data.

What we do: two dashboards only, an Overview and a Developer view, each panel with a one-line "answers: ..." caption.
Static files, framework requests and tiny steps are kept in storage but never shown.

### Finding 7 - Mark test traffic so it can be separated from real users

Checkly, Datadog and Grafana k6 all stamp their browser runs with a marker, so test data and real-user data never mix.

What we do: every request our runner sends carries a marker and an environment tag, so the dashboards show only perf-run data for the chosen environment.

### Finding 8 - Non-technical views use words and buckets, not percentiles

GitHub reports "instant / fast / slow" shares; Shopify shows "good / moderate / poor"; Salesforce buckets pages into under 3 s, 3-5 s, over 5 s.
Before/after is shown as seconds and a percentage side by side, on the same environment and data, with the number of runs stated, and screens that got worse stay in the table.

What we do: the Overview uses "fast / slow / very slow" bands, an arrow per screen from before to after, and a small table with seconds, percentage, runs and environment.
No traces, no queries, no percentile tables on that page.

### Finding 9 - Every dashboard explains itself

Wikimedia puts a "Meta" row on each dashboard: owner, data source, update frequency.
Grafana's own guidance is a text panel telling the reader how to interpret the page.

What we do: both dashboards start with a short text panel: what is measured, how, on which environment, and how to read the colours.

### Finding 10 - Real numbers need a fixed environment

Every source says so: one dedicated machine, tests run one at a time, same network and data.
Laptop numbers prove the method, not the system.

What we do: the laptop instance is for building the platform and for a first baseline.
The Azure test environment becomes the second environment as soon as it is ready, and all later comparisons use it.

## 4. What we deliberately do not do

| We skip | Because |
|---|---|
| Averages as the headline | They hide the slow runs |
| Lighthouse score, Core Web Vitals as "usable" | Built for public sites; miss Blazor's data loading |
| Showing every span and every request | The screen becomes unreadable; nobody has a question for them |
| Percentages without the seconds | A 30% gain on 10 ms means nothing |
| Mixing environments or cold and warm runs in one comparison | Not apples to apples |
| Custom Grafana plugins | Built-in panels do everything we need; plugins add maintenance |

## 5. How this shapes the two dashboards

Overview (for everyone who follows the numbers): one row per screen with typical and slow-case seconds, a pass/fail colour and symbol, the trend over past sessions, and before vs after optimisation as an arrow per screen.
Developer (for the team): the step breakdown per screen, API calls per load, stored procedures per load, the yes/no problem detectors, machine load during the runs, and the slowest runs with a link to each run's timeline.

## 6. Glossary

| Term | Plain meaning |
|---|---|
| Usable time | Time from opening a screen until a person can read and use it |
| Typical / slow case | Median of the runs / the time 95% of runs beat |
| Run, session | One opening of a screen / one batch of N runs per screen |
| Trace, span | The timeline of one request through our services / one step in it |
| Metric | A number measured over time, such as CPU or slow-case time |
| Baseline | The recorded "before" numbers that later runs are compared with |
| Environment | Where the measured app runs: laptop instance now, Azure test environment later |
