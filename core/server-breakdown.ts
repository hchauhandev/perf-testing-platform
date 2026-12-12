// Per screen of a session: which of the app's API routes and database queries were slow, how often they
// were called, and the trace of the slowest call. Server traces carry no session id, so calls are matched
// to the session by time: only calls that started inside a measured run count (warm-ups and the next
// screen's set-up are excluded). Numbers are computed from the raw calls, because TraceQL's own
// percentiles are bucketed to powers of two and can even exceed the true maximum.
import type { Telemetry } from './project.ts';
import { percentile } from './stats.ts';
import type { RunResult } from './types.ts';

export type ServerKind = 'api' | 'query';

export interface ServerRow {
  screen: string;
  kind: ServerKind;
  service: string;
  name: string;
  p95Ms: number;
  maxMs: number;
  callsPerRun: number;
  slowestTrace: string;
}

interface ScreenWindow {
  screen: string;
  runs: { fromMs: number; toMs: number }[];
}

interface Call {
  traceId: string;
  timeMs: number;
  service: string;
  name: string;
  durationMs: number;
}

// The browser closes as soon as the screen is usable; a call already in flight still starts within a second.
const RUN_GRACE_MS = 1_000;
const TOP_ROWS = 10;
// Tempo returns at most this many matching spans per trace (query_frontend.search.max_spans_per_span_set
// in lgtm/tempo-config.yaml); hitting it means a trace was cut short.
const SPANS_PER_TRACE = 2000;

const regexOf = (names: string[]) => names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\\\$&')).join('|');

// Only this project's services count; without a list, everything in the environment except the front end.
function serviceFilter(t: Telemetry, includeFrontend: boolean): string {
  const names = t.services.filter((s) => includeFrontend || s !== t.frontendService);
  if (names.length > 0) return `resource.service.name =~ "${regexOf(names)}"`;
  return includeFrontend || !t.frontendService ? 'true' : `resource.service.name != "${t.frontendService}"`;
}

// Database calls: newer instrumentation sets db.system.name, older libraries set db.system.
const KINDS: Record<ServerKind, { query: (env: string, t: Telemetry) => string; nameField: string }> = {
  api: {
    query: (env, t) =>
      `{ kind = server && resource.deployment.environment = "${env}" && ${serviceFilter(t, false)} && span.http.route != "" } | select(resource.service.name, span.http.route)`,
    nameField: 'http.route',
  },
  query: {
    query: (env, t) => `{ (span.db.system.name != "" || span.db.system != "") && resource.deployment.environment = "${env}" && ${serviceFilter(t, true)} } | select(resource.service.name, name)`,
    nameField: 'name',
  },
};

export function screenWindows(results: RunResult[]): ScreenWindow[] {
  const by = new Map<string, RunResult[]>();
  for (const r of results) by.set(r.journey, [...(by.get(r.journey) ?? []), r]);
  return [...by.entries()].map(([screen, runs]) => ({
    screen,
    runs: runs.map((r) => ({ fromMs: Date.parse(r.startedAt), toMs: Date.parse(r.endedAt) + RUN_GRACE_MS })).filter((w) => Number.isFinite(w.fromMs + w.toMs)),
  }));
}

interface Frame {
  schema: { fields: { name: string }[] };
  data: { values: unknown[][] };
}

export class TempoClient {
  constructor(
    private readonly grafanaUrl: string,
    private readonly auth = 'Basic ' + Buffer.from(`${process.env.GRAFANA_USER || 'admin'}:${process.env.GRAFANA_PASSWORD || 'admin'}`).toString('base64'),
  ) {}

  async calls(fromMs: number, toMs: number, traceql: string, nameField: string): Promise<{ calls: Call[]; truncated: boolean }> {
    const res = await fetch(`${this.grafanaUrl}/api/ds/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: this.auth },
      body: JSON.stringify({
        from: String(Math.floor(fromMs)),
        to: String(Math.ceil(toMs)),
        queries: [{ refId: 'A', datasource: { type: 'tempo', uid: 'tempo' }, queryType: 'traceql', tableType: 'spans', limit: 5000, spss: SPANS_PER_TRACE, query: traceql }],
      }),
    });
    if (!res.ok) throw new Error(`Grafana query failed: ${res.status} ${await res.text()}`);
    const body = (await res.json()) as { results: { A: { frames?: Frame[]; error?: string } } };
    if (body.results.A.error) throw new Error(body.results.A.error);
    const calls: Call[] = [];
    const perTrace = new Map<string, number>();
    for (const f of body.results.A.frames ?? []) {
      const col = (n: string) => f.data.values[f.schema.fields.findIndex((x) => x.name === n)] ?? [];
      const [trace, time, service, name, duration] = [col('traceIdHidden'), col('time'), col('service.name'), col(nameField), col('duration')];
      for (let i = 0; i < trace.length; i++) {
        const traceId = String(trace[i]);
        perTrace.set(traceId, (perTrace.get(traceId) ?? 0) + 1);
        calls.push({ traceId, timeMs: Number(time[i]), service: String(service[i] ?? ''), name: String(name[i] ?? ''), durationMs: Number(duration[i]) / 1e6 });
      }
    }
    return { calls, truncated: [...perTrace.values()].some((n) => n >= SPANS_PER_TRACE) };
  }
}

export async function serverBreakdown(tempo: TempoClient, env: string, windows: ScreenWindow[], telemetry: Telemetry): Promise<ServerRow[]> {
  const rows: ServerRow[] = [];
  for (const w of windows) {
    if (w.runs.length === 0) continue;
    const from = Math.min(...w.runs.map((r) => r.fromMs));
    const to = Math.max(...w.runs.map((r) => r.toMs));
    const inRun = (t: number) => w.runs.some((r) => t >= r.fromMs && t <= r.toMs);
    for (const kind of Object.keys(KINDS) as ServerKind[]) {
      const { calls, truncated } = await tempo.calls(from, to, KINDS[kind].query(env, telemetry), KINDS[kind].nameField);
      if (truncated) console.warn(`  note: some ${w.screen} traces hit ${SPANS_PER_TRACE} ${kind} spans; counts for that screen may be low`);
      const groups = new Map<string, Call[]>();
      for (const c of calls.filter((x) => inRun(x.timeMs) && x.name)) {
        const key = `${c.service}\u0000${c.name}`;
        groups.set(key, [...(groups.get(key) ?? []), c]);
      }
      const screenRows = [...groups.values()].map((g) => {
        const sorted = [...g].sort((a, b) => a.durationMs - b.durationMs);
        const slowest = sorted[sorted.length - 1]!;
        return {
          screen: w.screen,
          kind,
          service: slowest.service,
          name: slowest.name,
          p95Ms: Math.round(percentile(sorted.map((c) => c.durationMs), 95)),
          maxMs: Math.round(slowest.durationMs),
          callsPerRun: Math.round((g.length / w.runs.length) * 10) / 10,
          slowestTrace: slowest.traceId,
        };
      });
      rows.push(...screenRows.sort((a, b) => b.p95Ms - a.p95Ms).slice(0, TOP_ROWS));
    }
  }
  return rows;
}
