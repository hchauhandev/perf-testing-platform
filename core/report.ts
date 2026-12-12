import { execFileSync } from 'node:child_process';
import type { NetworkCheck } from './network.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { journeyTraceLink, serverTracesLink } from './grafana.ts';
import type { SessionInfo } from './session.ts';
import { computeStats, type Stats } from './stats.ts';
import type { Mode, ProjectConfig, RunResult } from './types.ts';

const MIN_RUNS_FOR_P95 = 20;

export interface JourneySummary {
  journey: string;
  mode: Mode;
  stats: Stats;
  targetP95Ms: number;
  passed: boolean;
}

export function summarize(config: ProjectConfig, results: RunResult[]): JourneySummary[] {
  const groups = new Map<string, RunResult[]>();
  for (const r of results) {
    const key = `${r.journey}|${r.mode}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].map((runs) => {
    const ok = runs.filter((r) => r.ok).map((r) => r.usableMs!);
    const stats = computeStats(ok, runs.length - ok.length);
    const target = config.targets.usable_p95_ms;
    return {
      journey: runs[0]!.journey,
      mode: runs[0]!.mode,
      stats,
      targetP95Ms: target,
      passed: stats.failed === 0 && stats.p95 <= target,
    };
  });
}

const fmt = (ms: number) => (Number.isNaN(ms) ? '-' : `${(ms / 1000).toFixed(2)}s`);

export function printSummary(config: ProjectConfig, summaries: JourneySummary[], results: RunResult[]): void {
  console.log('\n' + ['journey', 'mode', 'runs', 'fail', 'min', 'p50', 'p90', 'p95', 'max', 'target', 'result'].join('\t'));
  for (const s of summaries) {
    const { stats } = s;
    console.log(
      [s.journey, s.mode, stats.count, stats.failed, fmt(stats.min), fmt(stats.p50), fmt(stats.p90), fmt(stats.p95), fmt(stats.max), fmt(s.targetP95Ms), s.passed ? 'PASS' : 'FAIL'].join('\t'),
    );
    if (stats.count < MIN_RUNS_FOR_P95) {
      console.log(`  warning: only ${stats.count} successful runs; p95 is not reliable below ${MIN_RUNS_FOR_P95}.`);
    }
  }

  for (const s of summaries) {
    const runs = results.filter((r) => r.ok && r.journey === s.journey && r.mode === s.mode);
    const slowest = runs.sort((a, b) => b.usableMs! - a.usableMs!)[0];
    if (!slowest) continue;
    console.log(`\nSlowest ${s.journey} (${s.mode}) run #${slowest.runNumber}: ${fmt(slowest.usableMs!)}  ${slowest.startedAt} -> ${slowest.endedAt}`);
    console.log(`  server traces: ${serverTracesLink(config, slowest)}`);
    console.log(`  journey trace: ${journeyTraceLink(config, slowest)}`);
  }
}

export function gitCommit(repoPath?: string): string | null {
  if (!repoPath) return null;
  try {
    return execFileSync('git', ['-C', repoPath, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

export function writeResults(
  rootDir: string,
  config: ProjectConfig,
  info: SessionInfo,
  summaries: JourneySummary[],
  results: RunResult[],
  network?: { start: NetworkCheck; end: NetworkCheck },
): string {
  const dir = join(rootDir, 'results');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${config.project}-${info.session}.json`);
  const payload = {
    sessionId: info.session,
    sessionName: info.sessionName,
    module: info.module,
    project: config.project,
    environment: config.environment,
    label: config.label,
    note: info.note,
    branch: info.branch,
    commit: config.commit,
    startedAt: info.startedAt,
    endedAt: info.endedAt,
    machine: hostname(),
    network,
    config,
    summaries,
    runs: results,
  };
  writeFileSync(file, JSON.stringify(payload, null, 2));
  return file;
}
