import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import type { JourneySummary } from './report.ts';
import type { ServerRow } from './server-breakdown.ts';
import { journeyModule } from './project.ts';
import { dateFromSessionId, tookText, type SessionInfo } from './session.ts';
import type { ProjectConfig } from './types.ts';

export interface Metrics {
  recordSession(config: ProjectConfig, sessionId: string, summaries: JourneySummary[]): void;
  recordSessionInfo(info: SessionInfo): void;
  recordServerRows(config: ProjectConfig, sessionId: string, rows: ServerRow[]): void;
  shutdown(): Promise<void>;
}

// The runner computes the session numbers; Grafana only displays them, so dashboard queries stay simple.
export function startMetrics(endpoint = process.env.OTLP_METRICS_ENDPOINT ?? 'http://localhost:4318/v1/metrics'): Metrics {
  const provider = new MeterProvider({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: 'perf-runner' }),
    readers: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter({ url: endpoint }), exportIntervalMillis: 60_000 })],
  });
  const meter = provider.getMeter('perf-runner');
  const usable = meter.createGauge('perf_usable_ms', { description: 'Usable time per screen for one session; stat = p50 | p95 | min | max' });
  const runs = meter.createGauge('perf_runs', { description: 'Runs per screen for one session; result = ok | failed' });
  // Always 1; the labels carry the session's readable name and details for dropdowns and the session card.
  const sessionInfo = meter.createGauge('perf_session_info', { description: 'One series per session: name, label, note, code and coverage' });
  const serverMs = meter.createGauge('perf_server_ms', { description: 'Per screen and session: API route or query time; stat = p95 | max' });
  const serverCalls = meter.createGauge('perf_server_calls_per_run', { description: 'Per screen and session: calls to an API route or query per measured run' });

  return {
    recordSession(config, sessionId, summaries) {
      for (const s of summaries) {
        const base = {
          project: config.project,
          module: journeyModule(config, s.journey),
          environment: config.environment,
          label: config.label,
          commit: config.commit ?? 'unknown',
          session: sessionId,
          // The history chart plots by this, not by when the number reached Prometheus, so republished sessions keep their real date.
          started_ms: String(dateFromSessionId(sessionId).getTime()),
          screen: s.journey,
          mode: s.mode,
        };
        for (const stat of ['p50', 'p95', 'min', 'max'] as const) {
          if (!Number.isNaN(s.stats[stat])) usable.record(s.stats[stat], { ...base, stat });
        }
        runs.record(s.stats.count, { ...base, result: 'ok' });
        runs.record(s.stats.failed, { ...base, result: 'failed' });
      }
    },
    recordSessionInfo(info) {
      const started = new Date(info.startedAt);
      sessionInfo.record(1, {
        project: info.project,
        environment: info.environment,
        session: info.session,
        session_name: info.sessionName,
        module: info.module,
        frontend_service: info.frontendService || 'unknown',
        label: info.label,
        note: info.note || info.label,
        code: [info.branch, info.commit].filter(Boolean).join(' @ ') || 'unknown',
        screens: info.screens.length === 1 ? `${info.screens[0]} only` : `${info.screens.length} screens`,
        runs_per_screen: String(info.runsPerScreen),
        failed_runs: String(info.failedRuns),
        started: Number.isFinite(started.getTime()) ? started.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '',
        took: tookText(info),
      });
    },
    recordServerRows(config, sessionId, rows) {
      for (const r of rows) {
        const labels = {
          project: config.project,
          module: journeyModule(config, r.screen),
          environment: config.environment,
          session: sessionId,
          screen: r.screen,
          kind: r.kind,
          service: r.service,
          name: r.name,
          slowest_trace: r.slowestTrace || 'none',
        };
        serverMs.record(r.p95Ms, { ...labels, stat: 'p95' });
        serverMs.record(r.maxMs, { ...labels, stat: 'max' });
        serverCalls.record(r.callsPerRun, labels);
      }
    },
    async shutdown() {
      await provider.forceFlush();
      await provider.shutdown();
    },
  };
}
