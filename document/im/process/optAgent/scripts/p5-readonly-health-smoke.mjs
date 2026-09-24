// Bounded, sequential, authenticated reads. No model calls, business writes or retry dispatch.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";

const root = new URL("../../../../../", import.meta.url);
const origin = process.env.LOCODE_ACCEPTANCE_ORIGIN || "http://localhost:8890";
// Optional direct Java origin. Its context path may differ from the frontend proxy.
const backendOrigin = process.env.LOCODE_ACCEPTANCE_BACKEND_ORIGIN;
const applicationId = process.env.LOCODE_ACCEPTANCE_APPLICATION;
const authFile = process.env.LOCODE_ACCEPTANCE_AUTH_FILE;
assert.ok(
  applicationId && authFile,
  "Set LOCODE_ACCEPTANCE_APPLICATION and LOCODE_ACCEPTANCE_AUTH_FILE.",
);
const { token } = JSON.parse(await readFile(authFile, "utf8"));
assert.ok(
  typeof token === "string" && token.length > 0,
  "Missing login token.",
);
const rounds = Number(process.env.LOCODE_ACCEPTANCE_ROUNDS || 20);
assert.ok(
  Number.isInteger(rounds) && rounds >= 1 && rounds <= 60,
  "Use 1–60 rounds.",
);
const paths = [
  ["identity", origin + "/apis/locode/sys/auth/currentUser", "identity"],
  [
    "work-list",
    origin +
      "/api/agent/runtime/sessions?" +
      new URLSearchParams({ applicationId, profileId: "default" }),
    "sessions",
  ],
];
if (backendOrigin)
  paths.unshift([
    "identity-direct",
    backendOrigin.replace(/\/+$/, "") + "/apis/sys/auth/currentUser",
    "identity",
  ]);
const report = {
  startedAt: new Date().toISOString(),
  rounds,
  directBackend: !!backendOrigin,
  samples: [],
};
for (let round = 0; round < rounds; round++) {
  for (const [endpoint, url, kind] of paths) {
    const at = new Date().toISOString();
    const started = performance.now();
    let status = 0,
      ok = false,
      outcome = "network-error",
      code;
    try {
      const response = await fetch(url, {
        headers: { "x-auth-token": token },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      status = response.status;
      const payload = await response.json();
      if (typeof payload.code === "number") code = payload.code;
      ok =
        response.ok &&
        (kind === "identity"
          ? payload.code === 0
          : Array.isArray(payload.sessions));
      outcome = ok ? "ok" : response.ok ? "protocol-error" : "http-error";
    } catch (error) {
      outcome =
        error?.name === "TimeoutError"
          ? "timeout"
          : status
            ? "invalid-response"
            : "network-error";
      // Never record credentials, session IDs, identities, messages or raw error bodies.
    }
    report.samples.push({
      round,
      at,
      endpoint,
      status,
      ...(code === undefined ? {} : { code }),
      outcome,
      ok,
      ms: Math.round(performance.now() - started),
    });
  }
  if (round + 1 < rounds) await setTimeout(1500);
}
report.finishedAt = new Date().toISOString();
report.summary = Object.fromEntries(
  paths.map(([endpoint]) => {
    const samples = report.samples.filter((item) => item.endpoint === endpoint);
    const durations = samples.map((item) => item.ms).sort((a, b) => a - b);
    return [
      endpoint,
      {
        count: samples.length,
        failures: samples.filter((item) => !item.ok).length,
        maxMs: durations.at(-1),
        p95Ms: durations[Math.ceil(durations.length * 0.95) - 1],
      },
    ];
  }),
);
report.limitation =
  "A short low-rate sample is not a capacity test and cannot close an intermittent Redis/JDBC incident.";
await writeFile(
  new URL("locode-platform-core/target/p5-readonly-health.json", root),
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report.summary));
if (report.samples.some((item) => !item.ok)) process.exitCode = 1;
