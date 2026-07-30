import { resolvePort } from './preview-web-port-utils.mjs';

export const DEFAULT_APPLICATIONS_PORT = 8890;

const APPLICATIONS_RUNTIME_MARKER = '<title>Locode Applications Runtime</title>';
const APPLICATIONS_RUNTIME_PATH = '/applications/';
const APPLICATIONS_RUNTIME_PROBE_HOSTS = ['127.0.0.1', '[::1]'];
const DEFAULT_APPLICATIONS_RUNTIME_PROBE_TIMEOUT_MS = 1_000;

export function resolveApplicationsPort(env = process.env) {
  return resolvePort(
    env.APPLICATIONS_PORT ?? env.VITE_APPLICATIONS_PORT,
    DEFAULT_APPLICATIONS_PORT,
  );
}

export async function isApplicationsRuntime(
  port,
  {
    fetchImpl = globalThis.fetch,
    hosts = APPLICATIONS_RUNTIME_PROBE_HOSTS,
    timeoutMs = DEFAULT_APPLICATIONS_RUNTIME_PROBE_TIMEOUT_MS,
  } = {},
) {
  let foundRuntime = false;

  for (const host of hosts) {
    try {
      const response = await fetchImpl(`http://${host}:${port}${APPLICATIONS_RUNTIME_PATH}`, {
        headers: { accept: 'text/html' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        return false;
      }
      const html = await response.text();
      if (!html.includes(APPLICATIONS_RUNTIME_MARKER)) {
        return false;
      }
      foundRuntime = true;
    } catch {
      // The runtime may only be listening on one loopback address.
    }
  }

  return foundRuntime;
}
