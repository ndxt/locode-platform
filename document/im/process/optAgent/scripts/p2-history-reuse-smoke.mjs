// Real TestOnt01 history reuse; creates one marked draft through the published business API.
// Keeps the new draft for audit; never changes its source. Temporary read API/session are recycled.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

assert.ok(
  process.argv.includes("--apply"),
  "Use --apply for authorized model calls and test writes",
);
const root = new URL("../../../../../", import.meta.url);
const origin = "http://127.0.0.1:8890";
const output = new URL(
  "locode-platform-core/target/p2-history-reuse-smoke.json",
  root,
);
try {
  const prior = JSON.parse(await readFile(output, "utf8"));
  assert.ok(
    !prior.submitAttempted,
    "Inspect the existing business receipt before any new run",
  );
  assert.ok(
    prior.recycled || !prior.apiCreated,
    "Clean the previous temporary API first",
  );
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const acceptance = JSON.parse(
  await readFile(
    new URL(
      "../acceptance/p2-page-foundation-2026-09-21.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const sourceId = acceptance.realSelectionWriteAcceptance.selectedId;
const otherId = acceptance.realBusinessWriteAcceptance.saved.requestId;
const account = (
  await readFile(
    new URL("document/model-design/process/test-ontplogy-case.md", root),
    "utf8",
  )
).match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const login = await fetch(origin + "/apis/locode/sys/auth/testLogin", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    username: account[1],
    password: account[2].trim(),
    topUnit: "Toftxj8v",
  }),
});
const token = login.headers.get("x-auth-token");
assert.ok(token);
const headers = { "content-type": "application/json", "x-auth-token": token };
async function req(path, method = "GET", body) {
  const r = await fetch(origin + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(45000),
  });
  const result = await r.json();
  assert.equal(r.status, 200, path + ": " + JSON.stringify(result));
  return result;
}
async function api(path, method = "GET", body) {
  const r = await req("/apis/locode" + path, method, body);
  assert.equal(r.code, 0, path + ": " + r.message);
  return r.data;
}
const id = randomUUID().replaceAll("-", "");
const report = {
  at: new Date().toISOString(),
  sourceId,
  queryId: id,
  marker: "P2REUSE" + id.slice(0, 12),
  modelTurns: 0,
  checks: [],
  errors: [],
};
const checkpoint = () => writeFile(output, JSON.stringify(report, null, 2));
const variable = (value) => ({ __type__: "variable", value });
const template = (value) => ({ __type__: "template", value });
const node = (id, type, callParams = {}) => ({
  id,
  type,
  name: id,
  callParams,
});
const params = {
  id: variable("__request_body.requestId"),
  owner: template("=__session_user.userCode"),
};
const query = (id, sql) =>
  node(id, "sqlQuery", {
    databaseId: "TestOnt01:H2",
    querySql: sql,
    queryParams: params,
    isPaging: false,
    firstRowAsObject: false,
    limit: 20,
  });
let base, browser, roleCode;
try {
  const nodes = [
    node("start", "start"),
    query(
      "head",
      'select request_id, request_no, applicant_id, collector, department, purpose, review_state, requested_at from p2_purpose_request where request_id=:id and applicant_id=:owner',
    ),
    query(
      "lines",
      'select l.line_id, l.request_id, l.product_name, l.specification, l.quantity, l.unit from p2_purpose_line l join p2_purpose_request h on h.request_id=l.request_id where h.request_id=:id and h.applicant_id=:owner order by l.line_id',
    ),
    node("end", "results", {
      resultType: "data",
      returnData: template({ records: "=head", lines: "=lines" }),
    }),
  ];
  const draft = {
    optApiId: id,
    optName: "P2复用测试：查询本人历史申请及明细",
    optDesc:
      "按明确的历史申请ID查询本人记录。返回records和lines；可将collector、department、purpose以及明细productName/specification/quantity映射到新增申请；本次明确输入覆盖旧值。记录标识、申请人、状态、时间、明细ID及单位仅供查看，不复制为新增输入。",
    topUnit: "Toftxj8v",
    applicationId: "TestOnt01",
    moduleId: "TestOnt01_common",
    taskType: "P",
    routeUrl: "/p2-history-" + id,
    requestBodyType: "obj",
    asyncRun: false,
    logLevel: 0,
    extProps: {
      params: [
        {
          paramName: "requestId",
          paramIn: "body",
          type: "string",
          required: true,
          minLength: 1,
        },
      ],
      responses: [
        {
          statusCode: "200",
          schema: {
            type: "object",
            properties: {
              records: { type: "array", items: { type: "object" } },
              lines: { type: "array", items: { type: "object" } },
            },
          },
        },
      ],
      "x-agent": { execution: { effect: "read" } },
    },
    dataOptDescJson: {
      nodes,
      edges: nodes
        .slice(1)
        .map((n, i) => ({
          id: "e" + i,
          sourceNodeId: nodes[i].id,
          targetNodeId: n.id,
          stepOrder: "1",
          edgeType: "T",
        })),
    },
  };
  await api("/dde/info/draft", "POST", draft);
  report.apiCreated = true;
  await checkpoint();
  const publication = (
    await api("/dde/info/publication-status?applicationId=TestOnt01")
  ).find((x) => x.optApiId === id);
  await api("/dde/info/publish/" + id, "POST", {
    expectedDraftDigest: publication.draftDigest,
  });
  roleCode = (await api("/sys/power/userRole/Uuxbgvbt?topUnit=Toftxj8v"))[0]
    .roleCode;
  report.roleCode = roleCode;
  await api("/sys/power/rolePower?topUnit=Toftxj8v", "POST", {
    roleCode,
    optApiId: id,
    powerType: "A",
  });
  report.granted = true;
  await checkpoint();
  const source = await api("/dde/run/" + id, "POST", { requestId: sourceId });
  report.sourceBefore = source;
  assert.equal(source.records.length, 1);
  assert.equal(source.records[0].reviewState, "approved");
  assert.equal(source.lines.length, 1);
  const other = await api("/dde/run/" + id, "POST", { requestId: otherId });
  assert.deepEqual(other, { records: [], lines: [] });
  report.checks.push(
    "published history API filters headers and details by the actual applicant; another user record is absent",
  );
  const contract = (toolId) =>
    api(
      `/dde/meta/mcp-tools/${toolId}?applicationId=TestOnt01&topUnit=Toftxj8v`,
    );
  const contracts = await Promise.all(
    [id, "56efbc810574", "f047ddfb0e9b"].map(contract),
  );
  const reference = (i, toolId) => ({
    optApiId: toolId,
    definitionDigest: contracts[i]._meta.definitionDigest,
  });
  const session = await req("/api/agent/runtime/sessions", "POST", {
    applicationId: "TestOnt01",
    modelProvider: "zhipu",
    model: "glm-5.3",
  });
  base = "/api/agent/runtime/sessions/" + session.sessionId;
  report.sessionId = session.sessionId;
  async function model(message) {
    report.modelTurns++;
    await checkpoint();
    const response = await fetch(origin + base + "/messages/stream", {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(240000),
      body: JSON.stringify({
        message,
        candidates: [reference(0, id)],
        formCandidates: [
          reference(1, "56efbc810574"),
          reference(2, "f047ddfb0e9b"),
        ],
        navigationCandidates: [],
      }),
    });
    const transcript = await response.text();
    await writeFile(
      new URL(
        `locode-platform-core/target/p2-history-model-${report.modelTurns}.txt`,
        root,
      ),
      transcript,
    );
    assert.equal(response.status, 200);
    assert.ok(!transcript.includes("event: error"), transcript.slice(-1000));
    return transcript;
  }
  const ambiguous = await model("帮我办理出库申请。");
  assert.ok(
    !ambiguous.includes("event: form_ready"),
    "Ambiguous intent must not choose a write operation",
  );
  assert.ok(!(await req(base + "/form")).form);
  report.checks.push(
    "real model clarifies creating versus submitting an application without choosing a form",
  );
  const prepared = await model(
    `我要新增一张申请，复用我之前的申请 ${sourceId} 的领用人、部门和产品明细。请先查询真实历史记录；本次用途改为“${report.marker}”，第一条明细数量改为3.5升，其他可复用业务值沿用历史。只准备新申请参数卡片，我会在卡片提交。`,
  );
  assert.ok(prepared.includes("event: form_ready"));
  let form = (await req(base + "/form")).form;
  const expected = {
    collector: source.records[0].collector,
    department: source.records[0].department,
    purpose: report.marker,
    lines: source.lines.map(({ productName, specification }, i) => ({
      productName,
      specification,
      quantity: i === 0 ? 3.5 : source.lines[i].quantity,
    })),
  };
  assert.equal(form.optApiId, "56efbc810574");
  assert.deepEqual(form.values, expected);
  assert.equal(form.execution, undefined);
  report.prepared = { formId: form.formId, values: form.values };
  // Reject undeclared server fields. Invalid numeric edits may be saved, but cannot be submitted.
  for (const values of [
    { ...expected, applicantId: "Urlk7ejo" },
    { ...expected, lines: [{ ...expected.lines[0], lineId: "historical-line" }] },
  ]) {
    const invalid = await fetch(origin + base + "/form", {
      method: "PUT",
      headers,
      body: JSON.stringify({ revision: form.revision, values }),
    });
    assert.equal(invalid.status, 400);
    assert.deepEqual((await req(base + "/form")).form.values, expected);
  }
  const invalidValues = { ...expected, lines: [{ ...expected.lines[0], quantity: -1 }] };
  const editing = (await req(base + "/form", "PUT", { revision: form.revision, values: invalidValues })).form;
  const invalidSubmit = await fetch(origin + base + "/form/submit", { method: "POST", headers,
    body: JSON.stringify({ revision: editing.revision }) });
  assert.equal(invalidSubmit.status, 400);
  assert.deepEqual((await req(base + "/form")).form.values, invalidValues);
  form = (await req(base + "/form", "PUT", { revision: editing.revision, values: expected })).form;
  report.checks.push(
    "history fields map to current schema; explicit purpose/quantity win; server fields are rejected; invalid quantity blocks submit and correction preserves other inputs",
  );
  const { chromium } = createRequire(
    new URL("locode-www/apps/preview/package.json", root),
  )("@playwright/test");
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const context = await browser.newContext();
  await context.addInitScript(
    (token) =>
      localStorage.setItem(
        "locode2_store",
        JSON.stringify({
          accessToken: token,
          user: { userCode: "Uuxbgvbt" },
          bootstrapAuth: { topUnit: "Toftxj8v", applicationId: "TestOnt01" },
        }),
      ),
    token,
  );
  const page = await context.newPage();
  await page.goto(origin + "/#/app/TestOnt01/page/mu4w7smip6i4mi");
  await page
    .getByRole("button", { name: /^提\s*交$/ })
    .waitFor({ timeout: 45000 });
  await page.reload();
  await page
    .getByRole("button", { name: /^提\s*交$/ })
    .waitFor({ timeout: 45000 });
  assert.deepEqual((await req(base + "/form")).form.values, expected);
  report.submitAttempted = true;
  await checkpoint();
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith(base + "/form/submit"),
    ),
    page.getByRole("button", { name: /^提\s*交$/ }).click(),
  ]);
  const completed = (await response.json()).form;
  report.receipt = completed.execution;
  await checkpoint();
  assert.equal(completed.execution.result.code, 0);
  const saved = completed.execution.result.data;
  report.saved = saved;
  await checkpoint();
  assert.notEqual(saved.requestId, sourceId);
  assert.equal(saved.applicantId, "Uuxbgvbt");
  assert.equal(saved.reviewState, "draft");
  const repeated = (
    await req(base + "/form/submit", "POST", { revision: form.revision })
  ).form;
  assert.deepEqual(repeated.execution, completed.execution);
  report.createdReadback = await api("/dde/run/" + id, "POST", {
    requestId: saved.requestId,
  });
  assert.equal(report.createdReadback.records[0].purpose, report.marker);
  assert.equal(report.createdReadback.lines[0].quantity, 3.5);
  assert.notEqual(
    report.createdReadback.lines[0].lineId,
    source.lines[0].lineId,
  );
  report.sourceAfter = await api("/dde/run/" + id, "POST", {
    requestId: sourceId,
  });
  assert.deepEqual(report.sourceAfter, source);
  report.checks.push(
    "published browser restores and submits once; native business API creates new IDs/draft state; replay returns same receipt; approved source unchanged",
  );
  await api(`/sys/power/rolePower/${roleCode}/A/${id}`, "DELETE");
  report.grantsRevoked = true;
  const revoked = await fetch(origin + base + "/messages/stream", {
    method: "POST",
    headers,
    body: JSON.stringify({
      message: "再按这份历史准备一张",
      candidates: [reference(0, id)],
      formCandidates: [reference(1, "56efbc810574")],
      navigationCandidates: [],
    }),
  });
  const revokedText = await revoked.text();
  assert.ok(revoked.status >= 400 || revokedText.includes("event: error"));
  assert.ok(!revokedText.includes("event: form_ready"));
  report.checks.push(
    "revoked history capability cannot continue using earlier conversation data",
  );
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (base)
    try {
      const pending = (await req(base + "/form")).form;
      if (pending) await req(base + "/form", "DELETE", { revision: pending.revision });
      await req(base, "DELETE");
      report.sessionDeleted = true;
    } catch (error) {
      report.errors.push("session cleanup: " + error.message);
      process.exitCode = 1;
    }
  if (report.granted && !report.grantsRevoked)
    try {
      await api(`/sys/power/rolePower/${roleCode}/A/${id}`, "DELETE");
      report.grantsRevoked = true;
    } catch (error) {
      report.errors.push("grant cleanup: " + error.message);
      process.exitCode = 1;
    }
  if (report.apiCreated)
    try {
      await api("/dde/info/recycle/" + id, "POST");
      report.recycled = true;
    } catch (error) {
      report.errors.push("API cleanup: " + error.message);
      process.exitCode = 1;
    }
  await checkpoint();
  console.log(JSON.stringify(report));
}
