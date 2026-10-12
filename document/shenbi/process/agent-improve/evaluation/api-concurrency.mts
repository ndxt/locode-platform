import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assessApi } from "./assess-api.mjs";
import { ClaudeCodeRuntime } from "../../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/ClaudeCodeRuntime.js";
import { createMemoryStorageAdapter } from "../../../../../locode-www/vendor/claude-lib/packages/core/src/adapters/memoryStorage.js";
import { createToolPool } from "../../../../../locode-www/vendor/claude-lib/packages/core/src/tools/createToolPool.js";
import {
  createLoadedSkillFromMarkdown,
  createSkillDefinitionFromMarkdown,
} from "../../../../../locode-www/vendor/claude-lib/packages/core/src/skills/skillMarkdown.js";
import {
  browserAutoPermission,
  createMemoryWorkspaceAdapter,
} from "../../../../../locode-www/vendor/claude-lib/test/browserHarness.js";
import { LocodeArtifactService } from "../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.js";
import { createLocodeArtifactRuntimeTools } from "../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/runtimeTools.js";
import { parseLocodeApiWriterWorkOrder } from "../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/apiWriterWorkOrder.js";
import { createLocodeApiRuntimeToolFactory } from "../../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeApiRuntimeTools.js";
import { createLocodeApiWriterAgentProvider } from "../../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeApiWriterAgent.js";
import {
  createApiWriterPilotWorkOrder,
  createApiWriterPilotBackend,
} from "../../../../../locode-www/vendor/claude-lib/test/fixtures/locode-api-writer-pilot.js";
// The distribution ships index.mjs with index.d.ts; use its existing declaration
// for the exact MJS file without changing or copying the frozen package.
const { listSkills, readSkillFile, loadManifest } = (await import(
  new URL(
    "../../../../../locode-www/packages/locode-skills/dist/index.mjs",
    import.meta.url,
  ).href
)) as typeof import("../../../../../locode-www/packages/locode-skills/dist/index.js");
import type {
  ModelAdapter,
  ModelStreamEvent,
  SkillProvider,
} from "../../../../../locode-www/vendor/claude-lib/packages/core/src/adapters/types.js";
import type { AgentTraceEvent } from "../../../../../locode-www/vendor/claude-lib/packages/core/src/protocol/trace.js";
import type { SubagentRun } from "../../../../../locode-www/vendor/claude-lib/packages/core/src/protocol/subagents.js";
import type { RuntimeTool } from "../../../../../locode-www/vendor/claude-lib/packages/core/src/tools/types.js";

// Production typed delegate/coordinator, actual distributed Skills and model transport.
// Preparation is offline. A model run requires --run and a new explicit output directory.
// No generated source is compiled/evaluated. No save/publish/business tool is exposed.
export const CONCURRENCY_LIMITS = Object.freeze({
  modelRequestsPerBatch: 66,
  millisecondsPerBatch: 660000,
  maxTurns: 18,
  maxTotalPerRoot: 3,
  maxDepth: 1,
});
const provider = "zhipu",
  modelName = "glm-5.3";
const modelEndpoint = "http://127.0.0.1:3100/api/model/stream";
type Session = Awaited<ReturnType<ClaudeCodeRuntime["createSession"]>>;
export type RequestRecord = {
  attempt: number;
  sent: boolean;
  startedAt: number;
  endedAt?: number;
  firstEventAt?: number;
  trace: Record<string, unknown> | null;
  terminalCount: number;
  usage: unknown;
  stopReason?: string | null;
  error?: string;
  statusEvents: Array<{
    at: number;
    event: Extract<ModelStreamEvent, { type: "scheduler_status" }>;
  }>;
};

export function concurrencyWorkOrders() {
  return ["goods", "service", "labor"].map((domain) => {
    const order = createApiWriterPilotWorkOrder();
    order.target = {
      ...order.target,
      fileId: `${domain}-quote-api`,
      name: `${domain}QuotePreview`,
      path: `/workspace/${domain}QuotePreview.api.json`,
    };
    order.request.path = `/${domain}-quote-preview`;
    order.requirementIds = order.requirementIds.map((id) =>
      id.replace("QUOTE", domain.toUpperCase()),
    );
    order.acceptanceCriteria = order.acceptanceCriteria.map((criterion) =>
      criterion.replaceAll("REQ-QUOTE-", `REQ-${domain.toUpperCase()}-`),
    );
    order.objective = order.objective
      .replace("for quote preview", `for ${domain} quote preview`)
      .replaceAll("/quote-preview", order.request.path)
      .replaceAll("REQ-QUOTE-", `REQ-${domain.toUpperCase()}-`);
    // Identical input/response arithmetic makes task complexity comparable; identities are distinct.
    return parseLocodeApiWriterWorkOrder(order);
  });
}

export function concurrencyPrompt(orders = concurrencyWorkOrders()) {
  return `The developer explicitly requests the API writer pilot for these three reviewed independent work orders. Use the existing managed API profile for each. Load locode and locode-api with Skill and exact referenced resources with ReadSkillResource. Submit all three mcp__locode_api__delegate calls in the same assistant tool-call turn; the host chooses the configured concurrency. Each work order is independent, has a different target and no shared artifact/database dependencies. Do not combine their files or replace a failed child with a parent Write/Edit. After the actual results, the parent must independently call mcp__locode_artifact__validate and mcp__locode_artifact__diff for every produced target. A missing native base remains changed:null. Stop after reporting the three local drafts, missing results and pending manual/semantic acceptance. Save, publish, network and real business tools are unavailable. Do not spawn generic Agent or retry a failed work order; maxTotalPerRoot is three.\nReviewed work orders:\n${JSON.stringify(orders)}`;
}

export function parseConcurrencyLevels(value = "1,2,3") {
  const levels = value.split(",").map(Number);
  assert.equal(
    levels.length,
    3,
    "Exactly one batch of each concurrency level is required.",
  );
  assert.deepEqual(
    [...levels].sort(),
    [1, 2, 3],
    "Use each of 1,2,3 exactly once; no automatic expansion.",
  );
  return levels;
}

export function summarizeRequestUsage(records: RequestRecord[]) {
  const sent = records.filter((record) => record.sent);
  const available = sent.filter(
    (record) => record.terminalCount === 1 && hasUsage(record.usage),
  );
  const fields: Record<string, number> = {};
  const fieldCounts: Record<string, number> = {};
  for (const record of available)
    for (const [field, count] of numericUsageFields(record.usage)) {
      fields[field] = (fields[field] ?? 0) + count;
      fieldCounts[field] = (fieldCounts[field] ?? 0) + 1;
    }
  return {
    sentRequests: sent.length,
    completeUsageRequests: available.length,
    missingOrAmbiguousUsageAttempts: sent
      .filter((record) => !available.includes(record))
      .map((record) => record.attempt),
    complete: sent.length > 0 && available.length === sent.length,
    byRole: Object.fromEntries(
      ["parent", "child"].map((role) => {
        const selected = sent.filter(
          (record) => (record.trace?.agentId ? "child" : "parent") === role,
        );
        return [
          role,
          {
            sentRequests: selected.length,
            completeUsageRequests: selected.filter((record) =>
              available.includes(record),
            ).length,
          },
        ];
      }),
    ),
    observedFieldSums: fields,
    observedFieldRequestCounts: fieldCounts,
    // Preserve provider fields, including cache reads/writes. Do not add aliases or invent missing zeros.
    monetaryCost: null,
    costReason:
      "No frozen provider price table is supplied; incomplete usage never establishes total cost.",
  };
}

function hasUsage(value: unknown) {
  return numericUsageFields(value).length > 0;
}
function numericUsageFields(
  value: unknown,
  path = "",
): Array<[string, number]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value).flatMap(([key, count]) => {
    const field = path ? `${path}.${key}` : key;
    return typeof count === "number" && Number.isFinite(count) && count >= 0
      ? [[field, count] as [string, number]]
      : numericUsageFields(count, field);
  });
}

export function intervalUnionMs(intervals: Array<[number, number]>) {
  let sum = 0,
    start: number | undefined,
    end = 0;
  for (const [nextStart, nextEnd] of intervals
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b >= a)
    .sort((a, b) => a[0] - b[0])) {
    if (start === undefined) {
      start = nextStart;
      end = nextEnd;
    } else if (nextStart <= end) end = Math.max(end, nextEnd);
    else {
      sum += end - start;
      start = nextStart;
      end = nextEnd;
    }
  }
  return start === undefined ? 0 : sum + end - start;
}

export function summarizeTimings(
  records: RequestRecord[],
  traces: AgentTraceEvent[],
  rootElapsedMs: number,
) {
  const modelIntervals = records
    .filter((record) => record.sent && record.endedAt !== undefined)
    .map((record) => [record.startedAt, record.endedAt!] as [number, number]);
  const starts = new Map<string, AgentTraceEvent>();
  const spans: Array<{
    runId: string;
    toolUseId?: string;
    toolName: unknown;
    startedAt: number;
    endedAt: number;
    elapsedMs: number;
  }> = [];
  for (const event of traces) {
    const key = `${event.context.runId}:${event.context.toolUseId}:${event.context.spanId}`;
    if (event.name === "tool.execution.started") starts.set(key, event);
    else if (
      ["tool.execution.completed", "tool.execution.failed"].includes(event.name)
    ) {
      const start = starts.get(key);
      if (!start) continue;
      const startedAt = Date.parse(start.timestamp),
        endedAt = Date.parse(event.timestamp);
      spans.push({
        runId: event.context.runId,
        toolUseId: event.context.toolUseId,
        toolName: event.data?.toolName,
        startedAt,
        endedAt,
        elapsedMs: Math.max(0, endedAt - startedAt),
      });
      starts.delete(key);
    }
  }
  return {
    rootElapsedMs,
    modelTransportInclusiveSumMs: modelIntervals.reduce(
      (sum, [a, b]) => sum + b - a,
      0,
    ),
    modelTransportUnionMs: intervalUnionMs(modelIntervals),
    modelTransportIncludesServerAdmissionWait: true,
    toolInclusiveSumMs: spans.reduce((sum, span) => sum + span.elapsedMs, 0),
    toolUnionMs: intervalUnionMs(
      spans.map((span) => [span.startedAt, span.endedAt]),
    ),
    toolSpans: spans,
    missingToolTerminals: [...starts.keys()],
    serverAdmission: records
      .filter((record) => record.sent)
      .map((record) => {
        const admitted = record.statusEvents.filter(
          ({ event }) => event.phase === "admitted",
        );
        return {
          attempt: record.attempt,
          modelRequestId: record.trace?.modelRequestId ?? null,
          observed: record.statusEvents.length > 0,
          admittedQueueWaitMs: admitted.map(
            ({ event }) => event.queueWaitMs ?? null,
          ),
          statusEvents: record.statusEvents,
        };
      }),
    interpretation:
      "Inclusive model/tool intervals overlap, and a parent delegation tool includes child work. Sums are not root elapsed and cannot be added into an exclusive critical-path decomposition. Missing scheduler observations remain unknown.",
  };
}

async function buildBatch(maxConcurrent: number) {
  const orders = concurrencyWorkOrders(),
    manifest = loadManifest();
  const backend = createApiWriterPilotBackend(orders[0]);
  const baseWorkspace = createMemoryWorkspaceAdapter();
  const allowed = new Set(orders.map((order) => order.target.path));
  const writes: Array<{ path: string; chars: number; sha256: string }> = [];
  const workspace = {
    ...baseWorkspace,
    async writeTextAtomic(path: string, content: string, options: any) {
      assert.ok(
        allowed.has(await baseWorkspace.resolvePath(path)),
        "Only reviewed distinct targets may be written.",
      );
      const receipt = await baseWorkspace.writeTextAtomic!(
        path,
        content,
        options,
      );
      writes.push({ path, chars: content.length, sha256: sha(content) });
      return receipt;
    },
  };
  const service = new LocodeArtifactService({
    applicationId: orders[0].applicationId,
    projectGeneration: orders[0].generation,
    moduleId: orders[0].moduleId,
    client: backend.client,
  });
  // Verify the exact same readonly native baseline for every distinct target before a model request.
  const nativeContexts = await Promise.all(
    orders.map((order) => service.readApiWriterContext(order)),
  );
  const loaded = new Map<string, Set<string>>();
  const sessionSkills = (sessionId: string) => {
    let set = loaded.get(sessionId);
    if (!set) loaded.set(sessionId, (set = new Set()));
    return set;
  };
  const resources: Array<{ uri: string; chars: number; sha256: string }> = [];
  const readResource = (uri: string) => {
    const match = /^skill:\/\/([^/]+)\/(.+)$/.exec(uri);
    assert.ok(match, "Use exact distributed skill:// resources.");
    const content = readSkillFile(match[1], match[2]);
    resources.push({ uri, chars: content.length, sha256: sha(content) });
    return content;
  };
  const skills: SkillProvider = {
    async listSkills() {
      return listSkills().map(({ name }) =>
        createSkillDefinitionFromMarkdown(readSkillFile(name), {
          nameHint: name,
          source: "project",
          loadedFrom: `skill://${name}/SKILL.md`,
        }),
      );
    },
    async loadSkill(name, context) {
      sessionSkills(context.sessionId ?? "").add(name);
      return createLoadedSkillFromMarkdown(readSkillFile(name), {
        nameHint: name,
        source: "project",
        loadedFrom: `skill://${name}/SKILL.md`,
        args: context.args,
      });
    },
  };
  const canonical = createLocodeArtifactRuntimeTools(service, {
    skillProviderForSession: (sessionId) => ({
      list: listSkills,
      read: readSkillFile,
      nativeSkillsReady: () => true,
      bundleVersion: () => manifest.bundleVersion,
      readSkills: sessionSkills(sessionId),
    }),
  });
  const validate = canonical.find(
    (tool) => tool.name === "mcp__locode_artifact__validate",
  )!;
  const diff = canonical.find(
    (tool) => tool.name === "mcp__locode_artifact__diff",
  )!;
  const api = createLocodeApiRuntimeToolFactory({
    readContext: (order) => service.readApiWriterContext(order),
    readSkillResource: async (uri) => readResource(uri),
  }).createTools(validate, diff);
  assert.equal(
    api[0].managedDelegation,
    true,
    "Use the production parallel dispatch marker.",
  );
  const resourceTool: RuntimeTool = {
    name: "ReadSkillResource",
    description:
      "Read an exact distributed skill://<skill>/<path> resource completely.",
    effects: { workspace: "none" },
    inputSchema: {
      type: "object",
      properties: { uri: { type: "string" } },
      required: ["uri"],
      additionalProperties: false,
    },
    async *execute(input) {
      yield* [];
      try {
        return { content: readResource((input as { uri: string }).uri) };
      } catch (error) {
        return { content: String(error), isError: true };
      }
    },
  };
  const controller = new AbortController();
  const requests: RequestRecord[] = [],
    traces: AgentTraceEvent[] = [],
    events: unknown[] = [];
  const model: ModelAdapter = {
    async *stream(request) {
      // Each closure owns its record. Concurrent completions never mutate records.at(-1).
      const record: RequestRecord = {
        attempt: requests.length + 1,
        sent: false,
        startedAt: Date.now(),
        trace: request.trace ? { ...request.trace } : null,
        terminalCount: 0,
        usage: null,
        statusEvents: [],
      };
      requests.push(record);
      const reportProgress = (
        phase: "request-sent" | "request-terminal" | "request-ended",
      ) =>
        console.log(
          JSON.stringify({
            type: "request-progress",
            phase,
            maxConcurrent,
            attempt: record.attempt,
            role: record.trace?.agentId ? "child" : "parent",
            agentId: record.trace?.agentId ?? null,
            terminalCount: record.terminalCount,
          }),
        );
      try {
        assert.ok(
          record.attempt <= CONCURRENCY_LIMITS.modelRequestsPerBatch,
          "BOUNDED_MODEL_REQUEST_LIMIT",
        );
        const { signal: requestSignal, ...payload } = request;
        record.sent = true;
        reportProgress("request-sent");
        const response = await fetch(modelEndpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal: AbortSignal.any([
            controller.signal,
            ...(requestSignal ? [requestSignal] : []),
          ]),
          body: JSON.stringify({
            provider,
            model: modelName,
            request: payload,
          }),
        });
        assert.equal(response.status, 200, "Model transport");
        assert.ok(response.body, "Model stream body");
        let pending = "";
        const decoder = new TextDecoder();
        const capture = (event: ModelStreamEvent) => {
          record.firstEventAt ??= Date.now();
          if (event.type === "scheduler_status")
            record.statusEvents.push({ at: Date.now(), event });
          if (event.type === "message_stop") {
            record.terminalCount += 1;
            record.usage = event.usage ?? null;
            record.stopReason = event.stopReason;
            reportProgress("request-terminal");
          }
          if (event.type === "error") record.error = "MODEL_STREAM_ERROR";
          return event;
        };
        for await (const chunk of response.body) {
          pending += decoder.decode(chunk, { stream: true });
          const lines = pending.split("\n");
          pending = lines.pop()!;
          for (const line of lines.filter(Boolean))
            yield capture(JSON.parse(line));
        }
        pending += decoder.decode();
        if (pending.trim()) yield capture(JSON.parse(pending));
      } catch (error) {
        record.error =
          error instanceof Error
            ? error.message
            : "UNKNOWN_MODEL_TRANSPORT_ERROR";
        throw error;
      } finally {
        record.endedAt = Date.now();
        reportProgress("request-ended");
      }
    },
  };
  const runtime = new ClaudeCodeRuntime({
    adapters: {
      model,
      workspace,
      storage: createMemoryStorageAdapter(),
      skills,
      permissions: browserAutoPermission(),
      agents: createLocodeApiWriterAgentProvider({
        listAgents: async () => [],
      }),
      trace: {
        emit(event) {
          traces.push(event);
        },
      },
    },
    toolRegistry: {
      createTools(context) {
        return [
          ...createToolPool(context).filter((tool) =>
            ["Skill", "Read"].includes(tool.name),
          ),
          resourceTool,
          validate,
          diff,
          ...api,
        ];
      },
    },
    defaultModel: modelName,
    maxTurns: CONCURRENCY_LIMITS.maxTurns,
    thinking: {
      enabled: true,
      type: "enabled",
      effort: "medium",
      mode: "provider-blocks",
    },
    subagents: {
      enabled: true,
      maxConcurrent,
      maxQueued: 8,
      maxDepth: CONCURRENCY_LIMITS.maxDepth,
      maxTotalPerRoot: CONCURRENCY_LIMITS.maxTotalPerRoot,
      maxRunMs: CONCURRENCY_LIMITS.millisecondsPerBatch,
      delegationMode: "explicit",
    },
  });
  return {
    orders,
    backend,
    workspace,
    service,
    nativeContexts,
    loaded,
    resources,
    writes,
    requests,
    traces,
    events,
    controller,
    runtime,
  };
}

async function runBatch(
  maxConcurrent: number,
  output: string,
  sourceDigests: Record<string, string>,
  prepareOnly: boolean,
) {
  const b = await buildBatch(maxConcurrent),
    prompt = concurrencyPrompt(b.orders);
  let session: Session | undefined,
    terminal: unknown = null,
    failure: string | null = null;
  const observedChildRuns = new Map<string, SubagentRun>();
  let unsubscribe: (() => void) | undefined;
  const runStarted = Date.now();
  let runtimeEnded = runStarted;
  const timer = prepareOnly
    ? undefined
    : setTimeout(() => {
        b.controller.abort();
        session?.interrupt("BOUNDED_TIMEOUT");
      }, CONCURRENCY_LIMITS.millisecondsPerBatch);
  try {
    if (!prepareOnly) {
      session = await b.runtime.createSession({
        cwd: "/workspace",
        sessionId: `api-concurrency-${maxConcurrent}-${randomUUID()}`,
      });
      unsubscribe = session.subscribeSubagents(({ run }) =>
        observedChildRuns.set(run.runId, run),
      );
      for await (const event of session.send(prompt)) {
        b.events.push(event);
        if (event.type === "result") terminal = event;
      }
    }
  } catch (error) {
    failure = b.controller.signal.aborted
      ? "BOUNDED_TIMEOUT"
      : error instanceof Error
        ? error.message
        : "UNKNOWN_BATCH_ERROR";
  } finally {
    if (timer) clearTimeout(timer);
    try {
      await b.runtime.dispose();
    } catch (error) {
      failure ??=
        error instanceof Error ? error.message : "BATCH_CLEANUP_ERROR";
    }
    runtimeEnded = Date.now();
    unsubscribe?.();
  }
  const childRuns = [...observedChildRuns.values()];
  if (b.controller.signal.aborted) failure = "BOUNDED_TIMEOUT";
  const targetResults: unknown[] = [];
  for (const order of b.orders) {
    const file = await b.workspace.readTextWithMetadata(order.target.path);
    let validation: unknown = null,
      quality: unknown = { artifactExists: file.exists },
      error: string | null = null;
    if (file.exists) {
      await writeFile(
        resolve(
          output,
          `concurrency-${maxConcurrent}-${order.target.name}.api.json`,
        ),
        file.content,
      );
      try {
        const document = JSON.parse(file.content);
        validation = await b.service.validateArtifactsWithContext([
          {
            fileType: "api",
            fileId: order.target.fileId,
            name: order.target.name,
            moduleId: order.moduleId,
            path: order.target.path,
            content: document,
          },
        ]);
        quality = assessApi(document, order, validation);
      } catch (cause) {
        error =
          cause instanceof Error
            ? cause.message
            : "UNKNOWN_INDEPENDENT_VALIDATION_ERROR";
      }
    }
    targetResults.push({
      target: order.target,
      requirementIds: order.requirementIds,
      artifactExists: file.exists,
      sha256: file.exists ? sha(file.content) : null,
      independentValidation: validation,
      quality,
      error,
    });
  }
  const sourceStable =
    JSON.stringify(await snapshotSources()) === JSON.stringify(sourceDigests);
  const report = {
    caseId: "API-CONCURRENCY-001",
    maxConcurrent,
    prepareOnly,
    promptSha256: sha(prompt),
    rootElapsedMs: prepareOnly ? null : runtimeEnded - runStarted,
    assessmentElapsedMs: Date.now() - runtimeEnded,
    failure,
    terminal,
    requests: b.requests,
    usage: summarizeRequestUsage(b.requests),
    timings: prepareOnly
      ? null
      : summarizeTimings(b.requests, b.traces, runtimeEnded - runStarted),
    completedModelRequests: b.requests.filter(
      (record) => record.sent && record.terminalCount === 1,
    ).length,
    missingModelTerminalAttempts: b.requests
      .filter((record) => record.sent && record.terminalCount !== 1)
      .map((record) => record.attempt),
    childRuns: childRuns.map((run) => ({
      ...run,
      coordinatorQueueWaitMs: run.startedAt
        ? Math.max(0, Date.parse(run.startedAt) - Date.parse(run.createdAt))
        : null,
      observedWriterWaitMs: run.metrics?.writerWaitMs ?? null,
    })),
    targetResults,
    nativeContexts: b.nativeContexts,
    resourceReads: b.resources,
    loadedSkills: Object.fromEntries(
      [...b.loaded].map(([id, set]) => [id, [...set]]),
    ),
    writeEvents: b.writes,
    finalPaths: await b.workspace.glob("**/*"),
    nativeRequests: b.backend.requests.map(({ path, method }) => ({
      path,
      method,
    })),
    toolEvents: b.events,
    runtimeTraceEvents: b.traces,
    sourceStable,
    boundaries: [
      "Native application reads use the same isolated fixture for all batches. POST contents:batch is a readonly selector. No native write, save, publication or business execution is available.",
      "Same three work orders, prompt, source and model for concurrency 1/2/3. Parent calls production typed delegates; no hidden batch executor. Actual model tool grouping is observed, never fabricated.",
      "All sent parent/child requests are accounted once. Missing terminal usage remains missing; no invented zero or unsupported monetary cost.",
      "Generated JavaScript is never compiled or executed. Independent canonical/static checks are local evidence; semantic cases and native runtime acceptance remain unavailable.",
      "Model transport and tool spans overlap. Inclusive sums, interval unions, coordinator wait and server admission wait are separate observations, not an additive critical path.",
      "One ordered triplet is feasibility evidence; it does not establish statistical improvement or justify a concurrency limit above three.",
    ],
  };
  await writeFile(
    resolve(output, `concurrency-${maxConcurrent}.json`),
    JSON.stringify(report, null, 2) + "\n",
  );
  return {
    maxConcurrent,
    prepareOnly,
    rootElapsedMs: report.rootElapsedMs,
    failure,
    sourceStable,
    sentRequests: report.usage.sentRequests,
  };
}

export async function runConcurrencyEvaluation(args: string[]) {
  assert.ok(
    args[0] === "--prepare-only" || args[0] === "--run",
    "Use --prepare-only or explicit --run.",
  );
  assert.ok(
    args[1] && !args[1].startsWith("--"),
    "An explicit new evidence directory is required.",
  );
  assert.ok(
    args.length <= 3,
    "Only output directory and optional concurrency order are accepted.",
  );
  const prepareOnly = args[0] === "--prepare-only",
    output = resolve(args[1]);
  const levels = parseConcurrencyLevels(args[2]);
  try {
    await access(output);
    throw new Error("Evidence directory already exists.");
  } catch (error) {
    if ((error as { code?: string }).code !== "ENOENT") throw error;
  }
  await mkdir(output, { recursive: true });
  const sourceDigests = await snapshotSources(),
    manifest = loadManifest();
  await writeFile(
    resolve(output, "frozen.json"),
    JSON.stringify(
      {
        caseId: "API-CONCURRENCY-001",
        prepareOnly,
        provider,
        model: modelName,
        thinking: "medium",
        engine: "claude",
        modelEndpoint,
        levels,
        limits: CONCURRENCY_LIMITS,
        sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], {
          cwd: new URL("../../../../../", import.meta.url),
          encoding: "utf8",
        }).trim(),
        workingTree: true,
        sourceDigests,
        skillDigests: manifest.skills.map(({ name, digest }) => ({
          name,
          digest,
        })),
        workOrders: concurrencyWorkOrders(),
        promptSha256: sha(concurrencyPrompt()),
        evaluationScope:
          "No save/publish/business writes or generated script execution. No auto retry or concurrency expansion. Semantic/native acceptance is pending.",
      },
      null,
      2,
    ) + "\n",
  );
  const summaries: unknown[] = [];
  for (const level of levels) {
    assert.deepEqual(
      await snapshotSources(),
      sourceDigests,
      "Active source/distribution changed before this batch.",
    );
    const summary = await runBatch(level, output, sourceDigests, prepareOnly);
    summaries.push(summary);
    await writeFile(
      resolve(output, "summary.json"),
      JSON.stringify({ summaries, statisticalClaim: null }, null, 2) + "\n",
    );
    console.log(JSON.stringify(summary));
    // Retain failed evidence without rerunning it; continue fixed levels only if sources remain frozen.
    if (!summary.sourceStable) break;
  }
  return { output, summaries };
}

function sha(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
async function snapshotSources() {
  const root = new URL("../../../../../", import.meta.url);
  const files = execFileSync(
    "rg",
    [
      "--files",
      "--no-ignore",
      "locode-www/vendor/claude-lib/packages/core/src",
      "locode-www/vendor/claude-lib/packages/core/dist",
      "locode-www/vendor/claude-lib/packages/node/src",
      "locode-www/vendor/claude-lib/packages/node/dist",
      "locode-www/vendor/claude-lib/packages/locode-mcp/src",
      "locode-www/vendor/claude-lib/packages/locode-mcp/dist",
      "locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeApiRuntimeTools.ts",
      "locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeApiWriterAgent.ts",
      "locode-www/packages/schema/contracts/gateway",
      "locode-www/packages/schema/dist",
      "locode-www/packages/locode-skills/dist",
      "locode-www/vendor/claude-lib/test/fixtures/locode-api-writer-pilot.ts",
      "document/shenbi/process/agent-improve/evaluation/api-paired.mts",
      "document/shenbi/process/agent-improve/evaluation/assess-api.mts",
      "document/shenbi/process/agent-improve/evaluation/api-concurrency.mts",
    ],
    { cwd: root, encoding: "utf8" },
  )
    .trim()
    .split(/\r?\n/)
    .sort();
  return Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [
        file.replaceAll("\\", "/"),
        sha(await readFile(new URL(file.replaceAll("\\", "/"), root), "utf8")),
      ]),
    ),
  );
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
)
  await runConcurrencyEvaluation(process.argv.slice(2));
