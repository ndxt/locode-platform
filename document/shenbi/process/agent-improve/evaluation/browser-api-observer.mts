import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";

const workspaceRequire = createRequire(
  new URL("../../../../../locode-www/package.json", import.meta.url),
);
const { chromium } = workspaceRequire("@playwright/test");

// This observer never enters the Node VM/eval/Function with generated source.
// It is a separate browser observation, not a Java/Gateway runtime acceptance gate.
export const OBSERVER_CSP =
  "default-src 'none'; connect-src 'none'; worker-src blob:; script-src blob:; base-uri 'none'; form-action 'none';";
const MAX_INPUT_BYTES = 64 * 1024;
const MAX_SOURCE_BYTES = 128 * 1024;
const MAX_OUTPUT_BYTES = 64 * 1024;

function copyPlainInput(value: unknown, depth = 0, state = { count: 0 }): any {
  if (depth > 20 || ++state.count > 5000) {
    throw new Error("Observer input nesting/member limit exceeded.");
  }
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "object" || value === null) {
    throw new Error("Observer input must contain only plain JSON values.");
  }
  const array = Array.isArray(value);
  const prototype = Object.getPrototypeOf(value);
  if (!array && prototype !== Object.prototype && prototype !== null) {
    throw new Error("Observer input must contain only plain JSON objects.");
  }
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const result: any = array ? [] : Object.create(null);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (array && key === "length") continue;
    const descriptor = descriptors[key as keyof typeof descriptors];
    if (
      typeof key !== "string" ||
      !descriptor.enumerable ||
      !("value" in descriptor)
    ) {
      throw new Error(
        "Observer input symbols, hidden fields and accessors are unsupported.",
      );
    }
    if (array && !/^(0|[1-9][0-9]*)$/.test(key)) {
      throw new Error(
        "Observer input arrays must have only indexed JSON values.",
      );
    }
    Object.defineProperty(result, key, {
      enumerable: true,
      configurable: true,
      writable: true,
      value: copyPlainInput(descriptor.value, depth + 1, state),
    });
  }
  if (array && result.length !== value.length) {
    throw new Error("Observer sparse arrays are unsupported.");
  }
  return result;
}

// All callable objects supplied to generated code are defined inside the worker.
// A private MessagePort carries bootstrap results; arbitrary worker postMessage is ignored.
const WORKER_BOOTSTRAP = `
(() => {
  const importSource = self.importScripts.bind(self);
  const stringify = JSON.stringify.bind(JSON);
  const parse = JSON.parse.bind(JSON);
  const encoder = new TextEncoder();
  const utf8Encode = encoder.encode.bind(encoder);
  const define = Object.defineProperty;
  const makeBlob = Blob;
  const createURL = URL.createObjectURL.bind(URL);
  const revokeURL = URL.revokeObjectURL.bind(URL);
  const runOnce = async (event) => {
    self.removeEventListener('message', runOnce);
    const port = event.ports[0];
    const send = port.postMessage.bind(port);
    const input = event.data;
    function wrap(value) {
      if (value === null || typeof value !== 'object') return value;
      if (Array.isArray(value)) {
        const result = value.map(wrap);
        define(result, 'get', { value: (index) => result[index] });
        define(result, 'size', { value: () => result.length });
        return result;
      }
      const result = Object.create(null);
      for (const key of Object.keys(value)) result[key] = wrap(value[key]);
      if (!Object.prototype.hasOwnProperty.call(result, 'get')) {
        define(result, 'get', { value: (key) => result[key] });
      }
      return result;
    }
    const body = wrap(input.body);
    const bizModel = Object.freeze({
      getDataSet(name) {
        if (name === '__request_body') return body;
        if (name === '__request_params') return wrap({});
        return null;
      }
    });
    let sourceURL;
    try {
      sourceURL = createURL(new makeBlob([input.source], { type: 'text/javascript' }));
      importSource(sourceURL);
      revokeURL(sourceURL);
      sourceURL = undefined;
      if (typeof self.runOpt !== 'function') {
        send({ status: 'unsupported', reason: 'No global runOpt(bizModel) function.' });
        return;
      }
      const value = await self.runOpt(bizModel);
      const encoded = stringify({ value: value === undefined ? null : value });
      if (utf8Encode(encoded).byteLength > ${MAX_OUTPUT_BYTES}) {
        send({ status: 'unsupported', reason: 'Observer output limit exceeded.' });
        return;
      }
      send({ status: 'returned', ...parse(encoded) });
    } catch (error) {
      const name = typeof error?.name === 'string' ? error.name.slice(0, 100) : 'Error';
      const message = typeof error?.message === 'string' ? error.message.slice(0, 2000) : 'Unclassified worker error';
      // Error text is an observation, never proof of an intentional business rejection.
      send({ status: 'threw', error: { name, message } });
    } finally {
      if (sourceURL) revokeURL(sourceURL);
    }
  };
  self.addEventListener('message', runOnce);
})();
`;

export type BrowserScriptObservation = {
  status: "returned" | "threw" | "unsupported" | "timed_out";
  value?: unknown;
  error?: { name: string; message: string };
  reason?: string;
  environment: "Chromium DedicatedWorker; Java interoperability unavailable";
  nativeRuntimeVerified: false;
  elapsedMs: number;
  executionDeadlineMs: number;
  blockedRequests: string[];
  observedRequests: string[];
  blockedWebSockets: string[];
  browserProcessExited: boolean;
  contextClosed: boolean;
  credentialStateEmpty: boolean;
  pageOrigin: string;
  workerCount: number;
  browserVersion: string;
};

export async function observeBrowserScript(
  source: string,
  body: unknown,
  options: { deadlineMs?: number } = {},
): Promise<BrowserScriptObservation> {
  if (
    typeof source !== "string" ||
    Buffer.byteLength(source) > MAX_SOURCE_BYTES
  ) {
    throw new Error("Observer source must be a string within 128 KiB.");
  }
  // No caller function/accessor is invoked while preparing worker input. Callers must supply
  // parsed JSON/plain data, not Proxy objects (JavaScript cannot detect all proxies reliably).
  const encodedBody = JSON.stringify(copyPlainInput(body));
  if (
    encodedBody === undefined ||
    Buffer.byteLength(encodedBody) > MAX_INPUT_BYTES
  ) {
    throw new Error("Observer input must be JSON within 64 KiB.");
  }
  const deadlineMs = options.deadlineMs ?? 1000;
  if (!Number.isInteger(deadlineMs) || deadlineMs < 50 || deadlineMs > 5000) {
    throw new Error("Observer deadline must be an integer from 50 to 5000 ms.");
  }
  const server = await chromium.launchServer({
    headless: true,
    timeout: 15_000,
  });
  const process = server.process();
  let context: any;
  let contextClosed = false;
  let credentialStateEmpty = false;
  let pageOrigin = "unavailable";
  let workerCount = 0;
  let browserVersion = "unavailable";
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const blockedRequests: string[] = [];
  const observedRequests: string[] = [];
  const blockedWebSockets: string[] = [];
  let outcome: any;
  let started = performance.now();
  try {
    const browser = await chromium.connect(server.wsEndpoint(), {
      timeout: 5000,
    });
    browserVersion = browser.version();
    context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      serviceWorkers: "block",
      acceptDownloads: false,
      permissions: [],
    });
    context.on("close", () => {
      contextClosed = true;
    });
    context.on("request", (request: any) =>
      observedRequests.push(request.url()),
    );
    await context.route("**/*", async (route: any) => {
      blockedRequests.push(route.request().url());
      await route.abort("blockedbyclient");
    });
    await context.routeWebSocket("**/*", (socket: any) => {
      blockedWebSockets.push(socket.url());
      socket.close({ code: 1008, reason: "Observer networking disabled" });
    });
    const page = await context.newPage();
    page.on("worker", () => {
      workerCount += 1;
    });
    await page.setContent(
      `<meta http-equiv="Content-Security-Policy" content="${OBSERVER_CSP}"><title>Isolated local observer</title>`,
    );
    pageOrigin = await page.evaluate(() => location.origin);
    const storage = await context.storageState();
    credentialStateEmpty =
      storage.cookies.length === 0 && storage.origins.length === 0;
    started = performance.now();
    const observed = page.evaluate(
      ({ bootstrap, source, body }: any) =>
        new Promise((resolve) => {
          const blobURL = URL.createObjectURL(
            new Blob([bootstrap], { type: "text/javascript" }),
          );
          const worker = new Worker(blobURL);
          URL.revokeObjectURL(blobURL);
          const channel = new MessageChannel();
          // Only trusted page/bootstrap code has these endpoints. No Node binding is exposed.
          (globalThis as any).__observerTerminate = () => {
            worker.terminate();
            channel.port1.close();
          };
          channel.port1.onmessage = (event) => {
            worker.terminate();
            channel.port1.close();
            resolve(event.data);
          };
          worker.onerror = (event) => {
            worker.terminate();
            channel.port1.close();
            resolve({
              status: "threw",
              error: { name: "WorkerError", message: event.message },
            });
          };
          worker.postMessage({ source, body }, [channel.port2]);
        }),
      { bootstrap: WORKER_BOOTSTRAP, source, body: JSON.parse(encodedBody) },
    );
    // Handle the evaluate rejection when close/kill cancels a timed-out run.
    observed.catch(() => {});
    outcome = await Promise.race([
      observed,
      new Promise((resolve) => {
        deadline = setTimeout(
          () => resolve({ status: "timed_out" }),
          deadlineMs,
        );
      }),
    ]);
    if (outcome.status === "timed_out") {
      // The trusted page can terminate a busy worker; closing/killing also removes descendants.
      void page
        .evaluate(() => (globalThis as any).__observerTerminate?.())
        .catch(() => {});
    }
  } finally {
    if (deadline) clearTimeout(deadline);
    if (context) {
      await Promise.race([
        context.close().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 500)),
      ]);
    }
    // Force terminate our own isolated browser process even if a worker made protocol teardown busy.
    await server.kill();
  }
  return {
    ...outcome,
    environment: "Chromium DedicatedWorker; Java interoperability unavailable",
    nativeRuntimeVerified: false,
    elapsedMs: Math.round(performance.now() - started),
    executionDeadlineMs: deadlineMs,
    blockedRequests,
    observedRequests,
    blockedWebSockets,
    browserProcessExited:
      process.exitCode !== null || process.signalCode !== null,
    contextClosed,
    credentialStateEmpty,
    pageOrigin,
    workerCount,
    browserVersion,
  };
}
