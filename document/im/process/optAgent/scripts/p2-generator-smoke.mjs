// Real Max/Mini model generation through the IDE host and synced VFS.
// TestOnt01 standing authorization applies; no business API execution here.
// Run with --generate; P2_RUN_ID + P2_CONTINUE=1 modifies existing fixtures.
import { readFile, writeFile, appendFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const repoRoot = new URL("../../../../../", import.meta.url);
process.chdir(fileURLToPath(repoRoot));
const require = createRequire(
  new URL("locode-www/apps/preview/package.json", repoRoot),
);
const { chromium } = require("@playwright/test");
const engine = process.argv[2] || "claude";
const origin = "http://127.0.0.1:5173";
const accounts = await readFile(
  "document/model-design/process/test-ontplogy-case.md",
  "utf8",
);
const a = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const login = await fetch(origin + "/apis/locode/sys/auth/testLogin", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    username: a[1],
    password: a[2].trim(),
    topUnit: "Toftxj8v",
  }),
});
const token = login.headers.get("x-auth-token");
if (!token) throw Error("Login failed");
const runId =
  process.env.P2_RUN_ID ||
  "P2Gen" + randomUUID().replaceAll("-", "").slice(0, 10);
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const context = await browser.newContext();
await context.addInitScript(
  (t) =>
    localStorage.setItem(
      "locode2_store",
      JSON.stringify({
        accessToken: t,
        user: { userCode: "Uuxbgvbt" },
        bootstrapAuth: { topUnit: "Toftxj8v", applicationId: "TestOnt01" },
      }),
    ),
  token,
);
const page = await context.newPage();
await page.exposeFunction("p2Event", async (e) => {
  if (["tool_result", "result", "runtime_error"].includes(e.type))
    await appendFile(
      "locode-platform-core/target/p2-generator-" + engine + ".jsonl",
      JSON.stringify(e) + "\n",
    );
  if (
    [
      "tool_use",
      "tool_result",
      "result",
      "runtime_error",
      "permission_request",
    ].includes(e.type)
  )
    console.log(
      JSON.stringify({
        type: e.type,
        name: e.name ?? e.toolName,
        message: e.message ?? e.errors,
      }),
    );
});
page.on("pageerror", (e) =>
  console.log("browser-error:" + e.message.slice(0, 200)),
);
try {
  await page.goto(origin);
  const init = await page.evaluate(
    async ({ engine, token, runId, sourceRoot }) => {
      const root = sourceRoot;
      const { IndexedDBFileSystemAdapter } = await import(
        root + "packages/editor-core/src/adapters/indexeddb-fs.ts"
      );
      const { LocodeSyncedVfsAdapter } = await import(
        root + "apps/locode-shell/src/locode/synced-vfs.ts"
      );
      const { LocodeApiClient } = await import(
        root + "apps/locode-shell/src/locode/client.ts"
      );
      const { createLocodeWorkspaceAdapter } = await import(
        root +
          "vendor/claude-lib/packages/locode-bridge/src/locodeWorkspaceAdapter.ts"
      );
      const { createLocodeRuntimeHost } = await import(
        root + "vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts"
      );
      const { LocodeArtifactService } = await import(
        root + "vendor/claude-lib/packages/locode-mcp/src/artifactService.ts"
      );
      const client = new LocodeApiClient("/apis/locode");
      const vfs = new LocodeSyncedVfsAdapter({
        applicationId: "TestOnt01",
        baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: runId }),
        client,
        scopeKey: runId,
        getTopUnit: () => "Toftxj8v",
        getUserCode: () => "Uuxbgvbt",
      });
      const workspace = createLocodeWorkspaceAdapter({ projectId: runId, vfs });
      const service = new LocodeArtifactService({
        applicationId: "TestOnt01",
        baseUrl: location.origin,
        apiPrefix: "/apis/locode",
        authToken: token,
      });
      const host = await createLocodeRuntimeHost({
        engineId: engine,
        projectId: runId,
        workspace,
        provider: "zhipu",
        model: "glm-5.3",
        resume: false,
        thinking: { mode: "none", enabled: false, type: "disabled" },
        subagentsEnabled: false,
        locodeContext: {
          applicationId: "TestOnt01",
          applicationName: "库存管理系统",
          topUnit: "Toftxj8v",
          userCode: "Uuxbgvbt",
        },
        locodeArtifactService: service,
        refreshWorkspace: () => workspace.refreshAfterRemoteWrite(),
        allowAllPermissions: () => true,
      });
      window.p2Host = host;
      window.p2Vfs = vfs;
      window.p2Workspace = workspace;
      window.p2Run = runId;
      return { engine: host.engineId, session: host.session.id, runId };
    },
    {
      engine,
      token,
      runId,
      sourceRoot:
        "/@fs/" +
        fileURLToPath(new URL("locode-www/", repoRoot)).replaceAll("\\", "/"),
    },
  );
  console.log(JSON.stringify(init));
  if (process.argv.includes("--manual")) {
    await page.evaluate(async () => {
      const files = (await window.p2Vfs.listTree(window.p2Run)).filter(
        (n) => n.type === "file" && n.name.includes(window.p2Run),
      );
      for (const f of files) {
        const c = await window.p2Vfs.readFile(window.p2Run, f.id);
        if (f.fileType === "api")
          c.extProps["x-p2-manual"] = {
            note: "preserve manual metadata",
            revision: 2,
          };
        else {
          c.params.view = "manual-detail";
          c.paramsSchema.view.description = "人工补充的视图参数";
        }
        await window.p2Workspace.writeTextAtomic(
          "/workspace" + f.path,
          JSON.stringify(c, null, 2),
          { expectedExists: true },
        );
      }
      await window.p2Vfs.flushPendingChanges(window.p2Run);
    });
  }
  if (process.argv.includes("--generate")) {
    const artifactIds = {
      page: randomUUID().replaceAll("-", ""),
      api: randomUUID().replaceAll("-", ""),
    };
    const generationPrompt = `这是 TestOnt01 的 P2 参数元数据双引擎真实验收，用户已授权测试文件创建与保存。请先读取 locode、locode-page、locode-api、locode-application-map、locode-page-theme 技能，然后直接生成并保存两个简单的测试草稿，不使用本体，不委托 page-writer，不修改其他文件，不发布、不调用业务接口。\n1. /workspace/${runId}.page.json，id=${artifactIds.page}，name=${runId}。JSON 页面只显示 params.recordId，不查询数据。声明 params 默认 view='detail'，paramsSchema 字段映射中 recordId 为 kind:string、required:true，view 为 kind:string。description='P2 参数生成验收'。\n2. /workspace/${runId}.api.json，id=${artifactIds.api}，name=${runId}。GET 只读接口，接收 required string recordId，使用平台 script 节点返回 recordId（先读取该节点契约和 runOpt 规则），不访问数据库。严格按 API 技能同步 extProps.params/responses/execution.effect='read'，填写用途和参数说明。\n写完执行实际 validate/diff。无需询问用户，不需要漂亮布局。不要只在回复中输出 JSON。`;
    const prompt = process.env.P2_CONTINUE
      ? `继续 TestOnt01 中现有测试草稿 /workspace/${runId}.page.json 和 /workspace/${runId}.api.json 的 P2 验收。先用 Skill 读取 locode、locode-page、locode-api、locode-application-map、locode-page-theme，然后读取这两个文件。仅将页面 description 改为 P2局部修改验收v2，将接口 meta.optDesc 改为 P2只读回显局部修改验收v2。保留所有其他参数、节点、配置和扩展内容。完成实际写入、重读，以及 mcp__locode_artifact__validate 和 diff 校验。检查页面动态文本：children 中嵌入文字的 recordId：{{ params.recordId }} 会被原样显示，如有此误写请改为整个字符串表达式（例如 {{ "recordId：" + params.recordId }}），view 同理。若校验发现问题修复并重新校验；不要修改其他文件或发布，不需要本体，不委托子代理。无需询问。`
      : generationPrompt;
    const result = await page.evaluate(
      async ({ prompt }) => {
        const timer = setTimeout(
          () =>
            window.p2Host.session.interrupt("acceptance time budget exceeded"),
          900000,
        );
        const results = [];
        const validations = [];
        const diffs = [];
        try {
          for await (const event of window.p2Host.session.send({
            text: prompt,
            metadata: { source: "locode", chatMode: "assistant" },
          })) {
            await window.p2Event(event);
            if (event.type === "result") results.push(event);
            if (
              event.type === "tool_result" &&
              event.toolName === "mcp__locode_artifact__validate"
            )
              validations.push(event.result);
            if (
              event.type === "tool_result" &&
              event.toolName === "mcp__locode_artifact__diff"
            )
              diffs.push(event.result);
          }
        } finally {
          clearTimeout(timer);
        }
        await window.p2Vfs.flushPendingChanges(window.p2Run);
        const nodes = await window.p2Vfs.listTree(window.p2Run);
        const files = [];
        for (const node of nodes.filter(
          (n) => n.type === "file" && n.name.includes(window.p2Run),
        )) {
          files.push({
            id: node.id,
            type: node.fileType,
            path: node.path,
            content: await window.p2Vfs.readFile(window.p2Run, node.id),
          });
        }
        return {
          engine: window.p2Host.engineId,
          runId: window.p2Run,
          files,
          results,
          validations,
          diffs,
        };
      },
      { prompt },
    );
    await writeFile(
      "locode-platform-core/target/p2-generated-" + engine + ".json",
      JSON.stringify(result, null, 2),
    );
    if (process.argv.includes("--manual")) {
      for (const f of result.files) {
        if (f.type === "api")
          assert.deepEqual(f.content.extProps["x-p2-manual"], {
            note: "preserve manual metadata",
            revision: 2,
          });
        else {
          assert.equal(f.content.params.view, "manual-detail");
          assert.equal(
            f.content.paramsSchema.view.description,
            "人工补充的视图参数",
          );
        }
      }
    }

    assert.equal(
      result.results.at(-1)?.isError,
      false,
      "Model turn must complete successfully",
    );
    assert.equal(
      result.validations.at(-1)?.ok,
      true,
      "Model must finish actual artifact validation",
    );
    assert.ok(result.diffs.length, "Model must execute an actual draft diff");
    console.log(
      JSON.stringify({
        engine,
        runId,
        fileCount: result.files.length,
        ids: result.files.map((f) => f.id),
      }),
    );
  }
} finally {
  await browser.close();
}
