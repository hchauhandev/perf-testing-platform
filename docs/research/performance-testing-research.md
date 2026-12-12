# Performance Testing - What Good Teams Do, Filtered for a Blazor Server App

Date: 14 Oct 2026.
Purpose: decide what perf-platform should capture and show, based on practice that fits our stack.
Sources are listed per section; a few (marked "check") came from secondary sources and must be verified before we rely on them.

## Our context (the filter)

- A business application with a few hundred users, not a public site with millions.
- .NET 10, Blazor Server inside Razor Pages: the page arrives first, then a live connection ("circuit") loads data on the server.
- Several internal APIs, Azure SQL, Dapper stored procedures and EF Core.
- Hosted on Azure; small team; low cost; the setup must be reusable for other projects (mostly .NET on Azure).

Anything built for public sites, huge traffic, or big dedicated perf labs was dropped.

## Summary

1. Good teams measure four layers, each with a small fixed set of numbers: **screen** (what the user feels), **services** (our APIs), **database**, **machine**.
2. For screens, standard web metrics (LCP, INP, Lighthouse) do not fit Blazor Server well; Google itself recommends a custom "usable" metric for app-specific moments. Our "time to usable" is the right headline, but it must be split into phases that add up.
3. For services and machines, .NET 10 and Azure SQL already have the needed numbers built in; we only switch them on and filter. No paid tool needed.
4. Teams keep every raw result and compare against history to find slowdowns; small teams use simple statistics on a nightly series.
5. Dashboards that work are layered: overview -> one screen -> one cause, one question per panel.
6. Biggest correction to our current setup: **laptop numbers are not a baseline**. Every source says measure on one fixed, dedicated environment. The laptop proves the method only.

## 1. What to measure, by layer

### Screen (what the user feels)

- LCP can land on a "Loading..." placeholder and stops at the first click; INP leaves out the server round trip that a Blazor click makes. Neither measures "usable" for us. [web.dev/lcp](https://web.dev/articles/lcp), [web.dev/inp](https://web.dev/articles/inp)
- Google recommends custom metrics (Element Timing, User Timing marks) for app-specific moments. [web.dev/custom-metrics](https://web.dev/articles/custom-metrics)
- Google splits a load into phases that add up (server time, resource delay, resource load, render delay). [Chrome LCP breakdown](https://developer.chrome.com/docs/performance/insights/lcp-breakdown)
- For a Blazor Server app the phases would be:

```
time to usable =  server builds page  (TTFB)
               +  browser loads scripts/styles (incl. third-party)
               +  live connection starts (circuit)
               +  data loads (our APIs + stored procedures)
               +  screen draws
```

- Third-party scripts are measured by running with them blocked and comparing. [web.dev third-party JS](https://web.dev/articles/optimizing-content-efficiency-loading-third-party-javascript/)
- Real-user monitoring (measuring real users' browsers) is cheap with Grafana Faro and fits our stack, but with a few hundred users read trends, not exact percentiles. [Faro](https://grafana.com/blog/2023/10/25/the-benefits-of-web-performance-testing-with-grafana-k6-browser-and-grafana-faro)

### Services (our 5 APIs and the web app)

- Standard method for request services is **RED**: Rate (requests per second), Errors, Duration (p50/p95). Google SRE adds Saturation ("how full"). [Google SRE](https://sre.google/sre-book/monitoring-distributed-systems/), [Wilkie RED](https://grafana.com/files/grafanacon_eu_2018/Tom_Wilkie_GrafanaCon_EU_2018.pdf)
- .NET 10 has these built in: request duration per route, call duration per API, and time waiting for a free connection (shows connection-pool exhaustion). [ASP.NET Core metrics](https://learn.microsoft.com/en-us/aspnet/core/log-mon/metrics/built-in), [System.Net metrics](https://learn.microsoft.com/en-us/dotnet/core/diagnostics/built-in-metrics-system-net)
- Blazor has its own built-in numbers in .NET 10: active circuits, event handling time, render time. [Blazor performance](https://learn.microsoft.com/en-us/aspnet/core/blazor/performance/)
- Stack Overflow (.NET + SQL Server, very close to us) records per request: how many SQL/HTTP calls and how long, and keeps the slowest examples per route. [Nick Craver](https://nickcraver.com/blog/2018/11/29/stack-overflow-how-we-do-monitoring/)

### Database (Azure SQL)

- Query Store is on by default in Azure SQL and keeps, per query and per stored procedure: duration, CPU, reads, executions and what it waited on, over time. [Query Store](https://learn.microsoft.com/en-us/sql/relational-databases/performance/monitoring-performance-by-using-the-query-store)
- Database load (DTU %) and worker usage are kept every 15 s for 1 hour and every 5 min for 14 days. [Azure SQL DMVs](https://learn.microsoft.com/en-gb/azure/azure-sql/database/monitoring-with-dmvs?view=azuresql)
- The smallest DTU tiers allow few concurrent workers; hitting the worker limit causes errors. [DTU limits](https://learn.microsoft.com/en-us/azure/azure-sql/database/resource-limits-dtu-single-databases)

### Machine (each service process)

- Standard method for resources is **USE**: Utilization (how busy), Saturation (how much is waiting), Errors. [Brendan Gregg](https://brendangregg.com/usemethod.html)
- .NET 10 built-in: CPU, memory, garbage-collection pauses, thread pool size and queue length, exceptions, lock contention. [Runtime metrics](https://learn.microsoft.com/en-us/dotnet/core/diagnostics/built-in-metrics-runtime)
- Thread pool starvation (CPU low, queue growing, threads slowly climbing) is the main risk for code using `.Result` / `.Wait()`. [Microsoft](https://learn.microsoft.com/en-us/dotnet/core/diagnostics/debug-threadpool-starvation)

## 2. How they test

| Test type | What it answers | For this platform |
|---|---|---|
| Single-user speed (what we built) | How fast is a screen for one user? | **Now** - core nightly test |
| Load (expected users) | Does it stay fast with 50-300 users? | **Next** |
| Soak (hours of load) | Do memory or connections leak over time? | **Later** - matters for Blazor circuits |
| Stress / breakpoint | Where does it break? | Occasionally, before big releases |
| Spike | Sudden traffic jump | Skip - public-app concern |

Sources: [k6 test types](https://grafana.com/docs/k6/next/testing-guides/test-types.md), [Microsoft Well-Architected PE:06](https://learn.microsoft.com/en-us/azure/well-architected/performance-efficiency/performance-test).

Noise control (all sources agree):

- One fixed, dedicated test machine; never a shared or burstable one; never run tests in parallel on it. Identical cloud machines can differ by up to 30%. [Lighthouse variability](https://github.com/GoogleChrome/lighthouse/blob/main/docs/variability.md), [sitespeed.io](https://www.sitespeed.io/documentation/sitespeed.io/web-performance-testing-in-practice/)
- Fixed network and CPU throttling so runs are comparable.
- Median needs ~5 runs; p95 needs ~20+.
- Measure both cold (first visit) and warm (repeat visit) - internal users mostly revisit.
- Keep a simple baseline page in every run to see the test rig's own noise.

## 3. How results are stored and compared

- Every mature team keeps raw per-run results tagged with commit, test, environment and machine, plus a time series over sessions. [MongoDB](https://arxiv.org/pdf/2003.00584), [Mozilla Perfherder](https://firefox-source-docs.mozilla.org/testing/perfdocs/perf-sheriffing.html), [Chromium](https://chromium.googlesource.com/chromium/src/+/a753229/docs/speed/perf_regression_sheriffing.md)
- Fixed thresholds ("10% slower = fail") were too noisy for MongoDB; they moved to change-point detection on the nightly series. [MongoDB paper](https://arxiv.org/pdf/2003.00584)
- Simplest fit for a small team: Apache Otava (open source, reads CSV, deterministic, can mark Grafana dashboards). [Otava](https://otava.apache.org/), [paper](https://arxiv.org/pdf/2301.03034)
- Our per-run JSON files are already the right raw format; we add a flat history file and run the comparison nightly.

## 4. How dashboards are designed

- Grafana's own guidance: layered drill-down, one question per dashboard, rows per service in data-flow order, dashboards stored as code. [Grafana best practices](https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/best-practices/)
- RED panels show the user impact; USE panels show the machine cause. [AWS Grafana guide](https://docs.aws.amazon.com/grafana/latest/userguide/v10-dash-bestpractices.html)
- Test runs and deploys appear as markers on every time chart, so a spike can be matched to a run. [Grafana annotations](https://grafana.com/docs/grafana/v13.2/developer-resources/api-reference/http-api/api-legacy/annotations.md)
- "Screen slow -> which service" is shown with a service map and per-service timings generated from traces (Tempo metrics-generator), not by reading raw traces. [Tempo metrics-generator](https://grafana.com/docs/tempo/latest/metrics-generator/)
- Trace noise is removed at the source (drop static files and framework paths) and by keeping all errors and slow traces but only a share of the rest. [OTel ASP.NET Core filter](https://github.com/open-telemetry/opentelemetry-dotnet-contrib/blob/main/src/OpenTelemetry.Instrumentation.AspNetCore/README.md)

## 5. Cost

- Self-hosted Grafana stack: free licence; we pay for one small VM and upkeep. Fine for the pilot.
- Grafana Cloud free tier: 14-day retention, small caps. [Free tier](https://grafana.com/products/cloud/free-tier)
- Application Insights: ~$2.30/GB ingested after 5 GB/month free (check). Gives the screen -> dependency drill-down out of the box and also covers production. [Pricing](https://azure.microsoft.com/pricing/details/log-analytics/)
- Azure Managed Grafana: Standard tier only, per instance-hour plus per user. [Overview](https://learn.microsoft.com/en-us/azure/managed-grafana/overview)

## 6. Popular practices that do NOT fit us

| Practice | Why not |
|---|---|
| Lighthouse score / Google field data (CrUX) | Needs public, high-traffic pages; misses Blazor's server work |
| LCP or INP as "usable" | Miss the data loading over the circuit |
| Microbenchmarks as the main signal | Answer "is this function faster", not "why is this screen slow" |
| Multi-region load farms, flash-sale tooling | Built for millions of users |
| Sheriff rotations, automated bisect labs | Need dedicated staff and machine fleets |
| Paid APM per host | Duplicates what .NET + OTel + Query Store already give |
| Kubernetes metrics | The app runs on App Service |
| Laptop / IIS Express numbers as a baseline | Measures the laptop, not the system |

## 7. Proposed capture list

| Layer | Capture | Shown as |
|---|---|---|
| Screen | Time to usable (p50/p95), split into the 5 phases; cold and warm; third-party impact (with vs blocked) | Overview tiles + phase bar per screen |
| Services | Per API route: calls per screen load, duration p50/p95, errors; time waiting for a connection | Journey map + one row per API |
| Database | Per stored procedure: duration, CPU, reads, executions, waits; DTU % and workers during runs | Top slow procedures + DB load chart |
| Machine | Per service: CPU, memory, thread pool queue, GC pauses, exceptions; Blazor active circuits | Charts on the same timeline as the runs |
| History | Every run tagged with commit, environment, machine; nightly comparison | Trend line per screen with change markers |

Deliberately hidden from dashboards (still stored): static files, third-party calls (except as one "third-party" phase), framework requests, spans under ~5 ms.

## 8. Decisions needed

1. Approve the capture list (section 7), or remove items.
2. Test environment: keep the laptop for building, but where should real numbers come from? Options: the existing dev App Service (shared, noisy) or a small dedicated test environment.
3. Database metrics: OK to read Query Store and resource stats on both Azure SQL databases (read-only)?
4. Real-user monitoring (Faro) now, or later?
5. Backend: stay on self-hosted Grafana for the pilot (recommended), decide Azure later by cost.
