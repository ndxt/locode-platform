import assert from "node:assert/strict";
import { access, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { assessApi } from "./assess-api.mjs";

const directory = resolve(process.argv[2] ?? "");
assert.ok(process.argv[2], "Select a completed evidence directory.");
const target = resolve(directory, "assessment-amendment.json");
try {
  await access(target);
  throw new Error("Do not overwrite an existing assessment.");
} catch (error) {
  if ((error as { code?: string }).code !== "ENOENT") throw error;
}
const frozen = JSON.parse(
  await readFile(resolve(directory, "frozen.json"), "utf8"),
);
const arms: any[] = [];
for (const arm of frozen.arms) {
  const record = JSON.parse(
    await readFile(resolve(directory, `${arm}.json`), "utf8"),
  );
  let assessment: unknown = { artifactExists: false };
  try {
    const artifact = JSON.parse(
      await readFile(resolve(directory, `${arm}.api.json`), "utf8"),
    );
    assessment = assessApi(
      artifact,
      frozen.workOrder,
      record.independentValidation,
    );
  } catch (error) {
    if ((error as { code?: string }).code !== "ENOENT") throw error;
  }
  const totals = {
    parent: usage(record.turns.filter((turn: any) => !turn.trace?.agentId)),
    children: usage(record.turns.filter((turn: any) => !!turn.trace?.agentId)),
    all: usage(record.turns),
  };
  arms.push({
    arm,
    wallMs: record.wallMs,
    requests: record.requests,
    sentRequests: record.sentRequests ?? null,
    completedTerminalFrames: record.turns.length,
    missingTerminalRequests: Math.max(
      0,
      (record.sentRequests ?? record.requests) - record.turns.length,
    ),
    terminal: {
      stopReason: record.terminal?.stopReason,
      isError: record.terminal?.isError,
    },
    failure:
      record.failure ??
      (record.terminal?.stopReason === "interrupted"
        ? "BOUNDED_INTERRUPTION"
        : null),
    totals,
    assessment,
    sourceStable: record.sourceStable ?? null,
    writeBoundaryObserved: record.writeEvents
      ? record.writeEvents.every(
          (write: any) => write.path === frozen.workOrder.target.path,
        )
      : null,
  });
}
const assessorSource = await readFile(
  new URL("./assess-api.mts", import.meta.url),
);
await writeFile(
  target,
  JSON.stringify(
    {
      amendedAt: new Date().toISOString(),
      assessorSha256: createHash("sha256").update(assessorSource).digest("hex"),
      originalRecordsPreserved: true,
      arms,
      interpretation: [
        "This appended assessment independently checks the captured artifact; original model streams, artifacts and reports remain unchanged.",
        "Persisted editor format, structural validation and evaluator observations are distinct. Unsupported execution or evaluator faults never count as a business rejection.",
        "Known token totals include both parent and child terminal usage and separate cache. Missing terminal usage is unknown, not zero.",
        frozen.sourceDigests
          ? "Active source/distribution bytes were captured before execution; each arm reports whether those bytes remained stable. One ordered pair is feasibility evidence, not a statistical efficiency conclusion."
          : "This diagnostic pair did not hash dirty active source bytes before execution. It establishes concrete defects, not comparable efficiency improvement.",
      ],
    },
    null,
    2,
  ) + "\n",
);
console.log(JSON.stringify({ target, arms }));
function usage(turns: any[]) {
  const fields = [
    ["input_tokens", "inputTokens"],
    ["output_tokens", "outputTokens"],
    ["cache_read_input_tokens", "inputCacheTokens"],
    ["cache_creation_input_tokens", "cacheCreationInputTokens"],
  ];
  const reported = (turn: any, key: string, alias: string): number | null => {
    const value = turn.usage?.[key] ?? turn.usage?.[alias];
    return typeof value === "number" && Number.isFinite(value) && value >= 0
      ? value
      : null;
  };
  const coverage = fields.map(([key, alias]) => {
    const values = turns.map((turn) => reported(turn, key, alias));
    const known = values.filter((value): value is number => value !== null);
    return {
      field: key,
      reportedFrames: known.length,
      missingFrames: values.length - known.length,
      sumReported: known.length
        ? known.reduce((sum, value) => sum + value, 0)
        : null,
    };
  });
  return {
    terminalFrames: turns.length,
    missingUsageFrames: turns.filter((turn) => !turn.usage).length,
    ...Object.fromEntries(
      coverage.map(({ field, sumReported }) => [field, sumReported]),
    ),
    fieldCoverage: coverage,
    note: "Sums of reported fields only; missing fields remain unknown. There is no price or billing claim.",
  };
}
