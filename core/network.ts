import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

export interface NetworkCheck {
  url: string;
  samplesMs: number[];
  medianMs: number | null;
}

// Times a small static file on fresh connections. Similar numbers on two nights mean the network was comparable,
// so a before/after difference comes from the app, not the connection.
export async function networkCheck(baseUrl: string, path = '/favicon.ico', samples = 5): Promise<NetworkCheck> {
  const url = baseUrl + path;
  const samplesMs: number[] = [];
  for (let i = 0; i < samples; i++) {
    const ms = await timeGet(url).catch(() => null);
    if (ms !== null) samplesMs.push(Math.round(ms));
  }
  const sorted = [...samplesMs].sort((a, b) => a - b);
  return { url, samplesMs, medianMs: sorted[Math.floor((sorted.length - 1) / 2)] ?? null };
}

function timeGet(url: string): Promise<number> {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const onResponse = (res: import('node:http').IncomingMessage) => {
      res.resume();
      res.on('end', () => ((res.statusCode ?? 500) < 400 ? resolve(performance.now() - start) : reject(new Error(`HTTP ${res.statusCode}`))));
    };
    // The local perf copy uses a self-signed certificate; this request only measures timing.
    const req =
      target.protocol === 'https:'
        ? httpsRequest(target, { agent: false, rejectUnauthorized: false, timeout: 10_000 }, onResponse)
        : httpRequest(target, { agent: false, timeout: 10_000 }, onResponse);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}
