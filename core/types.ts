import type { Page } from 'playwright';

export type Mode = 'cold' | 'warm';

export interface JourneyRef {
  name: string;
  type: 'browser';
  file: string;
  // Overrides the project's module for this journey, e.g. "Billing" next to "Claims".
  module?: string;
}

export interface EnvironmentTarget {
  baseUrl: string;
  services: string[];
  // Deployed code (a hosted environment): its version comes from --commit and --branch, not the local checkout.
  remote?: boolean;
}

export interface GrafanaSettings {
  url: string;
  tempoUid: string;
}

export interface ProjectConfig {
  project: string;
  // Shown in session names, e.g. "Claims"; defaults to the project name.
  module?: string;
  // Free text describing what changed in this session, from --note.
  note?: string;
  defaultEnvironment: string;
  environments: Record<string, EnvironmentTarget>;
  // Resolved from the chosen environment at load time.
  environment: string;
  // Names the session for before/after comparisons, e.g. "baseline"; default "current".
  label: string;
  commit: string | null;
  baseUrl: string;
  runs: number;
  warmupRuns: number;
  mode: Mode | 'both';
  timeoutMs: number;
  setup?: {
    login?: string;
    afterLogin?: string[];
  };
  services: string[];
  targets: { usable_p95_ms: number };
  // From platform.yaml, shared by every project; never set in a project's config.yaml.
  grafana: GrafanaSettings;
  // The OpenTelemetry service names of this project's apps; keeps other projects' calls out of its numbers.
  telemetry?: { frontendService: string; services: string[] };
  appRepoPath?: string;
  journeys: JourneyRef[];
}

export interface Journey {
  name: string;
  path: string;
  // The exact moment a person can work on the screen. Never 'networkidle' or page 'load'.
  waitUntilUsable(page: Page): Promise<void>;
}

export interface LoginJourney {
  run(page: Page, baseUrl: string): Promise<void>;
}

// Thrown by a journey when the session state is gone (e.g. a lost login); aborts the whole session.
export class SetupLostError extends Error {
  override name = 'SetupLostError';
}

export interface ResourceTiming {
  name: string;
  durationMs: number;
  initiatorType: string;
}

export interface RunResult {
  journey: string;
  mode: Mode;
  runNumber: number;
  ok: boolean;
  usableMs: number | null;
  error?: string;
  startedAt: string;
  endedAt: string;
  traceId: string;
  // server, scripts, connection, data, unexplained; they add up to usableMs.
  steps?: Record<string, number>;
  navigation?: Record<string, number>;
  slowestResources?: ResourceTiming[];
}
