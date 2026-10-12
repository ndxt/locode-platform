import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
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
import { createLocodeApiRuntimeToolFactory } from "../../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeApiRuntimeTools.js";
import { createLocodeApiWriterAgentProvider } from "../../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeApiWriterAgent.js";
import {
  createApiWriterPilotWorkOrder,
  createApiWriterPilotBackend,
} from "../../../../../locode-www/vendor/claude-lib/test/fixtures/locode-api-writer-pilot.js";
import {
  listSkills,
  readSkillFile,
  loadManifest,
} from "../../../../../locode-www/packages/locode-skills/dist/index.mjs";
import type {
  ModelAdapter,
  ModelStreamEvent,
  SkillProvider,
} from "../../../../../locode-www/vendor/claude-lib/packages/core/src/adapters/types.js";
import type { RuntimeTool } from "../../../../../locode-www/vendor/claude-lib/packages/core/src/tools/types.js";

// Actual model and production runtime/tools/Skills; only native application reads and drafts are isolated.
// Never overwrite evidence or rerun a failed arm silently. No production save/publish/business request.
const output = resolve(process.argv[2] ?? "");
assert.ok(process.argv[2], "An explicit new evidence directory is required");
try {
  await access(output);
  throw new Error("Evidence directory already exists.");
} catch (error) {
  if ((error as { code?: string }).code !== "ENOENT") throw error;
}
await mkdir(output, { recursive: true });
const provider = "zhipu",
  modelName = "glm-5.3";
const manifest = loadManifest();
const arms = ["single", "specialist"] as const;
const sourceDigests = await snapshotSources();
await writeFile(
  resolve(output, "frozen.json"),
  JSON.stringify(
    {
      caseId: "API-PAIRED-002",
      provider,
      model: modelName,
      thinking: "medium",
      arms,
      sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim(),
      workingTree: true,
      sourceDigests,
      skillDigests: manifest.skills.map(({ name, digest }) => ({
        name,
        digest,
      })),
      workOrder: createApiWriterPilotWorkOrder(),
      limits: { requestsPerArm: 22, millisecondsPerArm: 360000 },
      interpretation:
        "One ordered pair is feasibility evidence, not statistical speed/quality or concurrency improvement.",
    },
    null,
    2,
  ) + "\n",
);

for (const arm of arms) {
  assert.deepEqual(
    await snapshotSources(),
    sourceDigests,
    "Active source/distribution changed between arms.",
  );
  const order = createApiWriterPilotWorkOrder();
  const backend = createApiWriterPilotBackend(order);
  const baseWorkspace = createMemoryWorkspaceAdapter();
  const writeEvents: Array<{ path: string; chars: number; sha256: string }> =
    [];
  const workspace = {
    ...baseWorkspace,
    async writeTextAtomic(path, content, options) {
      assert.equal(
        await baseWorkspace.resolvePath(path),
        order.target.path,
        "Only the reviewed target can be written.",
      );
      const receipt = await baseWorkspace.writeTextAtomic!(
        path,
        content,
        options,
      );
      writeEvents.push({ path, chars: content.length, sha256: sha(content) });
      return receipt;
    },
  };
  const storage = createMemoryStorageAdapter();
  const service = new LocodeArtifactService({
    applicationId: order.applicationId,
    projectGeneration: order.generation,
    moduleId: order.moduleId,
    client: backend.client,
  });
  const loaded = new Map<string, Set<string>>();
  const sessionSkills = (sessionId: string) => {
    let read = loaded.get(sessionId);
    if (!read) {
      read = new Set<string>();
      loaded.set(sessionId, read);
    }
    return read;
  };
  const resources: Array<{ uri: string; chars: number; sha256: string }> = [];
  const readResource = (uri: string) => {
    const match = /^skill:\/\/([^/]+)\/(.+)$/.exec(uri);
    if (!match) throw new Error("Use an exact distributed skill:// URI.");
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
      const skill = createLoadedSkillFromMarkdown(readSkillFile(name), {
        nameHint: name,
        source: "project",
        loadedFrom: `skill://${name}/SKILL.md`,
        args: context.args,
      });
      sessionSkills(context.sessionId ?? "").add(name);
      return skill;
    },
  };
  const nativeSkills = {
    list: listSkills,
    read: readSkillFile,
    nativeSkillsReady: () => true,
    bundleVersion: () => manifest.bundleVersion,
  };
  const canonical = createLocodeArtifactRuntimeTools(service, {
    skillProviderForSession: (sessionId) => ({
      ...nativeSkills,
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
    readContext: (input) => service.readApiWriterContext(input),
    readSkillResource: readResource,
  }).createTools(validate, diff);
  const resourceTool: RuntimeTool = {
    name: "ReadSkillResource",
    description:
      "Read an exact distributed skill://<skill>/<path> resource. Returns the complete actual content.",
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
  let session:
    | Awaited<ReturnType<ClaudeCodeRuntime["createSession"]>>
    | undefined;
  const started = Date.now();
  let requests = 0,
    sentRequests = 0,
    failure: string | null = null,
    terminal: unknown = null;
  const turns: unknown[] = [],
    traces: string[] = [],
    events: unknown[] = [],
    requestRecords: Array<{ attempt: number; sent: boolean; trace: unknown }> =
      [];
  const model: ModelAdapter = {
    async *stream(request) {
      requests += 1;
      const requestNumber = requests;
      requestRecords.push({
        attempt: requestNumber,
        sent: false,
        trace: request.trace ?? null,
      });
      if (requests > 22) throw new Error("BOUNDED_MODEL_REQUEST_LIMIT");
      if (request.trace?.traceId) traces.push(request.trace.traceId);
      const { signal: requestSignal, ...payload } = request;
      const requestStarted = Date.now();
      sentRequests += 1;
      requestRecords.at(-1)!.sent = true;
      const response = await fetch("http://127.0.0.1:3100/api/model/stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.any([
          controller.signal,
          ...(requestSignal ? [requestSignal] : []),
        ]),
        body: JSON.stringify({ provider, model: modelName, request: payload }),
      });
      assert.equal(response.status, 200, "Model transport");
      let pending = "";
      const decoder = new TextDecoder();
      const capture = (event: ModelStreamEvent) => {
        if (event.type === "message_stop")
          turns.push({
            request: requestNumber,
            wallMs: Date.now() - requestStarted,
            usage: event.usage ?? null,
            stopReason: event.stopReason,
            trace: request.trace ?? null,
          });
        return event;
      };
      for await (const chunk of response.body!) {
        pending += decoder.decode(chunk, { stream: true });
        const lines = pending.split("\n");
        pending = lines.pop()!;
        for (const line of lines.filter(Boolean))
          yield capture(JSON.parse(line));
      }
      if (pending.trim()) yield capture(JSON.parse(pending));
    },
  };
  const runtime = new ClaudeCodeRuntime({
    adapters: {
      model,
      storage,
      workspace,
      skills,
      permissions: browserAutoPermission(),
      ...(arm === "specialist"
        ? {
            agents: createLocodeApiWriterAgentProvider({
              async listAgents() {
                return [];
              },
            }),
          }
        : {}),
    },
    toolRegistry: {
      createTools(context) {
        const builtins = createToolPool(context).filter((tool) =>
          ["Skill", "Read", "Write", "Edit"].includes(tool.name),
        );
        return [
          ...builtins,
          resourceTool,
          validate,
          diff,
          ...(arm === "specialist" ? api : []),
        ];
      },
    },
    defaultModel: modelName,
    maxTurns: 18,
    thinking: {
      enabled: true,
      type: "enabled",
      effort: "medium",
      mode: "provider-blocks",
    },
    subagents: {
      enabled: arm === "specialist",
      maxConcurrent: 3,
      maxQueued: 8,
      maxTotalPerRoot: 12,
      maxDepth: 1,
      delegationMode: "explicit",
    },
  });
  const common = `Work only on this isolated reviewed work order. ${order.objective}\nReviewed work order:\n${JSON.stringify(order)}\nLoad locode and locode-api with Skill. Read exact referenced resources with ReadSkillResource. The native application/module/absence baseline is fixed by the reviewed work order. Do not invent IDs or requirement rules. A local draft is the only authorized write. Save, publish, network/business operations are unavailable. After generating, independently call mcp__locode_artifact__validate and mcp__locode_artifact__diff with {paths:[\"${order.target.path}\"]}. An unavailable base remains changed:null; it does not establish saved/publication/runtime success. Stop after this one local draft and precise remaining limits.`;
  const prompt =
    common +
    (arm === "specialist"
      ? "\nUse mcp__locode_api__delegate with the exact reviewed work_order to generate the draft through the managed API specialist. Count its result as local draft only; the parent must validate/diff independently and must not rewrite a conflicting child result."
      : "\nGenerate the draft yourself using the ordinary Read/Write/Edit local tools; subagents are disabled.");
  const timeout = setTimeout(() => {
    controller.abort();
    session?.interrupt("BOUNDED_TIMEOUT");
  }, 360000);
  try {
    session = await runtime.createSession({
      cwd: "/workspace",
      sessionId: `api-paired-${arm}-${randomUUID()}`,
    });
    for await (const event of session.send(prompt)) {
      if (event.type === "subagent_event") events.push(event);
      if (event.type === "tool_use_start")
        events.push({
          type: event.type,
          toolName: event.toolName,
          agentId: event.agentId,
        });
      if (event.type === "tool_result") events.push(event);
      if (
        event.type === "subagent_start" ||
        event.type === "subagent_result" ||
        event.type === "runtime_error"
      )
        events.push(event);
      if (event.type === "result") terminal = event;
    }
  } catch (error) {
    failure = controller.signal.aborted
      ? "BOUNDED_TIMEOUT"
      : error instanceof Error
        ? error.message
        : "unknown";
  } finally {
    clearTimeout(timeout);
    await runtime.dispose();
  }
  if (controller.signal.aborted) failure = "BOUNDED_TIMEOUT";
  const file = await workspace.readTextWithMetadata(order.target.path);
  let document: any,
    validation: unknown = null,
    quality: unknown = { artifactExists: file.exists };
  try {
    document = JSON.parse(file.content);
    validation = await service.validateArtifactsWithContext([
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
  } catch (error) {
    quality = {
      artifactExists: file.exists,
      independentValidationError: String(error),
    };
  }
  if (file.exists)
    await writeFile(resolve(output, `${arm}.api.json`), file.content);
  const report = {
    arm,
    wallMs: Date.now() - started,
    requests,
    sentRequests,
    requestRecords,
    turns,
    traces: [...new Set(traces)],
    terminal,
    failure,
    promptSha256: sha(prompt),
    resourceReads: resources,
    loadedSkills: Object.fromEntries(
      [...loaded].map(([id, read]) => [id, [...read]]),
    ),
    toolEvents: events,
    independentValidation: validation,
    quality,
    writeEvents,
    finalPaths: await workspace.glob("**/*"),
    sourceStable:
      JSON.stringify(await snapshotSources()) === JSON.stringify(sourceDigests),
    nativeRequests: backend.requests.map(({ path, method }) => ({
      path,
      method,
    })),
    boundaries: [
      "Native backend is a readonly isolated fixture; POST contents:batch is a read selector only.",
      "This assessor performs shape/structure/identity checks only. All 18 semantic cases are unavailable and no generated script is executed; there is no native Nashorn/API runtime acceptance.",
      "All parent and child model requests are included. Provider cache/read/write usage is preserved separately. One ordered pair does not establish population improvement.",
    ],
  };
  await writeFile(
    resolve(output, `${arm}.json`),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      arm,
      output,
      wallMs: report.wallMs,
      requests,
      failure,
      quality,
    }),
  );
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
      "locode-www/vendor/claude-lib/packages/locode-mcp/src",
      "locode-www/vendor/claude-lib/packages/locode-mcp/dist",
      "locode-www/vendor/claude-lib/packages/node/src",
      "locode-www/vendor/claude-lib/packages/node/dist",
      "locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeApiRuntimeTools.ts",
      "locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeApiWriterAgent.ts",
      "locode-www/packages/schema/contracts/gateway",
      "locode-www/packages/schema/dist",
      "locode-www/packages/locode-skills/dist",
      "locode-www/vendor/claude-lib/test/fixtures/locode-api-writer-pilot.ts",
      "document/shenbi/process/agent-improve/evaluation/api-paired.mts",
      "document/shenbi/process/agent-improve/evaluation/assess-api.mts",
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
