import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnvFiles } from 'dotenv';
import { parse } from 'yaml';
import type { GrafanaSettings, ProjectConfig } from './types.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLATFORM_FILE = join(ROOT, 'platform.yaml');

const projectFile = (project: string) => join(ROOT, 'projects', project, 'config.yaml');

export function projectExists(project: string): boolean {
  return existsSync(projectFile(project));
}

function loadPlatformSettings(): { grafana: GrafanaSettings } {
  const platform = parse(readFileSync(PLATFORM_FILE, 'utf8')) as { grafana?: Partial<GrafanaSettings> } | null;
  const grafana = platform?.grafana;
  if (!grafana?.url || !grafana.tempoUid) throw new Error('platform.yaml needs grafana.url and grafana.tempoUid');
  return { grafana: { url: grafana.url, tempoUid: grafana.tempoUid } };
}

// Secrets never live in git. Precedence: variables already set (e.g. by a CI job) win, then the project's file
// for this environment, then the project's own file, then the platform's .env (platform-wide secrets only).
export function loadSecrets(project?: string, environment?: string): void {
  const files = [
    ...(project && environment ? [join(ROOT, 'projects', project, `.env.${environment}`)] : []),
    ...(project ? [join(ROOT, 'projects', project, '.env')] : []),
    join(ROOT, '.env'),
  ].filter((file) => existsSync(file));
  if (files.length > 0) loadEnvFiles({ path: files, quiet: true });
}

// A project's config.yaml plus the settings every project shares from platform.yaml.
export function loadProjectConfig(project: string): ProjectConfig {
  const config = parse(readFileSync(projectFile(project), 'utf8')) as Omit<ProjectConfig, 'grafana'> & { grafana?: unknown };
  // One address for every project: a copy in a project file could silently point somewhere else.
  if (config.grafana !== undefined) {
    throw new Error(`projects/${project}/config.yaml has a grafana block; remove it, the address now lives in platform.yaml`);
  }
  return { ...config, ...loadPlatformSettings() };
}
