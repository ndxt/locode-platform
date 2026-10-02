import assert from "node:assert/strict";
import test from "node:test";
import {
  createReadOnlyFetch,
  domainPayloadPreview,
  readPlan,
  selectionIntent,
  validateEnvironment,
  validatePlan,
} from "./prepare.mjs";

const plan = await readPlan();
const copy = () => structuredClone(plan);
const environment = () => ({
  sourceConfirmed: true,
  baseUrl: "http://localhost:5173",
  apiPrefix: "/apis/locode",
  authKind: "session",
  applicationId: "testdb-native-id",
  expectedApplicationName: "TestDB",
  topUnit: "tenant",
  resourceId: "isolated-service",
  applicantUserCode: "applicant",
  approverUserCode: "reviewer",
  modules: {
    "category-module": "A".repeat(22),
    "request-module": "B".repeat(22),
    "common-module": "testdb-native-id_common",
  },
});

test("the preparation has exactly three pages, six API groups, two tables and one human step", () => {
  assert.deepEqual(validatePlan(plan), {
    pages: 3,
    apiGroups: 6,
    tables: 2,
    humanSteps: 1,
    runnable: false,
    artifactDocumentsReady: false,
  });
  assert.equal(
    plan.artifacts.some((item) => "content" in item || "source" in item),
    false,
    "Intent descriptions must not be represented as executable artifacts",
  );
});

test("extra pages and extra human steps are rejected", () => {
  const changed = copy();
  changed.artifacts.push({
    ...changed.artifacts[0],
    key: "fourth-page",
    path: "fourth.page.json",
  });
  assert.throws(() => validatePlan(changed), /EXACT_THREE_PAGES/);
  const flow = copy();
  flow.artifacts
    .find((item) => item.fileType === "flow")
    .topology.nodes.push({ key: "review2", type: "commonly" });
  assert.throws(() => validatePlan(flow), /SINGLE_HUMAN_STEP/);
});

test("the category subset closes its outside query dependency without reverse applicant/approval dependencies", () => {
  const selection = selectionIntent(plan, `${plan.rootPath}/请假类别`);
  assert.deepEqual(selection.objects, [
    "category-doc",
    "category-page",
    "category-query",
    "category-save",
    "category-table",
  ]);
  assert.deepEqual(selection.modules, ["category-module", "common-module"]);
  assert.equal(
    selection.permissions.some((item) => item.target === "request-module"),
    false,
  );
  assert.equal(
    selection.permissions.some((item) => item.target === "request-approve"),
    false,
  );
});

test("whole-module intent includes both explicitly referenced tables and terminates flow/page cycles", () => {
  const selection = selectionIntent(plan, plan.rootPath);
  assert.equal(selection.objects.includes("model-doc"), true);
  assert.equal(selection.objects.includes("category-query"), true);
  assert.equal(selection.objects.includes("category-table"), true);
  assert.equal(selection.objects.includes("request-table"), true);
  assert.equal(new Set(selection.objects).size, selection.objects.length);
});

test("draft-only D1, runtime exclusions and same-package B/C imports are mandatory", () => {
  const published = copy();
  published.baselines.D1.publish = true;
  assert.throws(() => validatePlan(published), /D1_DRAFT_ONLY/);
  const rows = copy();
  rows.excludedRuntime = rows.excludedRuntime.filter(
    (key) => key !== "requestRows",
  );
  assert.throws(() => validatePlan(rows), /RUNTIME_EXCLUSIONS/);
  const targets = copy();
  targets.targetChecks.samePackageSeparateImports = false;
  assert.throws(() => validatePlan(targets), /B_C_REQUIRED/);
});

test("no source substitution, secret file, embedded URL credential or single-account approval is allowed", () => {
  assert.throws(
    () => validateEnvironment({ ...environment(), sourceConfirmed: false }),
    /SOURCE_UNCONFIRMED/,
  );
  assert.throws(
    () =>
      validateEnvironment({
        ...environment(),
        expectedApplicationName: "locodetest88",
      }),
    /SOURCE_NAME_NOT_TESTDB/,
  );
  assert.throws(
    () =>
      validateEnvironment({
        ...environment(),
        nested: { authToken: "fake-test-only" },
      }),
    /SECRET_IN_CONFIGURATION/,
  );
  assert.throws(
    () =>
      validateEnvironment({
        ...environment(),
        baseUrl: "http://user:password@localhost/",
      }),
    /INVALID_BASE_URL/,
  );
  assert.throws(
    () =>
      validateEnvironment({ ...environment(), approverUserCode: "applicant" }),
    /DISTINCT_RUNTIME_USERS/,
  );
});

test("domain inputs reuse existing contracts, keep unresolved authorizations explicit and never publish", () => {
  const preview = domainPayloadPreview(plan, environment());
  assert.equal(preview.status, "preview-only");
  assert.equal(preview.runnable, false);
  assert.equal(preview.moduleCreates.length, 2);
  assert.equal(preview.tableCreates.length, 2);
  assert.equal(
    preview.tableCreates.every((item) => item.input.confirmWrite === false),
    true,
  );
  assert.equal(
    preview.scopeCreates.every((item) => item.path === "/dde/optScope"),
    true,
  );
  assert.equal(
    preview.permissionStatus,
    "needs-native-role-api-module-scope-receipts",
  );
  assert.equal(preview.artifactSave.status, "requires-reviewed-real-content");
  assert.equal(preview.noPublicationAttempted, true);
  assert.equal(
    preview.roleCreates.some((item) => "roleCode" in item.body),
    false,
    "Role native IDs come from actual creation receipts",
  );
});

test("read-only inspection rejects every write and foreign origin before invoking fetch", async () => {
  let calls = 0;
  const fetch = createReadOnlyFetch(
    "http://localhost:5173",
    async (_input, init) => {
      calls += 1;
      assert.equal(init.redirect, "error");
      return new Response("{}");
    },
  );
  await assert.rejects(
    fetch("http://localhost:5173/apis/locode/app/info", {
      method: "POST",
      body: "{}",
    }),
    /READ_ONLY_NETWORK_GATE/,
  );
  await assert.rejects(
    fetch("https://another.example/apis", { method: "GET" }),
    /UNEXPECTED_REQUEST_ORIGIN/,
  );
  await assert.rejects(
    fetch("http://localhost:5173/apis", { method: "GET", body: "{}" }),
    /READ_ONLY_NETWORK_GATE/,
  );
  assert.equal(calls, 0);
  await fetch("http://localhost:5173/apis/locode/app/info");
  assert.equal(calls, 1);
});
