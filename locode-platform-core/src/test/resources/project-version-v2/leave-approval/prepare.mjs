import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const PLAN_URL = new URL("./fixture-plan.json", import.meta.url);

function check(condition, code) {
  if (!condition) throw new Error(code);
}

export async function readPlan() {
  return JSON.parse(await readFile(PLAN_URL, "utf8"));
}

export function validatePlan(plan) {
  check(plan.kind === "t01-leave-approval-preparation", "T01_PLAN_KIND");
  check(
    plan.artifactDocumentsReady === false && plan.runnable === false,
    "T01_NOT_RUNTIME_EVIDENCE",
  );
  const all = [
    ...plan.modules,
    ...plan.roles,
    ...plan.tables,
    ...plan.artifacts,
    ...plan.scopes,
  ];
  const keys = new Set(all.map((item) => item.key));
  check(keys.size === all.length, "T01_DUPLICATE_KEY");
  check(
    plan.artifacts.filter((item) => item.fileType === "page").length === 3,
    "T01_EXACT_THREE_PAGES",
  );
  check(
    plan.artifacts
      .filter((item) => item.fileType === "page")
      .map((item) => item.name)
      .sort()
      .join(",") === ["请假类别", "申请请假", "审批请假"].sort().join(","),
    "T01_PAGE_NAMES",
  );
  check(
    plan.artifacts.filter((item) => item.fileType === "api").length === 6,
    "T01_EXACT_SIX_APIS",
  );
  check(
    plan.tables.length === 2 && plan.roles.length === 2,
    "T01_TABLE_ROLE_COUNTS",
  );
  const flows = plan.artifacts.filter((item) => item.fileType === "flow");
  check(flows.length === 1, "T01_EXACT_ONE_FLOW");
  const topology = flows[0].topology;
  check(
    topology.humanStepCount === 1 && topology.nodes.length === 3,
    "T01_SINGLE_HUMAN_STEP",
  );
  check(
    topology.nodes.filter((item) => item.type === "commonly").length === 1,
    "T01_SINGLE_HUMAN_STEP",
  );
  check(
    JSON.stringify(topology.edges) ===
      JSON.stringify([
        ["start", "approve"],
        ["approve", "end"],
      ]),
    "T01_FLOW_TOPOLOGY",
  );
  const human = topology.nodes.find((item) => item.type === "commonly");
  check(
    topology.nodes.some(
      (item) => item.key === "start" && item.type === "start",
    ) &&
      topology.nodes.some((item) => item.key === "end" && item.type === "end"),
    "T01_STRUCTURAL_START_END",
  );
  check(
    human.approval.mode === "S" &&
      human.approval.dedup === false &&
      human.approval.reject === "end",
    "T01_TERMINAL_APPROVAL",
  );
  const paths = plan.artifacts.map((item) => item.path);
  check(new Set(paths).size === paths.length, "T01_DUPLICATE_PATH");
  for (const item of plan.artifacts) {
    check(
      !item.path.startsWith("/") &&
        !item.path.includes("..") &&
        !item.path.includes("\\"),
      "T01_WORKSPACE_PATH",
    );
    check(keys.has(item.module), "T01_MODULE_REFERENCE");
    check(
      item.dependencies.every((key) => keys.has(key)),
      "T01_UNKNOWN_DEPENDENCY",
    );
  }
  const query = plan.artifacts.find((item) => item.key === "category-query");
  check(
    query.path.startsWith(`${plan.outsidePath}/`) &&
      !query.path.startsWith(`${plan.rootPath}/`),
    "T01_OUTSIDE_QUERY",
  );
  check(
    plan.artifacts
      .filter((item) => item.fileType === "page")
      .every((item) => item.dependencies.includes(query.key)),
    "T01_THREE_PAGES_REUSE_QUERY",
  );
  for (const permission of plan.permissions) {
    check(
      keys.has(permission.role) && keys.has(permission.target),
      "T01_PERMISSION_REFERENCE",
    );
    check(
      permission.powerType === "A" || permission.powerType === "M",
      "T01_PERMISSION_TYPE",
    );
    check(
      plan.roles.some((item) => item.key === permission.role),
      "T01_PERMISSION_ROLE",
    );
    check(
      permission.powerType === "A"
        ? plan.artifacts.some(
            (item) => item.fileType === "api" && item.key === permission.target,
          )
        : plan.modules.some((item) => item.key === permission.target),
      "T01_PERMISSION_TARGET_TYPE",
    );
    check(
      permission.powerType !== "M" || permission.scope === null,
      "T01_MODULE_WITHOUT_SCOPE",
    );
    check(
      permission.scope === null ||
        permission.scope === "all" ||
        keys.has(permission.scope),
      "T01_SCOPE_REFERENCE",
    );
  }
  check(
    plan.baselines.B0.method === "normal-domain-publish",
    "T01_NORMAL_PUBLICATION",
  );
  const formal = [
    ...plan.tables.map((item) => item.key),
    ...plan.artifacts
      .filter((item) => ["page", "api", "flow"].includes(item.fileType))
      .map((item) => item.key),
  ].sort();
  check(
    JSON.stringify([...plan.baselines.B0.publish].sort()) ===
      JSON.stringify(formal),
    "T01_B0_PUBLICATION_SCOPE",
  );
  check(
    plan.baselines.D1.method === "draft-only" &&
      plan.baselines.D1.publish === false &&
      plan.baselines.D1.ddl === false,
    "T01_D1_DRAFT_ONLY",
  );
  check(
    plan.baselines.B0.runtimeCases.length === 3 &&
      plan.baselines.B0.runtimeEvidenceRequired === true,
    "T01_RUNTIME_CASES_REQUIRED",
  );
  for (const key of [
    "userRoles",
    "flowInstances",
    "flowTasks",
    "categoryRows",
    "requestRows",
    "fileBodies",
  ]) {
    check(plan.excludedRuntime.includes(key), "T01_RUNTIME_EXCLUSIONS");
  }
  check(
    plan.targetChecks.samePackageSeparateImports === true &&
      plan.targetChecks.targetProjectKeys.join(",") === "B,C",
    "T01_B_C_REQUIRED",
  );
  check(
    plan.targetChecks.importCreatesProject === false &&
      plan.targetChecks.importExecutesDdl === false,
    "T01_TARGET_PROTECTION",
  );
  return {
    pages: 3,
    apiGroups: 6,
    tables: 2,
    humanSteps: 1,
    runnable: false,
    artifactDocumentsReady: false,
  };
}

/** Intent dependency closure only; native package preflight remains S04/S11 work. */
export function selectionIntent(plan, prefix) {
  const selected = new Set(
    plan.artifacts
      .filter((item) => item.path.startsWith(`${prefix}/`))
      .map((item) => item.key),
  );
  const map = new Map(
    [...plan.artifacts, ...plan.tables].map((item) => [item.key, item]),
  );
  const visit = (key) => {
    if (selected.has(key) && visited.has(key)) return;
    selected.add(key);
    visited.add(key);
    const item = map.get(key);
    for (const dependency of item?.dependencies ?? []) visit(dependency);
    if (item?.relation) visit(item.relation.parent);
  };
  const visited = new Set();
  for (const key of [...selected]) visit(key);
  const modules = new Set(
    plan.artifacts
      .filter((item) => selected.has(item.key))
      .map((item) => item.module),
  );
  const permissions = plan.permissions.filter(
    (item) => selected.has(item.target) || modules.has(item.target),
  );
  return {
    objects: [...selected].sort(),
    modules: [...modules].sort(),
    permissions,
  };
}

export function validateEnvironment(
  environment,
  { payloadPreview = false } = {},
) {
  const inspectKeys = (value) => {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      check(
        !/token|password|secret|cookie|private.?key|credential/i.test(key),
        "T01_SECRET_IN_CONFIGURATION",
      );
      inspectKeys(child);
    }
  };
  inspectKeys(environment);
  check(environment.sourceConfirmed === true, "T01_SOURCE_UNCONFIRMED");
  for (const key of [
    "applicationId",
    "expectedApplicationName",
    "topUnit",
    "resourceId",
    "applicantUserCode",
    "approverUserCode",
  ]) {
    check(
      typeof environment[key] === "string" && environment[key].trim(),
      "T01_MISSING_ENVIRONMENT_BINDING",
    );
  }
  check(
    environment.expectedApplicationName === "TestDB",
    "T01_SOURCE_NAME_NOT_TESTDB",
  );
  check(
    environment.applicantUserCode !== environment.approverUserCode,
    "T01_DISTINCT_RUNTIME_USERS",
  );
  const url = new URL(environment.baseUrl);
  check(
    ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === "/",
    "T01_INVALID_BASE_URL",
  );
  check(
    /^\/[A-Za-z0-9/_-]+$/.test(environment.apiPrefix),
    "T01_INVALID_API_PREFIX",
  );
  if (payloadPreview) {
    for (const key of ["category-module", "request-module"]) {
      check(
        /^[A-Za-z0-9_-]{22}$/.test(environment.modules?.[key]),
        "T01_STABLE_MODULE_ID_REQUIRED",
      );
    }
    check(
      environment.modules["category-module"] !==
        environment.modules["request-module"],
      "T01_DISTINCT_MODULES",
    );
    check(
      typeof environment.modules["common-module"] === "string" &&
        environment.modules["common-module"].trim(),
      "T01_COMMON_MODULE_BINDING_REQUIRED",
    );
  }
  return environment;
}

/** Outputs preview inputs for existing MCP/domain methods, never executable placeholder artifacts. */
export function domainPayloadPreview(plan, environment) {
  validatePlan(plan);
  validateEnvironment(environment, { payloadPreview: true });
  return {
    status: "preview-only",
    runnable: false,
    applicationId: environment.applicationId,
    moduleCreates: plan.modules
      .filter((item) => item.create)
      .map((item) => ({
        method: "LocodeArtifactService.createBusinessModule",
        input: {
          moduleId: environment.modules[item.key],
          moduleName: item.name,
          moduleDesc: "T01 请假OA测试",
          confirmWrite: false,
        },
      })),
    tableCreates: plan.tables.map((item) => ({
      method: "LocodeArtifactService.createDatabaseDraftTable",
      input: {
        resourceId: environment.resourceId,
        tableName: item.tableName,
        tableLabelName: item.tableLabelName,
        tableComment: item.tableComment,
        columns: item.columns,
        confirmWrite: false,
      },
      pendingReview: item.generationDecision,
    })),
    roleCreates: plan.roles.map((item) => ({
      method: "POST",
      path: "/sys/power/role",
      body: {
        roleName: item.roleName,
        roleType: item.roleType,
        topUnit: environment.topUnit,
        applicationId: environment.applicationId,
        roleDesc: "T01 请假OA测试；运行人员分配不进入版本包",
      },
    })),
    scopeCreates: plan.scopes.map((item) => ({
      method: "POST",
      path: "/dde/optScope",
      body: {
        moduleId: environment.modules[item.module],
        scopeName: item.scopeName,
        filterCondition: item.filterCondition,
        scopeMemo: "须按实际正式 metadata 核对表/字段后创建",
      },
    })),
    permissionIntents: plan.permissions,
    permissionStatus: "needs-native-role-api-module-scope-receipts",
    artifactSave: {
      method: "LocodeArtifactService.stageArtifacts → commitStage",
      status: "requires-reviewed-real-content",
      expectedPages: 3,
      expectedApiGroups: 6,
      expectedFlows: 1,
    },
    noProjectCreation: true,
    noBusinessRows: true,
    noRuntimeInstances: true,
    noPublicationAttempted: true,
  };
}

export function createReadOnlyFetch(baseUrl, fetchImpl = globalThis.fetch) {
  const origin = new URL(baseUrl).origin;
  return async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = (
      init.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    check(
      url.origin === origin && !url.username && !url.password,
      "T01_UNEXPECTED_REQUEST_ORIGIN",
    );
    check(method === "GET" && init.body == null, "T01_READ_ONLY_NETWORK_GATE");
    return await fetchImpl(input, { ...init, redirect: "error" });
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(
      "node prepare.mjs [--environment non-secret.json --out payload-preview.json]\nDefault: offline plan validation and category selection intent; no network or DB writes.",
    );
    return;
  }
  const plan = await readPlan();
  const result = {
    validation: validatePlan(plan),
    categorySelection: selectionIntent(plan, `${plan.rootPath}/请假类别`),
    executed: false,
  };
  const environmentIndex = args.indexOf("--environment");
  if (environmentIndex >= 0) {
    const environment = JSON.parse(
      await readFile(args[environmentIndex + 1], "utf8"),
    );
    result.payloadPreview = domainPayloadPreview(plan, environment);
  }
  const outIndex = args.indexOf("--out");
  if (outIndex >= 0)
    await writeFile(
      args[outIndex + 1],
      `${JSON.stringify(result, null, 2)}\n`,
      { flag: "wx" },
    );
  else console.log(JSON.stringify(result, null, 2));
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
