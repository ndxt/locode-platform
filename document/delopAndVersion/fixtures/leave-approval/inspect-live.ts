import { readFile } from "node:fs/promises";
import {
  createReadOnlyFetch,
  readPlan,
  validateEnvironment,
  validatePlan,
} from "./prepare.mjs";

type Environment = {
  baseUrl: string;
  apiPrefix: string;
  authKind: "session" | "bearer";
  applicationId: string;
  expectedApplicationName: string;
  topUnit: string;
  resourceId: string;
};

function assert(condition: unknown, code: string): asserts condition {
  if (!condition) throw new Error(code);
}

function records(value: unknown, code: string): Record<string, unknown>[] {
  assert(
    Array.isArray(value) &&
      value.every(
        (row) => row && typeof row === "object" && !Array.isArray(row),
      ),
    code,
  );
  return value;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(
      "inspect-live.ts --environment confirmed-non-secret.json\nCredential from piped stdin only. Complete project/workspace/DB/role/scope inventories; GET requests only, no creation or publication.",
    );
    return;
  }
  const index = args.indexOf("--environment");
  assert(index >= 0 && args[index + 1], "T01_ENVIRONMENT_FILE_REQUIRED");
  const environment = validateEnvironment(
    JSON.parse(await readFile(args[index + 1]!, "utf8")),
  ) as Environment;
  assert(
    environment.authKind === "session" || environment.authKind === "bearer",
    "T01_AUTH_KIND_REQUIRED",
  );
  const plan = await readPlan();
  validatePlan(plan);
  const { LocodeArtifactService } =
    await import("../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.js");
  const { LocodeBackendClient } =
    await import("../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/client.js");
  assert(!process.stdin.isTTY, "T01_USE_PROTECTED_STDIN");
  let input = "";
  for await (const chunk of process.stdin) {
    input += String(chunk);
    assert(input.length <= 16384, "T01_CREDENTIAL_INPUT_TOO_LARGE");
  }
  const token = input.trim();
  input = "";
  assert(token && !/\s/.test(token), "T01_CREDENTIAL_REQUIRED");
  const client = new LocodeBackendClient({
    baseUrl: environment.baseUrl,
    apiPrefix: environment.apiPrefix,
    auth: { kind: environment.authKind, token },
    debug: { enabled: false },
    fetchImpl: createReadOnlyFetch(environment.baseUrl),
  });
  const service = new LocodeArtifactService({
    applicationId: environment.applicationId,
    client,
  });
  const context = await service.getContext();
  assert(
    context.application.applicationId === environment.applicationId,
    "T01_SOURCE_ID_MISMATCH",
  );
  assert(
    context.application.appName === environment.expectedApplicationName &&
      context.application.topUnit === environment.topUnit,
    "T01_SOURCE_NAME_OR_TENANT_MISMATCH",
  );

  const nodes: Awaited<ReturnType<typeof service.listFileTree>>["nodes"] = [];
  let offset = 0;
  let revision: string | undefined;
  for (let count = 0; count < 10000; count += 1) {
    const page = await service.listFileTree({
      offset,
      limit: 100,
      ...(revision ? { expectedRevision: revision } : {}),
    });
    assert(
      page.application.applicationId === environment.applicationId,
      "T01_WORKSPACE_ID_MISMATCH",
    );
    if (offset === 0) revision = page.workspaceSync.revision;
    assert(
      page.nodePage.offset === offset &&
        page.nodePage.returned === page.nodes.length,
      "T01_INCOMPLETE_WORKSPACE_PAGE",
    );
    nodes.push(...page.nodes);
    assert(
      new Set(nodes.map((node) => node.id)).size === nodes.length,
      "T01_DUPLICATE_WORKSPACE_NODE",
    );
    if (!page.nodePage.hasMore) {
      assert(
        page.nodePage.total === nodes.length,
        "T01_INCOMPLETE_WORKSPACE_INVENTORY",
      );
      break;
    }
    assert(
      revision &&
        page.nodePage.nextOffset !== null &&
        page.nodePage.nextOffset > offset,
      "T01_UNVERSIONED_OR_STALLED_WORKSPACE_PAGE",
    );
    offset = page.nodePage.nextOffset;
    assert(count < 9999, "T01_WORKSPACE_PAGE_LIMIT");
  }
  const resources = await service.listDatabaseResources();
  assert(
    resources.boundResources.some(
      (row) => row.serviceId === environment.resourceId,
    ),
    "T01_RESOURCE_NOT_BOUND_TO_SOURCE",
  );
  const database = await service.readDatabaseContext({
    resourceId: environment.resourceId,
  });
  assert(
    database.resource.serviceId === environment.resourceId,
    "T01_DATABASE_RESOURCE_MISMATCH",
  );
  const physical = records(
    await client.request(
      `/res/meta/database/${encodeURIComponent(environment.resourceId)}`,
    ),
    "T01_INVALID_PHYSICAL_CATALOG",
  );
  assert(
    physical.every((row) => typeof row.tableName === "string"),
    "T01_PHYSICAL_TABLE_NAME_MISSING",
  );
  const roles = records(
    await client.request(
      `/sys/power/appRole/${encodeURIComponent(environment.applicationId)}`,
      { query: { topUnit: environment.topUnit } },
    ),
    "T01_INVALID_ROLE_INVENTORY",
  );
  assert(
    roles.every((row) => row.applicationId === environment.applicationId),
    "T01_ROLE_SOURCE_MISMATCH",
  );
  const scopes = records(
    await client.request(
      `/dde/optScope/application/${encodeURIComponent(environment.applicationId)}`,
    ),
    "T01_INVALID_SCOPE_INVENTORY",
  );
  const matchesName = (value: unknown, expected: string) =>
    typeof value === "string" && value.toUpperCase() === expected.toUpperCase();
  const collisions = {
    workspace: nodes
      .filter((node) =>
        [plan.rootPath, plan.outsidePath].some(
          (prefix) =>
            node.path === prefix || node.path.startsWith(`${prefix}/`),
        ),
      )
      .map(({ id, path, remoteId, fileType }) => ({
        nodeId: id,
        path,
        remoteId,
        fileType,
      })),
    modules: context.modules
      .filter((row) =>
        plan.modules.some(
          (item: { name?: string }) => item.name === row.moduleName,
        ),
      )
      .map(({ moduleId, moduleName }) => ({ moduleId, moduleName })),
    tables: database.context.tables
      .filter((row) =>
        plan.tables.some((item: { tableName: string }) =>
          matchesName(row.tableName, item.tableName),
        ),
      )
      .map(({ tableId, tableName, draftTableId, metadataTableId }) => ({
        tableId,
        tableName,
        draftTableId,
        metadataTableId,
      })),
    physicalTables: physical
      .filter((row) =>
        plan.tables.some((item: { tableName: string }) =>
          matchesName(row.tableName, item.tableName),
        ),
      )
      .map((row) => ({ tableName: row.tableName })),
    roles: roles
      .filter((row) =>
        plan.roles.some(
          (item: { roleName: string }) => item.roleName === row.roleName,
        ),
      )
      .map((row) => ({ roleCode: row.roleCode, roleName: row.roleName })),
    scopes: scopes
      .filter((row) =>
        plan.scopes.some(
          (item: { scopeName: string }) => item.scopeName === row.scopeName,
        ),
      )
      .map((row) => ({
        optScopeCode: row.optScopeCode,
        scopeName: row.scopeName,
        moduleId: row.moduleId,
      })),
  };
  console.log(
    JSON.stringify(
      {
        status: "read-only-inventory",
        sourceVerified: true,
        creationAllowed: false,
        runnable: false,
        applicationId: environment.applicationId,
        resourceId: environment.resourceId,
        workspaceRevision: revision ?? null,
        counts: {
          nodes: nodes.length,
          modules: context.modules.length,
          tables: database.context.tables.length,
          physicalTables: physical.length,
          roles: roles.length,
          scopes: scopes.length,
        },
        commonModuleCandidates: context.modules
          .filter((row) => row.moduleType === "C")
          .map(({ moduleId, moduleName }) => ({ moduleId, moduleName })),
        collisions,
        runtimeUsersVerified: false,
        businessResultsVerified: false,
        next: "核对碰撞归属、既有账号和可编辑/发布权限；盘点不是创建批准，未生成或保存OA工件。",
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  // Do not print backend payloads, token-bearing messages, request objects or stacks.
  const code =
    error instanceof Error && /^T01_[A-Z_]+$/.test(error.message)
      ? error.message
      : "T01_NATIVE_READ_FAILED";
  console.error(code);
  process.exitCode = 1;
});
