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

// Only an already-running dev server can be compared here. A new runtime may
// still be starting alongside Vite, and older runtimes do not expose metadata.
export async function assertApplicationsRuntimeTarget(origin, expectedTarget, fetchImpl = fetch) {
  let metadata;
  try {
    const response = await fetchImpl(new URL('/__locode_runtime', origin), {
      signal: AbortSignal.timeout(1000),
    });
    if (!response.ok) return;
    metadata = await response.json();
  } catch {
    return;
  }
  if (typeof metadata?.target !== 'string') return;
  const normalize = (value) => value.replace(/\/+$/, '');
  if (normalize(metadata.target) !== normalize(expectedTarget)) {
    throw new Error(
      `Applications runtime ${origin} uses ${metadata.target}, but the editor uses ${expectedTarget}. ` +
        'Stop the old applications dev server and restart pnpm preview:web with the same -t target.',
    );
  }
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
