import type { ProjectConfig } from './types.ts';

// A journey's module comes from its own entry, then the project's, then the project name.
export function journeyModule(config: ProjectConfig, journey: string): string {
  return config.journeys.find((j) => j.name === journey)?.module ?? config.module ?? config.project;
}

// A session that ran journeys from several modules is named after all of them, e.g. "Claims + Billing".
export function sessionModule(config: ProjectConfig, journeys: string[]): string {
  return [...new Set(journeys.map((j) => journeyModule(config, j)))].sort().join(' + ');
}

export interface Telemetry {
  // The service the browser talks to; its outgoing calls are the "repeated calls" check.
  frontendService: string;
  // Every service of this project, as reported in OpenTelemetry's service.name; empty = no filter.
  services: string[];
}

export function telemetryOf(config: ProjectConfig): Telemetry {
  return {
    frontendService: config.telemetry?.frontendService ?? '',
    services: config.telemetry?.services ?? [],
  };
}
