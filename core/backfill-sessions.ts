// Republishes everything the dashboards read for sessions already run: summary numbers (with project and
// module), the session record (readable name, label, code, coverage) and the per-screen server breakdown.
// Works for every project under projects/. Safe to run more than once.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProjectConfig, loadSecrets, projectExists } from './config.ts';
import { startMetrics } from './metrics.ts';
import { sessionModule, telemetryOf } from './project.ts';
import type { JourneySummary } from './report.ts';
import { screenWindows, serverBreakdown, TempoClient } from './server-breakdown.ts';
import { dateFromSessionId, gitBranch, sessionDisplayName, type SessionInfo } from './session.ts';
import type { ProjectConfig, RunResult } from './types.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

interface ResultsFile {
  sessionId: string;
  sessionName?: string;
  module?: string;
  project: string;
  environment?: string;
  label?: string;
  note?: string;
  branch?: string;
  commit?: string | null;
  config: ProjectConfig;
  summaries: JourneySummary[];
  runs: RunResult[];
}

async function main(): Promise<void> {
  loadSecrets();
  const dir = join(ROOT, 'results');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  const metrics = startMetrics();
  const tempos = new Map<string, TempoClient>();
  let published = 0;
  let serverRows = 0;

  for (const f of files) {
    const r = JSON.parse(readFileSync(join(dir, f), 'utf8')) as ResultsFile;
    // Sessions from before environments existed never sent summary metrics, so a record would point at nothing.
    if (!r.environment || !r.label) continue;
    if (!projectExists(r.project)) {
      console.log(`  skipped ${f}: no projects/${r.project}/config.yaml`);
      continue;
    }
    const cfg = loadProjectConfig(r.project);
    // The project's current config (modules, services) with the session's own environment, label and code.
    const config: ProjectConfig = { ...cfg, environment: r.environment, label: r.label, commit: r.commit ?? null, note: r.note ?? '' };
    const screens = [...new Set(r.summaries.map((s) => s.journey))].sort();
    const module = sessionModule(config, screens);
    const starts = r.runs.map((x) => Date.parse(x.startedAt)).filter(Number.isFinite);
    const ends = r.runs.map((x) => Date.parse(x.endedAt)).filter(Number.isFinite);
    const info: SessionInfo = {
      project: r.project,
      environment: r.environment,
      session: r.sessionId,
      sessionName: r.sessionName ?? sessionDisplayName(dateFromSessionId(r.sessionId), module),
      module,
      frontendService: telemetryOf(config).frontendService,
      label: r.label,
      note: r.note ?? '',
      branch: r.branch ?? gitBranch(r.config?.appRepoPath ?? cfg.appRepoPath, r.commit ?? ''),
      commit: r.commit ?? '',
      screens,
      runsPerScreen: Math.max(0, ...r.summaries.map((s) => s.stats.count + s.stats.failed)),
      failedRuns: r.summaries.reduce((n, s) => n + s.stats.failed, 0),
      startedAt: starts.length ? new Date(Math.min(...starts)).toISOString() : '',
      endedAt: ends.length ? new Date(Math.max(...ends)).toISOString() : '',
    };
    metrics.recordSession(config, r.sessionId, r.summaries);
    metrics.recordSessionInfo(info);
    published++;

    let serverNote = '';
    // Smoke sessions are never shown on the dashboards, so their server breakdown is not worth the queries.
    if (r.label !== 'smoke') {
      const url = cfg.grafana.url;
      const tempo = tempos.get(url) ?? new TempoClient(url);
      tempos.set(url, tempo);
      try {
        const rows = await serverBreakdown(tempo, r.environment, screenWindows(r.runs.filter((x) => x.startedAt && x.endedAt)), telemetryOf(config));
        metrics.recordServerRows(config, r.sessionId, rows);
        serverRows += rows.length;
        serverNote = `${rows.length} server rows`;
      } catch (err) {
        serverNote = `server rows skipped: ${err instanceof Error ? err.message : err}`;
      }
    }
    console.log(`  ${r.project.padEnd(10)} ${info.sessionName.padEnd(36)} ${info.label.padEnd(18)} ${serverNote}`);
  }

  await metrics.shutdown();
  console.log(`\nPublished ${published} sessions and ${serverRows} server rows.`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
