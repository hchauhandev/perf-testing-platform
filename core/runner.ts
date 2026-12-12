import { context as otelContext, propagation, SpanStatusCode, trace, type Context, type Tracer } from '@opentelemetry/api';
import { mkdirSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { loadProjectConfig, loadSecrets } from './config.ts';
import { networkCheck } from './network.ts';
import { startMetrics, type Metrics } from './metrics.ts';
import { screenWindows, serverBreakdown, TempoClient } from './server-breakdown.ts';
import { gitCommit, printSummary, summarize, writeResults } from './report.ts';
import { sessionModule, telemetryOf } from './project.ts';
import { buildSessionInfo, gitBranch, sessionDisplayName, sessionIdFromDate } from './session.ts';
import { startTracing } from './tracing.ts';
import { SetupLostError, type Journey, type LoginJourney, type Mode, type ProjectConfig, type RunResult } from './types.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

interface Cli {
  project: string;
  runs?: number;
  journey?: string;
  env?: string;
  label?: string;
  note?: string;
  branch?: string;
  commit?: string;
  headed: boolean;
}

function parseCli(argv: string[]): Cli {
  const [project, ...rest] = argv;
  if (!project) throw new Error('Usage: npm run perf -- <project> [--env name] [--label name] [--note "what changed"] [--branch name] [--commit sha] [--runs N] [--journey name] [--headed]');
  const flag = (name: string) => {
    const i = rest.indexOf(`--${name}`);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  const runs = flag('runs');
  return {
    project,
    runs: runs ? Number(runs) : undefined,
    journey: flag('journey'),
    env: flag('env'),
    label: flag('label'),
    note: flag('note'),
    branch: flag('branch'),
    commit: flag('commit'),
    headed: rest.includes('--headed'),
  };
}

function loadConfig(cli: Cli): { config: ProjectConfig; projectDir: string; branch: string } {
  const projectDir = join(ROOT, 'projects', cli.project);
  const config = loadProjectConfig(cli.project);
  config.environment = cli.env ?? config.defaultEnvironment;
  const target = config.environments[config.environment];
  if (!target) throw new Error(`No environment "${config.environment}" in ${cli.project}/config.yaml (have: ${Object.keys(config.environments).join(', ')})`);
  loadSecrets(cli.project, config.environment);
  config.baseUrl = target.baseUrl;
  config.services = target.services;
  config.label = cli.label ?? 'current';
  config.note = cli.note ?? '';
  config.module ??= config.project;
  if (target.remote && !cli.commit) {
    throw new Error(`Environment "${config.environment}" runs deployed code: pass --commit <deployed commit> (and --branch <name>) so the dashboards name the right build`);
  }
  config.commit = cli.commit ?? gitCommit(config.appRepoPath);
  const branch = cli.branch ?? (target.remote ? '' : gitBranch(config.appRepoPath));
  if (cli.runs) config.runs = cli.runs;
  if (cli.journey) config.journeys = config.journeys.filter((j) => j.name === cli.journey);
  if (config.journeys.length === 0) throw new Error(`No journey named "${cli.journey}" in ${cli.project}/config.yaml`);
  config.timeoutMs ??= 60_000;
  config.baseUrl = config.baseUrl.replace(/\/$/, '');
  return { config, projectDir, branch };
}

async function importDefault<T>(file: string): Promise<T> {
  return ((await import(pathToFileURL(file).href)) as { default: T }).default;
}

function checkPort(url: string, timeoutMs = 3000): Promise<boolean> {
  const { hostname, port, protocol } = new URL(url);
  return new Promise((done) => {
    const socket = connect({ host: hostname, port: Number(port || (protocol === 'https:' ? 443 : 80)), timeout: timeoutMs });
    socket.once('connect', () => (socket.destroy(), done(true)));
    socket.once('timeout', () => (socket.destroy(), done(false)));
    socket.once('error', () => done(false));
  });
}

async function checkServices(config: ProjectConfig): Promise<void> {
  const urls = [config.baseUrl, ...config.services];
  const down = (await Promise.all(urls.map(async (u) => ((await checkPort(u)) ? null : u)))).filter(Boolean);
  if (down.length) throw new Error(`Services not reachable: ${down.join(', ')}. Start them (Release, without debugger) and retry.`);
}

async function newContext(browser: Browser, storageState?: string): Promise<BrowserContext> {
  return browser.newContext({ ignoreHTTPSErrors: true, storageState, viewport: { width: 1600, height: 900 } });
}

// Logs in once and applies session state (e.g. a default tenant) so every measured run starts from the same place.
async function runSetup(browser: Browser, config: ProjectConfig, projectDir: string): Promise<string> {
  const ctx = await newContext(browser);
  const page = await ctx.newPage();
  page.setDefaultTimeout(config.timeoutMs);
  if (config.setup?.login) {
    const login = await importDefault<LoginJourney>(join(projectDir, config.setup.login));
    await login.run(page, config.baseUrl);
  }
  for (const path of config.setup?.afterLogin ?? []) {
    await page.goto(config.baseUrl + path);
  }
  const authDir = join(ROOT, '.auth');
  mkdirSync(authDir, { recursive: true });
  const file = join(authDir, `${config.project}.${config.environment}.json`);
  await ctx.storageState({ path: file });
  await ctx.close();
  return file;
}

async function collectPageTimings(page: Page): Promise<Pick<RunResult, 'navigation' | 'slowestResources'>> {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const navigation = nav
      ? {
          ttfbMs: nav.responseStart - nav.startTime,
          responseEndMs: nav.responseEnd - nav.startTime,
          domContentLoadedMs: nav.domContentLoadedEventEnd - nav.startTime,
          loadMs: nav.loadEventEnd - nav.startTime,
        }
      : undefined;
    const slowestResources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      .sort((a, b) => b.duration - a.duration)
      .slice(0, 10)
      .map((r) => ({ name: r.name, durationMs: Math.round(r.duration), initiatorType: r.initiatorType }));
    return { navigation, slowestResources };
  });
}

// Splits the headline into steps that add up, so a slow run says where the time went.
// Boundaries are forced monotonic because Blazor may open its connection before or after DOM ready.
async function recordSteps(tracer: Tracer, parent: Context, page: Page, usableMs: number, tags: Record<string, string>): Promise<Record<string, number> | undefined> {
  const t = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const negotiate = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).find((r) => r.name.includes('/_blazor/negotiate'));
    return {
      origin: performance.timeOrigin,
      usable: performance.now(),
      ttfb: nav?.responseStart ?? 0,
      dcl: nav?.domContentLoadedEventEnd ?? 0,
      negotiate: negotiate?.responseEnd ?? 0,
    };
  });
  if (!t.ttfb) return undefined;

  const b1 = t.ttfb;
  const b2 = Math.max(b1, t.dcl);
  const b3 = Math.max(b2, t.negotiate);
  const b4 = Math.max(b3, t.usable);
  const unexplained = Math.max(0, usableMs - b4);
  const bounds: [string, number, number][] = [
    ['server', 0, b1],
    ['scripts', b1, b2],
    ['connection', b2, b3],
    ['data', b3, b4],
    ['unexplained', b4, b4 + unexplained],
  ];
  const steps: Record<string, number> = {};
  for (const [name, from, to] of bounds) {
    steps[name] = Math.round(to - from);
    const span = tracer.startSpan(`step: ${name}`, { startTime: t.origin + from, attributes: { ...tags, 'perf.step': name, 'perf.step_ms': steps[name] } }, parent);
    span.end(t.origin + to);
  }
  return steps;
}

interface RunArgs {
  tracer: Tracer;
  config: ProjectConfig;
  journey: Journey;
  page: Page;
  mode: Mode;
  runNumber: number;
  sessionId: string;
  warmup: boolean;
}

async function measureRun({ tracer, config, journey, page, mode, runNumber, sessionId, warmup }: RunArgs): Promise<RunResult> {
  const span = tracer.startSpan(`journey: ${journey.name}`, {
    attributes: {
      'perf.project': config.project,
      'perf.environment': config.environment,
      'perf.label': config.label,
      'perf.commit': config.commit ?? 'unknown',
      'perf.journey': journey.name,
      'perf.session_id': sessionId,
      'perf.run_number': runNumber,
      'perf.mode': mode,
      'perf.warmup': warmup,
    },
  });
  const spanCtx = trace.setSpan(otelContext.active(), span);
  const headers: Record<string, string> = {};
  propagation.inject(spanCtx, headers);

  // Links the initial page request to this run. Only our own origin: a traceparent sent to
  // third parties can break CORS. Routing disables the HTTP cache, so warm runs skip it.
  // The baggage header marks the traffic as a perf run for anything downstream that reads it.
  headers['baggage'] = `perf.session=${sessionId},perf.run=${runNumber},perf.label=${config.label}`;
  if (mode === 'cold') {
    await page.route(
      (url) => url.href.startsWith(config.baseUrl),
      (route) => route.continue({ headers: { ...route.request().headers(), ...headers } }),
    );
  }

  const startedAt = new Date();
  const t0 = performance.now();
  let result: RunResult;
  try {
    await page.goto(config.baseUrl + journey.path, { waitUntil: 'commit' });
    await journey.waitUntilUsable(page);
    const usableMs = Math.round(performance.now() - t0);
    span.setAttribute('perf.usable_ms', usableMs);
    // Step spans carry the run's identity too, so dashboards can select them without walking the tree.
    const steps = await recordSteps(tracer, spanCtx, page, usableMs, {
      'perf.environment': config.environment,
      'perf.label': config.label,
      'perf.journey': journey.name,
      'perf.session_id': sessionId,
    });
    result = { journey: journey.name, mode, runNumber, ok: true, usableMs, startedAt: startedAt.toISOString(), endedAt: new Date().toISOString(), traceId: span.spanContext().traceId, steps };
  } catch (err) {
    const error = err instanceof Error ? err.message.split('\n')[0]! : String(err);
    span.setStatus({ code: SpanStatusCode.ERROR, message: error });
    if (err instanceof Error) span.recordException(err);
    result = { journey: journey.name, mode, runNumber, ok: false, usableMs: null, error, startedAt: startedAt.toISOString(), endedAt: new Date().toISOString(), traceId: span.spanContext().traceId };
    if (err instanceof SetupLostError) {
      span.end();
      throw err;
    }
  }
  span.end();

  try {
    Object.assign(result, await collectPageTimings(page));
  } catch {
    // Timings are debugging extras; a closed or crashed page must not fail the run.
  }
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  return result;
}

function logRun(r: RunResult, warmup: boolean): void {
  const label = warmup ? 'warmup' : `run ${r.runNumber}`;
  console.log(`  ${r.journey} ${r.mode} ${label}: ${r.ok ? `${(r.usableMs! / 1000).toFixed(2)}s` : `FAILED - ${r.error}`}`);
}

async function runJourney(browser: Browser, storageState: string, base: Omit<RunArgs, 'page' | 'runNumber' | 'warmup'>): Promise<RunResult[]> {
  const { config, mode } = base;
  const results: RunResult[] = [];
  let shared: BrowserContext | undefined;

  const total = config.warmupRuns + config.runs;
  for (let i = 0; i < total; i++) {
    const warmup = i < config.warmupRuns;
    const runNumber = warmup ? 0 : i - config.warmupRuns + 1;
    // Cold: fresh context (empty cache, new circuit) per run. Warm: one context reused across runs.
    const ctx = mode === 'cold' ? await newContext(browser, storageState) : (shared ??= await newContext(browser, storageState));
    const page = await ctx.newPage();
    page.setDefaultTimeout(config.timeoutMs);
    try {
      const r = await measureRun({ ...base, page, runNumber, warmup });
      logRun(r, warmup);
      if (!warmup) results.push(r);
    } finally {
      await page.close();
      if (mode === 'cold') await ctx.close();
    }
  }
  await shared?.close();
  return results;
}

// Waits for the app's own traces to be searchable, then records which routes and queries were slow per screen.
// Optional: a failure here only costs the server-side tables for this session.
async function recordServerBreakdown(config: ProjectConfig, sessionId: string, results: RunResult[], metrics: Metrics): Promise<void> {
  const measured = results.filter((r) => r.startedAt && r.endedAt);
  if (measured.length === 0) return;
  console.log('\nCollecting the server-side breakdown (waiting 20 s for traces to land)...');
  await new Promise((done) => setTimeout(done, 20_000));
  try {
    const rows = await serverBreakdown(new TempoClient(config.grafana.url), config.environment, screenWindows(measured), telemetryOf(config));
    metrics.recordServerRows(config, sessionId, rows);
    console.log(`  ${rows.length} route and query rows recorded.`);
  } catch (err) {
    console.warn(`  Skipped: ${err instanceof Error ? err.message : err}`);
  }
}

async function main(): Promise<void> {
  const cli = parseCli(process.argv.slice(2));
  const { config, projectDir, branch } = loadConfig(cli);
  const started = new Date();
  const sessionId = sessionIdFromDate(started);
  const sessionName = sessionDisplayName(started, sessionModule(config, config.journeys.map((j) => j.name)));
  const modes: Mode[] = config.mode === 'both' ? ['cold', 'warm'] : [config.mode];

  console.log(`perf: ${sessionName}  (session ${sessionId})`);
  console.log(`      ${config.environment} (${config.baseUrl}) label ${config.label} code ${[branch, config.commit].filter(Boolean).join(' @ ') || 'unknown'}`);
  console.log(`      ${config.runs} runs x ${config.journeys.length} journeys, mode ${config.mode}${config.note ? `; note: ${config.note}` : ''}`);
  await checkServices(config);
  const networkBefore = await networkCheck(config.baseUrl);
  console.log(`      network: ${networkBefore.url} median ${networkBefore.medianMs ?? '?'} ms over ${networkBefore.samplesMs.length} requests`);

  const tracing = startTracing();
  const metrics = startMetrics();
  const browser = await chromium.launch({ headless: !cli.headed });
  const results: RunResult[] = [];
  try {
    const storageState = await runSetup(browser, config, projectDir);
    for (const ref of config.journeys) {
      const journey = await importDefault<Journey>(join(projectDir, ref.file));
      for (const mode of modes) {
        results.push(...(await runJourney(browser, storageState, { tracer: tracing.tracer, config, journey, mode, sessionId })));
      }
    }
  } catch (err) {
    if (err instanceof SetupLostError) {
      console.error(`\nAborted: ${err.message}\nSession state was lost. Run setup again (just rerun the command).`);
      process.exitCode = 1;
    } else {
      throw err;
    }
  } finally {
    await browser.close();
    await tracing.shutdown();
  }

  if (results.length === 0) {
    await metrics.shutdown();
    return;
  }
  const networkAfter = await networkCheck(config.baseUrl);
  console.log(`
network at the end: median ${networkAfter.medianMs ?? '?'} ms (start ${networkBefore.medianMs ?? '?'} ms)`);
  const summaries = summarize(config, results);
  const info = buildSessionInfo(config, sessionId, sessionName, branch, summaries, results);
  metrics.recordSession(config, sessionId, summaries);
  metrics.recordSessionInfo(info);
  await recordServerBreakdown(config, sessionId, results, metrics);
  await metrics.shutdown();
  printSummary(config, summaries, results);
  const file = writeResults(ROOT, config, info, summaries, results, { start: networkBefore, end: networkAfter });
  console.log(`\nResults: ${file}`);
  if (summaries.some((s) => !s.passed)) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
