// P5 local TestOnt01 acceptance. No browser mocking and no business write dispatch.
// --setup calls the real model twice; --verify checks two independent persisted forms;
// --cleanup removes only sessions recorded by this script. UI submission is a read-only query.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
const root = new URL("../../../../../", import.meta.url);
const origin = process.env.LOCODE_ACCEPTANCE_ORIGIN || "http://localhost:8890";
const auth =
  process.env.LOCODE_ACCEPTANCE_AUTH_FILE ||
  new URL(
    "locode-platform-core/target/p2-master-services/diagnostic-auth.json",
    root,
  );
const { token } = JSON.parse(await readFile(auth, "utf8"));
const reportFile = new URL(
  "locode-platform-core/target/p5-work-items-report.json",
  root,
);
const headers = { "content-type": "application/json", "x-auth-token": token };
const app = "TestOnt01";
const apiPrefix = "/api/agent/runtime";
let report;
try {
  report = JSON.parse(await readFile(reportFile, "utf8"));
} catch {
  report = {
    at: new Date().toISOString(),
    sessions: [],
    checks: [],
    modelCalls: 0,
    businessWrites: 0,
  };
}
const save = () => writeFile(reportFile, JSON.stringify(report, null, 2));
async function call(path, method = "GET", body) {
  const r = await fetch(origin + path, {
    method,
    headers,
    signal: AbortSignal.timeout(320000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json();
  assert.equal(
    r.status,
    200,
    `${method} ${path}: ${r.status} ${JSON.stringify(data).slice(0, 200)}`,
  );
  return data;
}
const runtime = (path, method, body) => call(apiPrefix + path, method, body);
const list = () =>
  runtime("/sessions?applicationId=" + app + "&profileId=default");
const formPath = (id) => "/sessions/" + id + "/form";
const ownedOriginal = (rows) =>
  rows
    .filter((s) => !report.sessions.includes(s.sessionId))
    .map((s) => ({ id: s.sessionId, updatedAt: s.updatedAt }));
if (process.argv.includes("--publish-browser-page")) {
  assert.ok(
    !report.browserPage,
    "Existing temporary page must be recycled first.",
  );
  const original = await call(
    "/apis/locode/page/info/definition/mu4w7smip6i4mi",
  );
  assert.equal(original.code, 0);
  const page = structuredClone(original.data.page);
  const bubble = page.body.children
    .flatMap((n) => n.children ?? [])
    .find((n) => n.component === "AgentBubble");
  assert.ok(bubble);
  Object.assign(bubble.props, {
    showConversationList: true,
    showHeader: true,
    conversationListWidth: 300,
  });
  const pageId = randomUUID().replaceAll("-", "");
  report.browserPage = {
    pageId,
    originalPageId: "mu4w7smip6i4mi",
    original: original.data,
    recycled: false,
  };
  await save();
  const created = await call(
    "/apis/locode/page/info/draft?fileType=page",
    "POST",
    {
      pageId,
      pageName: "P5 多事项办理临时验收",
      applicationId: app,
      topUnit: "Toftxj8v",
      moduleId: "TestOnt01_common",
      pageDefinition: JSON.stringify(page),
      dataStructure: JSON.stringify(original.data.structure ?? {}),
    },
  );
  assert.equal(created.code, 0);
  const statuses = await call(
    "/apis/locode/page/info/publication-status?applicationId=" + app,
  );
  assert.equal(statuses.code, 0);
  const status = statuses.data.find((p) => p.pageId === pageId);
  const published = await call(
    "/apis/locode/page/info/publish/" + pageId,
    "POST",
    { expectedDraftDigest: status.draftDigest },
  );
  assert.equal(published.code, 0);
  assert.deepEqual(
    (await call("/apis/locode/page/info/definition/" + pageId)).data.page,
    page,
  );
  report.browserPage.published = true;
  await save();
  console.log(`${origin}/applications/#/app/${app}/page/${pageId}`);
} else if (process.argv.includes("--setup")) {
  assert.equal(
    report.sessions.length,
    0,
    "Existing checkpoint: verify or clean it before a fresh setup.",
  );
  report = {
    at: new Date().toISOString(),
    sessions: [],
    checks: [],
    modelCalls: 0,
    businessWrites: 0,
  };
  report.originalSessions = ownedOriginal((await list()).sessions);
  const identity = await call("/apis/locode/sys/auth/currentUser");
  assert.equal(identity.code, 0);
  assert.equal(identity.data.userCode, "Uuxbgvbt");
  const items = [
    {
      name: "A",
      api: "56efbc810574",
      message:
        "P5验收A：我要新建一份出库申请草稿，取货人P5测试经办人，领用部门销售部门，汽油5升，规格92号。用途稍后填写，请在这份会话准备补参卡片并保留其他已知值，暂不提交或调用保存接口。",
    },
    {
      name: "B",
      api: "fb9a0c137bda9408f5cc0a",
      message:
        "P5验收B：我要查询我的申请单状态分布，从2026-07-01开始，审批状态全部all。结束日期尚未确定，请准备统计接口的参数卡片，只留结束日期让我填写，暂不执行查询。",
    },
  ];
  for (const item of items) {
    const metadata = await call(
      `/apis/locode/dde/meta/mcp-tools/${item.api}?applicationId=${app}&topUnit=Toftxj8v`,
    );
    assert.equal(metadata.code, 0);
    const created = await runtime("/sessions", "POST", {
      applicationId: app,
      profileId: "default",
      modelProvider: "zhipu",
      model: "glm-5.3",
    });
    report.sessions.push(created.sessionId);
    report[item.name] = { sessionId: created.sessionId, api: item.api };
    report.modelCalls++;
    await save();
    const response = await fetch(
      origin +
        apiPrefix +
        "/sessions/" +
        created.sessionId +
        "/messages/stream",
      {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(320000),
        body: JSON.stringify({
          message: item.message,
          candidates: [],
          navigationCandidates: [],
          formCandidates: [
            {
              optApiId: item.api,
              definitionDigest: metadata.data._meta.definitionDigest,
            },
          ],
        }),
      },
    );
    const stream = await response.text();
    await writeFile(
      new URL(`locode-platform-core/target/p5-model-${item.name}.txt`, root),
      stream,
    );
    assert.equal(response.status, 200);
    assert.ok(
      stream.includes("event: form_ready"),
      `No ${item.name} card; inspect model stream`,
    );
    assert.ok(!stream.includes("event: error"), `Model error in ${item.name}`);
    report[item.name].initial = (
      await runtime(formPath(created.sessionId))
    ).form;
    assert.ok(report[item.name].initial);
    assert.equal(report[item.name].initial.execution, undefined);
    await save();
  }
  assert.equal(report.A.initial.values.department, "销售部门");
  assert.equal(report.A.initial.values.lines[0].quantity, 5);
  assert.equal(report.B.initial.values.fromDate, "2026-07-01");
  assert.equal(report.B.initial.values.reviewState, "all");
  report.list = (await list()).sessions.filter((s) =>
    report.sessions.includes(s.sessionId),
  );
  assert.ok(report.list.every((s) => s.workStatus === "needs_input"));
  report.checks.push(
    "Two real GLM turns prepare separate incomplete forms; known values preserved, no dispatch.",
  );
  await save();
  console.log(
    JSON.stringify({
      sessions: report.sessions,
      statuses: report.list.map((s) => s.workStatus),
      modelCalls: report.modelCalls,
    }),
  );
} else if (process.argv.includes("--track-browser")) {
  assert.ok(report.A?.initial && report.B?.initial);
  const rows = (await list()).sessions;
  const added = rows.filter(
    (s) =>
      !report.sessions.includes(s.sessionId) &&
      !report.originalSessions.some((o) => o.id === s.sessionId),
  );
  assert.equal(
    added.length,
    1,
    "Only the explicitly created P5 browser conversation may be tracked.",
  );
  assert.ok(added[0].title.startsWith("P5验收C："));
  report.C = {
    sessionId: added[0].sessionId,
    initial: (await runtime(formPath(added[0].sessionId))).form,
  };
  assert.ok(
    report.C.initial,
    "Wait for the real browser model turn to prepare its form.",
  );
  assert.equal(report.C.initial.optApiId, report.B.api);
  assert.equal(report.C.initial.execution, undefined);
  report.sessions.push(report.C.sessionId);
  report.modelCalls++;
  report.browserSavedA = (await runtime(formPath(report.A.sessionId))).form;
  assert.equal(report.browserSavedA.values.purpose, "P5页面切换恢复用途");
  assert.equal(report.browserSavedA.execution, undefined);
  report.checks.push(
    "Published browser created real-model C query card; A browser edit remains unsubmitted.",
  );
  await save();
  console.log(
    JSON.stringify({
      sessionId: report.C.sessionId,
      status: added[0].workStatus,
      modelCalls: report.modelCalls,
    }),
  );
} else if (process.argv.includes("--verify-browser")) {
  const c = (await runtime(formPath(report.C.sessionId))).form;
  assert.equal(c.execution?.status, "received");
  assert.equal(c.execution.result.code, 0);
  assert.equal(c.values.toDate, "2026-08-01");
  const expected = await call(
    `/apis/locode/dde/run/${report.B.api}?` + new URLSearchParams(c.values),
  );
  assert.equal(expected.code, 0);
  assert.deepEqual(c.execution.result.data, expected.data);
  assert.deepEqual(
    (await runtime(formPath(report.A.sessionId))).form,
    report.browserSavedA,
  );
  assert.deepEqual(
    (await runtime(formPath(report.B.sessionId))).form.execution,
    report.B.receipt,
  );
  assert.deepEqual(
    ownedOriginal((await list()).sessions),
    report.originalSessions,
  );
  report.C.receipt = c.execution;
  report.checks.push(
    "Browser-submitted read-only C matches native query; A unsubmitted and B/original sessions unchanged.",
  );
  await save();
  console.log(
    "Browser C receipt matches native API; A, B and original conversations unchanged.",
  );
} else if (process.argv.includes("--exercise")) {
  // Real API acceptance, distinct from the pending published-page UI acceptance.
  assert.ok(report.A?.initial && report.B?.initial);
  const metadata = await call(
    `/apis/locode/dde/meta/mcp-tools/${report.B.api}?applicationId=${app}&topUnit=Toftxj8v`,
  );
  assert.equal(metadata.data._meta.execution.effect, "read");
  let a = (await runtime(formPath(report.A.sessionId))).form;
  let b = (await runtime(formPath(report.B.sessionId))).form;
  assert.equal(a.execution, undefined);
  assert.equal(
    b.execution,
    undefined,
    "Already executed: use --verify-receipt to replay safely.",
  );
  a = (
    await runtime(formPath(report.A.sessionId), "PUT", {
      revision: a.revision,
      values: { ...a.values, purpose: "P5并行办理保留用途" },
    })
  ).form;
  b = (
    await runtime(formPath(report.B.sessionId), "PUT", {
      revision: b.revision,
      values: { ...b.values, toDate: "2026-08-01" },
    })
  ).form;
  report.A.saved = a;
  report.B.submittedRevision = b.revision;
  await save();
  const result = await runtime(
    formPath(report.B.sessionId) + "/submit",
    "POST",
    { revision: b.revision },
  );
  assert.equal(result.form.execution.status, "received");
  assert.equal(result.form.execution.result.code, 0);
  report.B.receipt = result.form.execution;
  assert.deepEqual((await runtime(formPath(report.A.sessionId))).form, a);
  report.checks.push(
    "Real API: save A/B independently; dispatch only read-only B; A remains unchanged and unsubmitted.",
  );
  await save();
  console.log(
    "Real read-only B received code 0; A remains an unsubmitted independent form.",
  );
} else if (process.argv.includes("--verify-receipt")) {
  assert.ok(report.B.receipt && report.A.saved);
  const result = await runtime(
    formPath(report.B.sessionId) + "/submit",
    "POST",
    { revision: report.B.submittedRevision },
  );
  assert.deepEqual(result.form.execution, report.B.receipt);
  assert.deepEqual(
    (await runtime(formPath(report.A.sessionId))).form,
    report.browserSavedA ?? report.A.saved,
  );
  const expected = await call(
    `/apis/locode/dde/run/${report.B.api}?` +
      new URLSearchParams(result.form.values),
  );
  assert.equal(expected.code, 0);
  assert.deepEqual(result.form.execution.result.data, expected.data);
  assert.deepEqual(
    ownedOriginal((await list()).sessions),
    report.originalSessions,
  );
  report.checks.push(
    "Persisted B receipt replays identically and matches formal read-only API; A and original user sessions unchanged.",
  );
  await save();
  console.log(
    "B receipt replay and native API comparison passed; A and original sessions unchanged.",
  );
} else if (process.argv.includes("--verify")) {
  assert.ok(report.A?.initial && report.B?.initial);
  const a = (await runtime(formPath(report.A.sessionId))).form;
  const b = (await runtime(formPath(report.B.sessionId))).form;
  assert.equal(a.formId, report.A.initial.formId);
  assert.equal(b.formId, report.B.initial.formId);
  assert.equal(a.execution, undefined);
  assert.equal(a.values.department, report.A.initial.values.department);
  assert.deepEqual(a.values.lines, report.A.initial.values.lines);
  report.current = { a, b };
  report.list = (await list()).sessions.filter((s) =>
    report.sessions.includes(s.sessionId),
  );
  assert.deepEqual(
    ownedOriginal((await list()).sessions),
    report.originalSessions,
  );
  report.checks.push(
    "Current forms retain independent IDs and values; original user sessions unchanged.",
  );
  await save();
  console.log(
    JSON.stringify({
      a: {
        purpose: a.values.purpose,
        status: report.list.find((s) => s.sessionId === report.A.sessionId)
          .workStatus,
      },
      b: {
        values: b.values,
        execution: b.execution?.status,
        code: b.execution?.result?.code,
        status: report.list.find((s) => s.sessionId === report.B.sessionId)
          .workStatus,
      },
    }),
  );
} else if (process.argv.includes("--cleanup")) {
  for (const id of report.sessions) {
    const form = (await runtime(formPath(id))).form;
    if (form)
      await runtime(formPath(id), "DELETE", { revision: form.revision });
    await runtime("/sessions/" + id, "DELETE");
  }
  assert.deepEqual(
    ownedOriginal((await list()).sessions),
    report.originalSessions,
  );
  if (report.browserPage && !report.browserPage.recycled) {
    assert.deepEqual(
      (
        await call(
          "/apis/locode/page/info/definition/" +
            report.browserPage.originalPageId,
        )
      ).data,
      report.browserPage.original,
    );
    const recycled = await call(
      "/apis/locode/page/info/recycle/" + report.browserPage.pageId,
      "POST",
    );
    assert.equal(recycled.code, 0);
    report.browserPage.recycled = true;
  }
  report.cleanedSessions = report.sessions;
  report.sessions = [];
  report.cleaned = true;
  await save();
  console.log(
    "Own P5 sessions cleaned and temporary page recycled; original conversations/page unchanged.",
  );
} else
  throw Error(
    "Use --setup, --publish-browser-page, --exercise, --track-browser, --verify-browser, --verify-receipt, --verify, or --cleanup",
  );
