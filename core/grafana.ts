import { telemetryOf } from './project.ts';
import type { ProjectConfig, RunResult } from './types.ts';

function exploreUrl(config: ProjectConfig, query: string, fromMs: number, toMs: number): string {
  const panes = {
    a: {
      datasource: config.grafana.tempoUid,
      queries: [
        {
          refId: 'A',
          datasource: { type: 'tempo', uid: config.grafana.tempoUid },
          queryType: 'traceql',
          query,
          limit: 50,
        },
      ],
      range: { from: String(fromMs), to: String(toMs) },
    },
  };
  return `${config.grafana.url}/explore?schemaVersion=1&orgId=1&panes=${encodeURIComponent(JSON.stringify(panes))}`;
}

// Server-side Blazor work runs in the SignalR circuit, outside the browser's trace,
// so it is found by time window: runs are sequential and single-user.
export function serverTracesLink(config: ProjectConfig, run: RunResult): string {
  const from = Date.parse(run.startedAt) - 1000;
  const to = Date.parse(run.endedAt) + 1000;
  return exploreUrl(config, `{ resource.service.name = "${telemetryOf(config).frontendService}" }`, from, to);
}

export function journeyTraceLink(config: ProjectConfig, run: RunResult): string {
  const from = Date.parse(run.startedAt) - 60_000;
  const to = Date.parse(run.endedAt) + 60_000;
  return exploreUrl(config, run.traceId, from, to);
}
