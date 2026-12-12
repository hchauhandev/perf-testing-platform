import { trace, type Tracer } from '@opentelemetry/api';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

export interface Tracing {
  tracer: Tracer;
  shutdown: () => Promise<void>;
}

export function startTracing(endpoint = process.env.OTLP_ENDPOINT ?? 'http://localhost:4318/v1/traces'): Tracing {
  const provider = new NodeTracerProvider({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: 'perf-runner' }),
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: endpoint }))],
  });
  provider.register();

  return {
    tracer: trace.getTracer('perf-runner'),
    // Batched spans are lost if the process exits without this.
    shutdown: () => provider.shutdown(),
  };
}
