import { execFileSync } from 'node:child_process';
import { sessionModule, telemetryOf } from './project.ts';
import type { JourneySummary } from './report.ts';
import type { ProjectConfig, RunResult } from './types.ts';

// Everything a reader needs to know which session a number came from; published once per session.
export interface SessionInfo {
  project: string;
  environment: string;
  session: string;
  sessionName: string;
  module: string;
  frontendService: string;
  label: string;
  note: string;
  branch: string;
  commit: string;
  screens: string[];
  runsPerScreen: number;
  failedRuns: number;
  startedAt: string;
  endedAt: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

// Local date and time first, so names read naturally and sort newest first.
export function sessionDisplayName(startedAt: Date, module: string): string {
  const d = startedAt;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())} · ${module}`;
}

export function sessionIdFromDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

export function dateFromSessionId(id: string): Date {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(id);
  if (!m) throw new Error(`Not a session id: ${id}`);
  return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!));
}

// The perf copy is a detached worktree, so fall back to the nearest local branch that contains the commit.
export function gitBranch(repoPath?: string, rev = 'HEAD'): string {
  if (!repoPath || !rev) return '';
  const git = (...args: string[]) => {
    try {
      return execFileSync('git', ['-C', repoPath, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      return '';
    }
  };
  const pointing = git('branch', '--points-at', rev, '--format=%(refname:short)')
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('('));
  if (pointing[0]) return pointing[0];
  const near = git('name-rev', '--name-only', '--refs=refs/heads/*', rev);
  return near && near !== 'undefined' ? near.replace(/[~^].*$/, '') : '';
}

export function buildSessionInfo(
  config: ProjectConfig,
  session: string,
  sessionName: string,
  branch: string,
  summaries: JourneySummary[],
  results: RunResult[],
): SessionInfo {
  const starts = results.map((r) => Date.parse(r.startedAt)).filter(Number.isFinite);
  const ends = results.map((r) => Date.parse(r.endedAt)).filter(Number.isFinite);
  return {
    project: config.project,
    environment: config.environment,
    session,
    sessionName,
    module: sessionModule(config, summaries.map((s) => s.journey)),
    frontendService: telemetryOf(config).frontendService,
    label: config.label,
    note: config.note ?? '',
    branch,
    commit: config.commit ?? '',
    screens: [...new Set(summaries.map((s) => s.journey))].sort(),
    runsPerScreen: Math.max(0, ...summaries.map((s) => s.stats.count + s.stats.failed)),
    failedRuns: summaries.reduce((n, s) => n + s.stats.failed, 0),
    startedAt: starts.length ? new Date(Math.min(...starts)).toISOString() : '',
    endedAt: ends.length ? new Date(Math.max(...ends)).toISOString() : '',
  };
}

export function tookText(info: SessionInfo): string {
  const ms = Date.parse(info.endedAt) - Date.parse(info.startedAt);
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const min = Math.round(ms / 60_000);
  return min < 1 ? 'under a minute' : `${min} min`;
}
