# How Real Teams Show Performance Data - Dashboard Research

Date: 16 Oct 2026.
Purpose: the basis for designing perf-platform's developer dashboard and client view.
Scope: only authentic sources - an organisation's own engineering blog, its public dashboard instance, dashboard JSON in its repository, official tool documentation, or a talk by an employee.
Every claim has a URL.
Items marked "(secondary)" came from search excerpts because the primary page was blocked; treat them with care.

## 0. Read this first

1. The closest public model to what we are building is Wikimedia's performance Grafana, and it is open: N synthetic browser runs per page, stored in Grafana, with per-page drill-down, a variable to switch between median, p90 and standard deviation, a marker for every test run, and separate alert dashboards.
   Section 7 lists the exact URLs to open.
2. No organisation publicly describes a "synthetic browser run -> backend trace" drill-down.
   Only vendors offer it (Grafana, Checkly, Datadog, Elastic), and they all use the same mechanism we already use: a `traceparent` header on the browser's requests, plus a marker that says "this traffic is synthetic".
   We should add that marker.
3. Developer-facing trace tools converge on one first screen: per-service rate, errors and p95 duration; then a table of operations and a table of outbound dependencies (databases treated as peers); then a list of slow traces; then a waterfall with "critical path", "high latency" and "errors" filters.
   The best ones add a slow-vs-fast comparison instead of asking people to read raw traces.
4. Sentry publishes exact detection rules for N+1 calls, slow queries and sequential calls, with an evidence format (parent span, source span, repeating span, count, share of time).
   Our 46-call grid case fits their N+1 API rule exactly.
5. Lab runs are summarised as median (or min of N) with the spread shown; field data as p75; nobody averages percentiles; Chromium draws min/max bars on every point.
6. Non-technical views never show percentiles.
   They show buckets (GitHub: Instant / Fast / Slow; Shopify: good / moderate / poor; Salesforce: under 3 s / 3-5 s / over 5 s) or a single score, and before/after as absolute seconds next to a percentage, same environment, sample size stated, regressions included.
7. Clutter is handled the same way everywhere: a few top-line numbers, diagnostics one level down, and everything else moved to a team-only dashboard (Pinterest) or expired (Honeycomb).
   Chromium adds a rule we should adopt: diagnostic breakdowns must add up to the top-line number, with an explicit "unexplained" remainder.
8. Every good dashboard explains itself: Wikimedia puts a "Meta" row on each dashboard (owner, data source, update frequency); Grafana's own guidance is a text panel with "how to read this".

## 1. Organisations with public or documented dashboards

### 1.1 Wikimedia Performance Team (public Grafana; strongest match)

Hierarchy:

- Overview "Performance summary": https://grafana.wikimedia.org/d/cZgMg49Wz
- Drill-downs: "Synthetic testing page drilldown" https://grafana.wikimedia.org/d/IvAfnmLMk, "Navigation Timing drilldown" https://grafana.wikimedia.org/d/pKbpxs54A, "Wikipedia login user journey" https://grafana.wikimedia.org/d/d-pdqGBGdse
- Alert dashboards: synthetic direct-test alerts https://grafana.wikimedia.org/d/000000318, WebPageReplay alerts https://grafana.wikimedia.org/d/2kP3FjAZk, Navigation Timing alerts https://grafana.wikimedia.org/d/000000326
- Tool health (only "are the tests still running, are disks full?"): https://grafana.wikimedia.org/d/frWAt6PMz

Summary dashboard rows: "How are we doing compared to last week?", "Is Wikipedia fast?", CrUX, Monitoring.
Real-user FCP p75 is a 1-hour moving average overlaid with the same series shifted 7 days.
Synthetic bar gauges show First Visual Change, LCP, CLS and Total Blocking Time, desktop vs emulated mobile.
Every dashboard has a "Meta" row stating owner, data source and update frequency.

Page drill-down (synthetic, from sitespeed.io): template variables for device, test type, domain, page, browser, connectivity, and `function` = min / mean / median / p90 / max / stddev.
Rows: Per run; Page metrics (test metadata, runs in range, latest screenshot and video, DOM elements, transfer size, SpeedIndex, FCP, LCP, TBT, CLS, long tasks, First Visual Change, largest heading and image, Last Visual Change); Size by type; Main document timings; Web Vital trends vs one week earlier; Navigation timings; Delta TTFB; Stddev; CPU long tasks; user and element timings.
Annotations: every test run (green), deploys (off by default), environment changes (blue).
Default range: 2 days.
The user-journey dashboard gives each step its own column with screenshot, video, LCP, CLS and TBT.

Alert dashboards: every alert is a panel pair, left = change metric with threshold, right = 14-day raw history.
Direct tests use the median of LCP and First Visual Change, a 4-8 hour moving average, per-browser thresholds, and the change must hold across 3 pages.
WebPageReplay alerts use 21 runs and a Mann-Whitney U significance series, with a "No regressions" empty state.
Real-user alerts compare p75 and p95 over 24 hours with the same window 7 and 14 days earlier, plus "% of users faster than 0.5 / 0.8 s TTFB" style panels.

Published rationale:

- Percentage change is "easier for people to understand"; alert at 10% on all 3 URLs; history graph cut from 30 to 7 days because 30 hid regressions; First Meaningful Paint left off. https://calendar.perfplanet.com/2017/automating-web-performance-regression-alerts/
- Lab metrics chosen: First Visual Change, SpeedIndex, Visually Complete 85/95/99, CPU time, with standard deviation on every metric; Time To Interactive rejected as immature. https://phabricator.wikimedia.org/phame/post/view/117/
- Never average percentiles; use histogram buckets; p75 per minute. https://calendar.perfplanet.com/2018/measuring-wikipedia-page-load-times/
- Lighthouse not used. https://wikitech.wikimedia.org/wiki/Performance/Synthetic_testing

### 1.2 Mozilla Perfherder (public)

Alerts view columns: graph, Test (with subtest such as SpeedIndex or loadtime), Platform, Debug tools, Information (historical distribution: multimodal or ok), Tags and options (cold / warm), Magnitude (unsigned %, red or green bar), Confidence. https://firefox-source-docs.mozilla.org/testing/perfdocs/perftest-in-a-nutshell.html
Alerts are grouped per push with statuses untriaged / acknowledged / invalid / downstream / reassigned. https://firefox-source-docs.mozilla.org/testing/perfdocs/perf-sheriffing.html
Graph view: per point date, revision and value; a vertical line per alert; default 14 days; about 12 later points before a change is trusted; 2% default threshold. https://wiki.mozilla.org/TestEngineering/Performance/Sheriffing/Noise_FAQ
Infrastructure-change annotations were added in 2021. https://blog.mozilla.org/performance/2021/04/28/performance-sheriff-newsletter-march-2021/
Audience: sheriffs and patch authors.

### 1.3 Chromium perf dashboard (public)

Pages: recent regressions, alerts per rotation, cross-platform report graphs, a per-bug group report (bot, test, relative and absolute delta; "a long list of pages means widespread, a short one means edge case"), and a page to replay alert thresholds. https://raw.githubusercontent.com/catapult-project/catapult/master/dashboard/docs/pages-and-endpoints.md
Graph tooltip has a trace link and a Bisect button; the Pinpoint graph shows median dots with min/max bars; "within stddev is probably noise"; the dashboard does not show end-user impact. https://raw.githubusercontent.com/chromium/chromium/main/docs/speed/addressing_performance_regressions.md
Metric tiers: a top-level metric must be representative, stable, interpretable, elastic, orthogonal and consistent between lab and field. https://raw.githubusercontent.com/chromium/chromium/main/docs/speed/good_toplevel_metrics.md
Diagnostic metrics are of three kinds: summation (parts that add up to the top-level, with an explicit "unexplained" remainder), slicing, or proxy. https://raw.githubusercontent.com/chromium/chromium/main/docs/speed/diagnostic_metrics.md

### 1.4 GitHub

Internal "HPC" metric aligned with LCP, bucketed Instant under 200 ms / Fast under 1 s / Slow.
They moved from p90/p99 to "distribution quality" (share of navigations in fast plus instant), split by hard, Turbo and soft navigations, and reported before/after as a P10-P90 table (P50 1200 -> 700 ms). https://github.blog/engineering/architecture-optimization/from-latency-to-instant-modernizing-github-issues-navigation-performance/
Chart: https://github.blog/wp-content/uploads/2026/05/finalResults.png

### 1.5 Shopify (merchant-facing dashboard)

Three p75 cards for LCP, INP and CLS rated good / moderate / poor; click a card for the distribution and a daily series (grouped weekly below 20 views per day).
They replaced the Lighthouse Speed Score because it was lab-only. https://performance.shopify.com/blogs/blog/web-performance-dashboard
Internally the same data is queried more deeply. https://performance.shopify.com/blogs/blog/web-performance-tools-for-2026

### 1.6 Etsy (public quarterly report, historical)

Three sections: server-side (1% sample, box plots), synthetic (private WebPageTest, median start render and response per page), and real-user.
Week-vs-week comparison per quarter with narrative attribution to experiments.
They admit box plots hide bimodal shifts, and that a tool upgrade once invalidated the comparison. https://www.etsy.com/codeascraft/q2-2015-site-performance-report/

### 1.7 Netflix

TVUI regression testing: about 50 tests x 3 runs, min of 3 to remove upward outliers, per-build graphs; an anomaly is more than 4 standard deviations above the mean of the last 40 runs and fails the build; e-divisive change points over 100 runs are warnings only. https://netflixtechblog.com/fixing-performance-regressions-before-they-happen-eab2602b86fe
Edgar (tracing UI): trace waterfall plus logs plus metadata; a summarised session view for customer-service staff; built for the 20% of issue types that drive 80% of support load; 100% capture of chosen requests so engineers trust it; users explored under 1% of collected traces. https://www.infoq.com/articles/observability-edgar-netflix/ and https://netflixtechblog.com/building-netflixs-distributed-tracing-infrastructure-bb856c319304

### 1.8 Slack

Unified "time to visible" and "time to usable" metrics for analysts and product managers. https://slack.engineering/unified-cross-platform-performance-metrics/
Client traces: `api:request` split into queue / http / parse, `view_load:<feature>` with visible and up-to-date marks, trace id sent in an HTTP header and shared with the backend, viewed in Honeycomb, 1% sampling, deliberately no per-SQL spans on the client. https://slack.engineering/client-tracing-understanding-mobile-and-desktop-application-performance-at-scale/
Backend: flat span rows queried with SQL; typical question "am I missing my SLA because of slow DB queries on a specific endpoint?". https://slack.engineering/tracing-at-slack-thinking-in-causal-graphs/

### 1.9 Pinterest

Per-surface "Pinner Wait Time" plus Core Web Vitals as top line; the perf team owns the dashboards, surface teams own their metrics.
Alert: current value vs the max of the same time of day over the previous two weeks.
The dashboard is built as a "live investigation runbook": Initial section (did other surfaces move? when did it start? deploys and experiments overlaid on the x-axis) then Advanced section (log volume, critical-path timings, network requests, HTML streaming, congestion).
It is "limited to our most useful graphs"; memory, long tasks and middleware timings were moved to a perf-team-only dashboard. https://medium.com/pinterest-engineering/web-performance-regression-detection-part-2-of-3-9e0b9d35a11f

### 1.10 Airbnb

Page Performance Score 0-100 from Lighthouse-style curves (good above 0.7, poor below 0.5); web weights TTFCP 35 / TTFMP 15 / FID 30 / TBT 15 / CLS 5; daily capped average; traffic-weighted score for executives; dropped the single-metric "time to above-the-fold interactive". https://medium.com/airbnb-engineering/creating-airbnbs-page-performance-score-5f664be0936

### 1.11 Uber

Jaeger's default is a time sequence view, plus DAG and critical-path views, a minimap for large traces, and a duration histogram over search results; sampling is decided by the backend because full tracing is "prohibitively large". https://www.uber.com/blog/distributed-tracing/
CRISP: "Jaeger traces are hard to digest via visual inspection", so each trace is reduced to its critical path and aggregated at P50/P95/P99 into a heatmap and flame graphs. https://www.uber.com/blog/crisp-critical-path-analysis-for-microservice-architectures/

### 1.12 Skyscanner

"We disable everything, then enable what we need"; collector filter processors "to reduce noise and control costs"; cache 404s were cleared of error status because they were triggering 100% trace sampling. https://opentelemetry.io/blog/2026/devex-skyscanner/

### 1.13 LinkedIn (secondary)

Real-user data sliced by city, carrier, CDN, release and OS, heat map, week-over-week overlay; single-page-app load time per route transition at p50 and p90. https://www.linkedin.com/blog/engineering/optimization/measuring-and-optimizing-performance-of-single-page-applications

### 1.14 Gaps

No authentic 2020-2026 dashboard description was found for BBC or The Guardian.
Zalando's only primary material is Lighthouse CI as a pull-request status check with lab settings tuned to field p90. https://web.dev/case-studies/zalando

## 2. What Playwright-based and real-browser tools capture and show

These tools encode what practitioners consider relevant from a browser run.

| Tool | Per run / step | Default hierarchy | Summary across runs | Link to server traces |
|---|---|---|---|---|
| Checkly (Playwright) | FCP, LCP, CLS, TBT, TTFB per page; console and network logs; screenshots; trace/video on failure | Check -> run -> per-page tabs (timing ribbon, vitals, console, network) -> error log | Charts of run duration, first-navigation timings, error types | `traceparent` on every request plus `tracestate: checkly=true`; collector drops non-Checkly spans by that marker |
| Elastic Synthetics (Playwright) | Step duration, FCP, LCP, CLS, DCL, transfer size, network waterfall by phase, screenshot | Overview -> monitor -> journey (duration by step, last 10 runs) -> step (timing vs 24 h median) | Median of last 24 h for comparisons; no p75/p95 | Designed `baggage` with synthetic ids; not generally available |
| Grafana k6 browser / Synthetic Monitoring / Faro | `browser_web_vital_*`, `browser_http_req_duration`, data sent/received; one span per page navigation; screenshots | Performance overview (p75 vitals) -> browser timeline per page -> per-page table flagged orange/red | p75 ("Google recommends the 75th percentile"); thresholds by URL | Faro and k6 add `traceparent`; synthetic data tagged `k6_isK6Browser` and toggled separately from real users |
| Playwright itself | trace.zip: actions with duration, DOM snapshots, filmstrip, console, network with timing, errors | HTML report filterable by passed / failed / flaky -> test -> steps | None built in | None |
| Datadog Synthetics | Step duration ("fully loaded"), LCP, CLS, errors, resources table, screenshot | Test -> runs -> step | Avg duration, p75 LCP/CLS trends | Trace headers on allow-listed URLs with `x-datadog-origin: synthetics-browser` |
| sitespeed.io / WebPageTest | Visual metrics (First Visual Change, SpeedIndex, Last Visual Change), FCP, LCP, CLS, TBT, long tasks, TTFB, size, requests | Grafana rows: Per run, Page metrics, Page history | Median; default 3 runs, "5 or more when a page is noisy"; stores min, p10, median, p90, p99, max, stddev | None |
| SpeedCurve | Backend, Start Render, SpeedIndex, LCP, TTI, page load, blocking JS/CSS, CPU, content breakdown | Site (filmstrips) -> page trends -> tests -> details | Median; minimum 3 checks, raise to 5 then 7, odd numbers | None |
| Sentry | Web vitals score (LCP 30 / INP 30 / CLS 15 / FCP 15 / TTFB 10), p75 per vital | Pages table -> sample loads -> trace view; queries table sorted by time spent | p75 | Same trace id in browser and backend |

Sources: https://www.checklyhq.com/docs/monitoring/check-results/, https://www.checklyhq.com/docs/resolve/traces/how-it-works.md, https://www.elastic.co/docs/solutions/observability/synthetics/analyze-data, https://grafana.com/docs/k6/latest/using-k6-browser/metrics/, https://grafana.com/docs/grafana-cloud/testing/k6/analyze-results/inspect-browser-test-results.md, https://playwright.dev/docs/trace-viewer, https://docs.datadoghq.com/synthetics/browser_tests/test_results/, https://docs.datadoghq.com/synthetics/apm/, https://www.sitespeed.io/documentation/sitespeed.io/metrics/, https://raw.githubusercontent.com/sitespeedio/grafana-bootstrap-docker/main/dashboards/graphite/PageMetrics.json, https://www.sitespeed.io/documentation/sitespeed.io/web-performance-testing-in-practice/, https://support.speedcurve.com/docs/test-details, https://speedcurve.com/blog/performance-budgets-guide/, https://docs.sentry.io/product/dashboards/sentry-dashboards/frontend/web-vitals.md

What the makers say not to do:

- Playwright: `networkidle` is "DISCOURAGED ... rely on web assertions to assess readiness instead". https://playwright.dev/docs/api/class-page#page-wait-for-load-state
- Checkly: "avoid networkidle"; Playwright traces and video add 30-50% runtime, so keep them for failures. https://checklyhq.com/learn/headless/avoiding-hard-waits
- sitespeed.io and SpeedCurve: do not use the Lighthouse performance score for monitoring; SpeedCurve also says "don't rely on Load Time". https://www.sitespeed.io/documentation/sitespeed.io/configuration/, https://speedcurve.com/blog/performance-budgets-guide/
- SpeedCurve budgets: budget on Backend, Start Render, LCP, CLS and Total Blocking Time; skip SpeedIndex, Load Time, Visually Complete, FCP and TTI; set the budget at the worst value of the last 2-4 weeks.

Common denominator per run: a wall-clock step duration, a few paint milestones, CLS, TTFB, resource count and bytes, a network table or waterfall, console errors, a screenshot (often only on failure), pass/fail.
Hierarchy is always list -> run -> step or page -> waterfall or trace.
Datadog's `view.loading_time` (page load or the first 100 ms with no network or DOM activity) is the closest built-in analogue to our "usable" rule. https://docs.datadoghq.com/real_user_monitoring/browser/monitoring_page_performance/

## 3. What OpenTelemetry and .NET dashboards show developers

### 3.1 .NET Aspire Dashboard (Microsoft)

Traces list: timestamp, name, span count, duration, with a radial icon comparing each trace's duration to the others and an error icon on failed traces.
Trace detail: one row per span, error icons, an arrow with the destination address for calls that leave the app, attributes per span, and a span filter that keeps surrounding context.
Metrics: pick a meter and instrument (for example `System.Net.Http` / `http.client.request.duration`), chart or table, rows per dimension such as `error.type`, exemplar dots that open the linked trace.
Structured logs carry a Trace column that links to the trace, and the trace page links back to logs. https://aspire.dev/dashboard/explore/
Health endpoints are filtered out of traces at the SDK. https://aspire.dev/get-started/csharp-service-defaults/
Positioned as "a local OpenTelemetry viewer" for development, not retention. https://aspire.dev/dashboard/overview/

### 3.2 OpenTelemetry Demo dashboards (the project's own defaults)

Dashboard JSON in `src/grafana/provisioning/dashboards/demo/`:

- demo-dashboard: "Requests Rate by Span Name", "Error Rate by Span Name", "Average Duration by Span Name" (p50 from span-metrics histograms), log records by severity, runtime CPU and memory, "Service Dependency" node graph. https://raw.githubusercontent.com/open-telemetry/opentelemetry-demo/main/src/grafana/provisioning/dashboards/demo/demo-dashboard.json
- spanmetrics-dashboard: "Top 3x3 - Service Latency - quantile95", "Top 7 Services Mean Rate", "Top 7 Services Mean ERROR Rate", "Top 7 span_names and Errors (APM Table)", "Top 7 Highest Endpoint Latencies". https://raw.githubusercontent.com/open-telemetry/opentelemetry-demo/main/src/grafana/provisioning/dashboards/demo/spanmetrics-dashboard.json
- apm-dashboard: per service "Duration" (p95 and average), "Error", "Request Rate", then tables "HTTP Operations" (RPS, error %, p99), "Outbound HTTP Services", "Outbound Databases" (from `db.client.operation.duration`), host CPU and memory, logs, traces. https://raw.githubusercontent.com/open-telemetry/opentelemetry-demo/main/src/grafana/provisioning/dashboards/demo/apm-dashboard.json
- exemplars-dashboard: latency heatmap plus p95 with exemplars linking to traces. https://raw.githubusercontent.com/open-telemetry/opentelemetry-demo/main/src/grafana/provisioning/dashboards/demo/exemplars-dashboard.json

### 3.3 Grafana (Application Observability, Tempo, Traces Drilldown)

Service inventory: one row per service with Rate, Errors and Duration (p95) trends. https://grafana.com/docs/grafana-cloud/monitor-applications/application-observability/manual/inventory.md
Service overview: Rate, Errors, Duration, duration histogram, "Outbound and databases" and "Inbound" tables with rate / errors / p95 per neighbour, an Operations panel by `span_name`, and a Runtime tab for .NET CPU and memory. https://grafana.com/docs/grafana-cloud/monitor-applications/application-observability/manual/service.md
Span metrics generated from traces: `traces_spanmetrics_calls_total`, `traces_spanmetrics_latency`, default labels service / span_name / span_kind / status_code; filter to server spans only; "span_name is usually the largest cardinality driver". https://grafana.com/docs/tempo/latest/metrics-generator/span_metrics/
A client span carrying `db.system` or `db.namespace` becomes a database edge in the service graph. https://grafana.com/docs/tempo/latest/metrics-from-traces/service_graphs/
Traces Drilldown: pick root spans or all spans, then Rate / Errors / Duration; tabs Breakdown, Comparison (selection vs baseline), Root cause errors, Root cause latency, Traces; attributes ordered by contribution to the selected metric; trace view filters "Critical path", "Errors", "High latency". https://grafana.com/docs/grafana/latest/explore/simplified-exploration/traces/investigate/
Rationale: "the investigation starts where your eyes already are: the RED metrics"; root-cause views "aggregate the most common error paths across hundreds or thousands of traces". https://grafana.com/blog/2025/05/08/traces-drilldown-generally-available/

### 3.4 Azure Application Insights

Application Map: components as nodes, HTTP calls as edges; filters on error rate, average call duration and call count with percentile hints; documented recipes "Hide low-traffic connectors" and "Remove noisy components". https://learn.microsoft.com/en-us/azure/azure-monitor/app/app-map
Performance view: operations with count and average duration (switchable to 95th percentile); selecting one shows the duration distribution and a "Top 3 Dependencies" card; drill into a sample for the end-to-end Gantt with the entry request on top and dependency rows below; unexplained gaps mean "in-process is the likely root cause". https://learn.microsoft.com/en-us/azure/azure-monitor/app/failures-performance-transactions
Smart Detection: response-time degradation, dependency duration degradation, slow performance pattern; needs 8 days of baseline; reports average and 90th percentile on the day vs the previous 7; no N+1 detector. https://learn.microsoft.com/en-us/azure/azure-monitor/alerts/smart-detection-performance

### 3.5 Honeycomb

Charity Majors: dashboards she opposes are "collections of metrics-based graphs that you cannot click on to dive deeper or break down or pivot"; "every dashboard is an answer to a question someone asked at some point"; keep a few static dashboards as "a list of starter queries"; percentile-only views "can cover over a multitude of sins", so prefer heatmaps and max/min; expire unused dashboards within a month. https://charity.wtf/p/notes-on-the-perfidy-of-dashboards
BubbleUp: draw a box on a heatmap, see which attributes differ between the selection and the baseline; stated use "the cause of a slow API". https://docs.honeycomb.io/working-with-your-data/bubbleup
SLO view: budget burndown, historical compliance, heatmaps of passing vs failing events. https://docs.honeycomb.io/reference/honeycomb-ui/slos/slo-detail-view/

### 3.6 Sentry performance issue detectors (exact rules)

- N+1 API calls: 10 or more `http.client` GETs starting within 5 ms of each other, total over 300 ms, same URL after stripping ids; static resources excluded. https://docs.sentry.io/product/issues/issue-details/performance-issues/n-one-api-calls/
- N+1 DB queries: sequential non-overlapping DB spans with similar text, total over 50 ms, usually 5 or more, with a preceding "source" span; evidence shows transaction, parent span, preceding span, repeating span and the waterfall. https://docs.sentry.io/product/issues/issue-details/performance-issues/n-one-queries/
- Slow DB query: SELECT of 500 ms or more, seen 100 times before an issue is raised; evidence includes "Duration Impact". https://docs.sentry.io/product/issues/issue-details/performance-issues/slow-db-queries/
- Consecutive DB queries: time saved by running in parallel over 100 ms and over 10% of the sequential time. https://docs.sentry.io/product/issues/issue-details/performance-issues/consecutive-db-queries/
- Consecutive HTTP: more than 3 sequential spans each over 500 ms with gaps under 500 ms, time saved over 2 s. https://docs.sentry.io/product/issues/issue-details/performance-issues/consecutive-http/
- Large render-blocking asset: over 500 kB and at least 33% of FCP. https://docs.sentry.io/product/issues/issue-details/performance-issues/large-render-blocking-asset/

### 3.7 SQL-side views

- Query Store (SSMS): "Regressed Queries" filterable by duration (default), CPU, logical reads or wait time; "Query Wait Statistics" bar chart by wait category leading to the contributing queries. https://learn.microsoft.com/en-us/sql/relational-databases/performance/monitoring-performance-by-using-the-query-store
- Azure Query Performance Insight: top 5 queries by CPU by default; custom view by CPU, duration or execution count; an explicit "chatty" section where a high execution count points at network round trips. https://learn.microsoft.com/en-us/azure/azure-sql/database/query-performance-insight-use
- Grafana community dashboard 21378 for SQL Server: "Top 10 slowest queries", "Top 10 CPU-heavy queries", "Top 10 most executed queries", "Top 15 wait types (excludes benign waits)", "Active blocking chains". https://grafana.com/grafana/dashboards/21378-microsoft-sql-server-dashboard/
- OpenTelemetry naming: a stored procedure span should be named `EXECUTE <procedure>` with `db.stored_procedure.name`, low cardinality. https://opentelemetry.io/docs/specs/semconv/database/database-spans/

## 4. Views for non-technical stakeholders

### 4.1 Executive and business views

- web.dev "Why speed matters": one metric paired with one business outcome per case; hides baselines, absolute seconds, sample size. https://web.dev/learn/performance/why-speed-matters/
- web.dev Vodafone case: 50/50 split, LCP 8.3 s -> 5.7 s, also reports a metric that got worse. https://web.dev/case-studies/vodafone
- Akamai mPulse Executive Overview: four widgets only (summary, page performance, device performance, geography), no waterfalls or percentile tables. https://techdocs.akamai.com/mpulse/docs/to-the-top
- SpeedCurve status dashboard: one row per budget, target vs actual, red flag, time out of budget; quantify wins as sentences ("improved start render by 32%"); do not react to a single breached number. https://speedcurve.com/blog/web-performance-budgets-status-dashboard/
- Catchpoint: number tiles coloured by threshold for quick reads; scatterplots only for analysts. https://docs.catchpoint.com/docs/selecting-a-visualization

### 4.2 Before/after practice in engineering posts

- .NET 9 performance post: both versions in one run, Release build, Mean and Ratio columns with baseline 1.00, exact machine stated, "unlikely to match exactly" on other hardware. https://devblogs.microsoft.com/dotnet/performance-improvements-in-net-9/
- ASP.NET Core 8: separate load-generator and app machines so they do not compete for CPU. https://devblogs.microsoft.com/dotnet/performance-improvements-in-aspnet-core-8/
- GitHub Issues: per-percentile before/after table in ms plus share of instant / fast / slow; honest that the tail improved least. (section 1.4)
- SoundCloud: deploy marked on the chart; refuses to quote a low-traffic trough; 7-day view so bands do not overlap. https://developers.soundcloud.com/blog/one-line-of-python-and-a-3x-drop-in-p99
- Atlassian Bitbucket: average and P99 both reported; admits graphs show worst cases. https://www.atlassian.com/blog/it-teams/an-exciting-update-on-diff-and-merge-performance

### 4.3 SLO-style management views

- Google SRE Workbook: a table of services, met the quarterly objective yes/no, trend vs last quarter, "for communicating with other teams"; "have as few SLOs as possible". https://sre.google/workbook/implementing-slos/
- Datadog: status % vs target, remaining budget, 7/30/90-day windows; a 0-100 reliability score for leadership, green at 80 or above. https://docs.datadoghq.com/dashboards/widgets/slo/
- Nobl9: healthy / at risk / unhealthy; for executives show only green and red; weekly comparison to the previous report. https://nobl9.com/resources/system-health-review-report

### 4.4 Public sector

- GOV.UK Performance Platform: four mandatory KPIs per service (cost per transaction, user satisfaction, completion rate, digital take-up), published monthly, one page per service; 2021 guidance: use the mode alongside the mean, use indicators to prompt conversations. https://www.gov.uk/service-manual/measurement/performance-platform, https://services.blog.gov.uk/2021/04/22/how-service-specific-performance-indicators-can-improve-a-service/
- US performance.gov: seven customer-experience measures on a 1-5 scale, quarterly; no speed metric. https://www.performance.gov/cx/

### 4.5 Internal line-of-business products: the one number they chose

- Microsoft Power Apps Monitor: "Time to interactive" (screen becomes interactive) and "Time to full load" (all data requests complete), daily, with recommendations phrased as user impact. https://learn.microsoft.com/en-us/power-platform/admin/monitoring/monitor-power-apps
- Salesforce "Experienced Page Time": a "usable state" metric; buckets under 3 s / 3-5 s / over 5 s; median per page. https://trailhead.salesforce.com/content/learn/modules/lightning-experience-performance-optimization/measure-lightning-experience-performance-and-experience-page-time-ept
- ServiceNow: one total per page split into network / server / browser. https://www.servicenow.com/docs/r/impact/io-core-performance-metrics.html

### 4.6 Chart conventions for before/after

- Datawrapper: an arrow plot "emphasizes the change between values more than the values themselves", exactly two dates; never rely on colour alone, add a symbol. https://www.datawrapper.de/blog/new-arrow-and-range-plots
- Storytelling with Data: slopegraph for two points, colour only the takeaway, state it in words. https://www.storytellingwithdata.com/blog/2018/6/1/swdchallenge-slopegraph
- web.dev: p75 means "a majority of visits" met the target without being swayed by outliers; p95 is swayed by 5 of 100 visits. https://web.dev/articles/defining-core-web-vitals-thresholds

## 5. Patterns across all sources

1. Hierarchy is always overview -> one page or service -> one run or trace, with template variables (page, browser, aggregation) rather than copied dashboards.
2. Lab runs: median or min of N, spread shown (stddev or min/max bars), at least 3-5 runs for a median and 20 or more for a tail percentile; field data: p75; percentiles are never averaged.
3. Change is shown as a percentage next to the absolute value, compared with the same window a week or two earlier, and must agree across several pages before it counts.
4. Deploy and test-run markers on the x-axis are the primary root-cause tool (Wikimedia, Pinterest, Mozilla, SoundCloud).
5. Few top-line metrics; diagnostics one level down; diagnostics must add up to the top line with an explicit remainder (Chromium); everything else goes to a team-only dashboard (Pinterest) or expires (Honeycomb).
6. The developer trace screen converges on: per-service rate / errors / p95, an operations table, an outbound-dependencies table with databases as peers, a slow-traces list, and a waterfall with critical-path, high-latency and error filters; the better tools add slow-vs-fast comparison.
7. Known anti-patterns are detected by rule, not by eye: N+1 calls, slow queries, sequential calls, render-blocking assets (Sentry; Query Performance Insight's "chatty" view).
8. Noise is cut at the source (health checks, static files, third-party, benign 404s), span metrics are built from server spans only, names are kept low-cardinality, and low-volume critical flows keep 100% sampling.
9. Synthetic traffic is marked so it can be separated from real users (`tracestate`, `x-datadog-origin`, `k6_isK6Browser`); the link to server traces is always `traceparent` on the browser's HTTP requests.
10. Non-technical views use buckets or a score, never percentiles; before/after is absolute seconds and %, same environment and data, sample size stated, regressions included, business outcomes only when actually measured.
11. Every dashboard says who owns it, where the data comes from, and how to read it.

## 6. What this means for perf-platform

### 6.1 Developer dashboard (proposed structure, for discussion)

Level 1 - Screens (answers "which screens are over target and is it getting worse?"):

- One row per screen: runs in range, median and p95 usable time, target, pass/fail colour plus symbol, trend vs previous session (Wikimedia summary, SRE table).
- A `function` variable: median / p95 / stddev / max (Wikimedia).
- Session and deploy annotations on every time chart.
- A Meta row: environment, code commit, run count, owner, "how to read this".

Level 2 - One screen (answers "which step is the big one, which API, which query?"):

- The 5-step bar: server builds page, browser loads scripts, connection starts, data loads, screen draws, plus "unexplained" so the parts add up (Chromium summation rule).
- API calls for this screen: a table of calls per load, order, median and p95, errors, with sequential chains highlighted (OTel apm "Outbound HTTP Services", Sentry consecutive-HTTP rule).
- Stored procedures behind those calls: median and p95 duration, executions per load, waits where available (OTel apm "Outbound Databases", Query Store).
- Detector panels, each a yes/no with evidence: N+1 (Sentry rule: 10 or more same-URL calls within 5 ms), sequential calls that could run in parallel, duplicate calls per load.
- Machine and database load during the runs on the same timeline: CPU, memory, thread-pool queue per service; DTU % for the legacy DB.

Level 3 - One run (answers "why was this run slow?"):

- The slowest runs listed first, each linking to its trace trees.
- The waterfall with "critical path", "high latency" and "errors" filters (Grafana).
- A slow-vs-fast comparison where possible (Grafana Comparison tab, Honeycomb BubbleUp).

Hidden from the dashboard but kept in storage: static files, third-party requests (shown only as one "scripts" step), framework paths, spans under about 5 ms, the circuit root span's own duration.

### 6.2 Client view (proposed structure, for discussion)

- Header text: "Time until the screen is usable, measured by a robot opening each screen N times, same data, same environment."
- Headline tiles: screens meeting target out of total; overall typical and slow-case seconds before -> after.
- One row per screen: dot "before", arrow "after", in seconds, target as a reference line, sorted by biggest gain; p95 as a lighter second marker (Datawrapper arrow plot).
- A small table: screen, typical and slow-case before/after, change in seconds and %, runs, environment; screens that regressed stay in the table.
- Buckets instead of percentiles where words are needed: fast under 3 s, slow 3-8 s, very slow over 8 s (GitHub, Salesforce precedent).
- Nothing else: no traces, no queries, no percentile tables beyond typical and slow-case.

### 6.3 Runner additions suggested by the tool survey

- Record per run: TTFB, DOMContentLoaded, load, resource count and bytes, console errors, and a screenshot on failure (already partly collected; make them spans so the trace adds up).
- Mark synthetic traffic: add a `tracestate` or `baggage` marker on every request the runner makes, so dashboards and the collector can separate perf runs from real users (Checkly, Datadog, k6 precedent).
- Keep Playwright traces and video for failed runs only (Checkly's 30-50% overhead finding).
- Record standard deviation per screen per session and show it (Wikimedia, sitespeed.io).

### 6.4 Do not do

- No averages as a headline; no averaged percentiles.
- No Lighthouse score, no `networkidle`, no "load" event as "usable".
- No percentage without the absolute seconds beside it.
- No mixing environments, data sets, or cold vs warm in one comparison; state N and environment on the page.
- No colour-only pass/fail.
- No panel that nobody has a question for; every panel gets a one-line "answers: ..." caption.

## 7. Directly readable examples

Open these to see real dashboards, not descriptions:

- Wikimedia Performance summary: https://grafana.wikimedia.org/d/cZgMg49Wz
- Wikimedia synthetic page drill-down: https://grafana.wikimedia.org/d/IvAfnmLMk
- Wikimedia synthetic alerts: https://grafana.wikimedia.org/d/000000318
- Wikimedia login user journey: https://grafana.wikimedia.org/d/d-pdqGBGdse
- OpenTelemetry demo dashboards (JSON): https://github.com/open-telemetry/opentelemetry-demo/tree/main/src/grafana/provisioning/dashboards/demo
- sitespeed.io PageMetrics dashboard (JSON): https://raw.githubusercontent.com/sitespeedio/grafana-bootstrap-docker/main/dashboards/graphite/PageMetrics.json
- Grafana SQL Server dashboard 21378: https://grafana.com/grafana/dashboards/21378-microsoft-sql-server-dashboard/
- Mozilla Perfherder: https://treeherder.mozilla.org/perfherder/alerts
- Chromium perf dashboard docs with screenshots: https://chromium.googlesource.com/chromium/src/+/main/docs/speed/addressing_performance_regressions.md
- GitHub before/after chart: https://github.blog/wp-content/uploads/2026/05/finalResults.png
- Shopify merchant dashboard screenshots: https://performance.shopify.com/blogs/blog/web-performance-dashboard

## 8. Gaps and caveats

- No organisation publicly describes a synthetic-run -> backend-trace drill-down; we are designing that ourselves, using the same `traceparent` plus marker mechanism the vendors use.
- BBC and The Guardian: no authentic dashboard material in 2020-2026.
- LinkedIn and Pinterest part 1 and 3 pages were partly blocked; details come from excerpts.
- Elastic's trace link is a design, not a shipped feature.
- Several vendor docs describe cloud products; the principles transfer, the exact panels do not.
