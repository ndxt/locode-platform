import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { verify } from "./verify.mjs";

// Explicit metadata trace only. Never read sibling detail logs or store model/provider payloads.
const [tracePath, candidatePath, outputPath, inputCommit] =
  process.argv.slice(2);
if (
  !/^.*[\\/]trace_[^\\/]+\.jsonl$/.test(tracePath ?? "") ||
  /detail/i.test(tracePath)
) {
  throw new Error("An explicit metadata trace_<id>.jsonl path is required.");
}
if (!/^[0-9a-f]{7,40}$/.test(inputCommit ?? ""))
  throw new Error("Specify the input source commit.");
const repository = fileURLToPath(new URL("../../../../../", import.meta.url));
const hash = (value) => createHash("sha256").update(value).digest("hex");
const rows = readFileSync(tracePath, "utf8")
  .trim()
  .split(/\r?\n/)
  .map(JSON.parse);
const completed = rows.filter((row) => row.name === "model.turn.completed");
const numeric = (value) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const usageFields = [
  "input_tokens",
  "output_tokens",
  "cache_read_input_tokens",
];
const totals = Object.fromEntries(
  usageFields.map((key) => [
    key,
    completed.length &&
    completed.every((row) => numeric(row.data?.usage?.[key]) !== null)
      ? completed.reduce((sum, row) => sum + row.data.usage[key], 0)
      : null,
  ]),
);
const start = rows.find((row) => row.name === "model.proxy.started");
const end = rows.find((row) => row.name === "agent.run.completed");
const sourceFiles = [
  "locode-www/skills/locode-api/SKILL.md",
  "locode-www/skills/locode-api/references/api-contract-metadata.md",
];
const candidate = readFileSync(candidatePath, "utf8");
const evidence = {
  caseId: "API-METADATA-NESTED-001",
  inputCommit,
  promptSha256: hash(
    readFileSync(new URL("./prompt.md", import.meta.url), "utf8").trim(),
  ),
  sourceFiles: sourceFiles.map((path) => ({
    path,
    sha256: hash(
      execFileSync("git", ["show", `${inputCommit}:${path}`], {
        cwd: repository,
      }),
    ),
  })),
  sourceVersionBoundary:
    "Git input hashes are not proof of loaded content; inspect resource read and context-size evidence separately.",
  candidateSha256: hash(candidate),
  verificationSourceSha256: hash(readFileSync(new URL("./verify.mjs", import.meta.url))),
  traceId: start?.context?.traceId,
  sessionId: start?.context?.sessionId,
  hostInstanceId: start?.context?.hostInstanceId,
  toolRegistryFingerprint: start?.context?.toolRegistryFingerprint,
  clientBuildId: start?.context?.clientBuildId,
  provider: start?.data?.provider,
  model: start?.data?.model,
  startedAt: start?.timestamp,
  completedAt: end?.timestamp,
  durationMs: end?.durationMs ?? null,
  completedModelTurns: completed.length,
  usage: totals,
  usageBoundary:
    "Only model.turn.completed. Cache separate. Missing usage null, not zero; not an invoice.",
  tools: rows
    .filter((row) => /^tool\.execution\.(completed|failed)$/.test(row.name))
    .map((row) => ({
      time: row.timestamp,
      tool: row.data?.toolName,
      executed: row.data?.executed ?? null,
      isError: row.data?.isError ?? null,
      errorCode: row.data?.errorCode,
    })),
  contextEstimates: rows
    .filter((row) => row.name === "context.analyzed")
    .map((row) => ({
      time: row.timestamp,
      inputTokensEstimate: row.data?.inputTokensEstimate,
      breakdown: row.data?.breakdown,
      sourceBreakdown: row.data?.sourceBreakdown,
    })),
  verification: verify(JSON.parse(candidate)),
};
writeFileSync(outputPath, JSON.stringify(evidence, null, 2) + "\n");
console.log(
  JSON.stringify({
    traceId: evidence.traceId,
    completedModelTurns: completed.length,
    usage: totals,
    passedChecks: evidence.verification.passedChecks,
    total: evidence.verification.total,
  }),
);
