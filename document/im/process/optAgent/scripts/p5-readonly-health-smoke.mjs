// Bounded, sequential, authenticated reads. No model calls, business writes or retry dispatch.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";

const root = new URL("../../../../../", import.meta.url);
const origin = process.env.LOCODE_ACCEPTANCE_ORIGIN || "http://localhost:8890";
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
  ["identity", "/apis/locode/sys/auth/currentUser"],
  [
    "work-list",
    "/api/agent/runtime/sessions?" +
      new URLSearchParams({ applicationId, profileId: "default" }),
  ],
];
const report = { startedAt: new Date().toISOString(), rounds, samples: [] };
for (let round = 0; round < rounds; round++) {
  for (const [endpoint, path] of paths) {
    const started = performance.now();
    let status = 0,
      ok = false;
    try {
      const response = await fetch(origin + path, {
        headers: { "x-auth-token": token },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      status = response.status;
      const payload = await response.json();
      ok =
        response.ok &&
        (endpoint === "identity"
          ? payload.code === 0
          : Array.isArray(payload.sessions));
    } catch {
      // Never record credentials, session IDs, identities, messages or raw error bodies.
    }
    report.samples.push({
      round,
      endpoint,
      status,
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
