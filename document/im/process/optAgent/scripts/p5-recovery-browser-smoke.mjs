// Run from repository root: --setup / --cleanup. TestOnt01 fixtures only; no business dispatch.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
const file = "locode-platform-core/target/p5-recovery-browser.json";
const { token } = JSON.parse(
  await readFile(
    process.env.LOCODE_ACCEPTANCE_AUTH_FILE ||
      "locode-platform-core/target/p5-auth.json",
    "utf8",
  ),
);
const origin = "http://localhost:8890";
const headers = { "content-type": "application/json", "x-auth-token": token };
const prefix = "/api/agent/runtime";
async function call(path, method = "GET", body) {
  const response = await fetch(origin + path, {
    method,
    headers,
    signal: AbortSignal.timeout(320000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  assert.equal(response.status, 200);
  if ("code" in data) assert.equal(data.code, 0);
  return data;
}
const list = async () =>
  (await call(prefix + "/sessions?applicationId=TestOnt01&profileId=default"))
    .sessions;
const baseline = (rows) =>
  rows
    .map((s) => ({ id: s.sessionId, updatedAt: s.updatedAt }))
    .sort((a, b) => a.id.localeCompare(b.id));
let report;
try {
  report = JSON.parse(await readFile(file, "utf8"));
} catch {}
const save = () => writeFile(file, JSON.stringify(report, null, 2));
if (process.argv.includes("--setup")) {
  assert.ok(!report || report.cleaned);
  report = {
    at: new Date().toISOString(),
    sessions: [],
    originalSessions: baseline(await list()),
    modelCalls: 0,
    businessWrites: 0,
  };
  report.originalPage = (
    await call("/apis/locode/page/info/definition/mu4w7smip6i4mi")
  ).data;
  await save();
  const page = structuredClone(report.originalPage.page);
  const bubble = page.body.children
    .flatMap((n) => n.children ?? [])
    .find((n) => n.component === "AgentBubble");
  assert.ok(bubble);
  Object.assign(bubble.props, {
    showConversationList: true,
    showHeader: true,
    fillContainer: false,
    width: 390,
    height: 620,
    conversationListWidth: 300,
  });
  report.pageId = randomUUID().replaceAll("-", "");
  await save();
  await call("/apis/locode/page/info/draft?fileType=page", "POST", {
    pageId: report.pageId,
    pageName: "P5 恢复与窄屏临时验收",
    applicationId: "TestOnt01",
    topUnit: "Toftxj8v",
    moduleId: "TestOnt01_common",
    pageDefinition: JSON.stringify(page),
    dataStructure: JSON.stringify(report.originalPage.structure ?? {}),
  });
  const status = (
    await call(
      "/apis/locode/page/info/publication-status?applicationId=TestOnt01",
    )
  ).data.find((p) => p.pageId === report.pageId);
  await call("/apis/locode/page/info/publish/" + report.pageId, "POST", {
    expectedDraftDigest: status.draftDigest,
  });
  report.published = true;
  await save();
  for (const name of ["A", "B"]) {
    const session = await call(prefix + "/sessions", "POST", {
      applicationId: "TestOnt01",
      profileId: "default",
      modelProvider: "zhipu",
      model: "glm-5.3",
    });
    report.sessions.push(session.sessionId);
    report.modelCalls++;
    await save();
    const response = await fetch(
      origin + prefix + "/sessions/" + session.sessionId + "/messages/stream",
      {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(320000),
        body: JSON.stringify({
          message: `P5恢复验收${name}：仅回复“这是事项${name}”。不要查询或执行业务。`,
          candidates: [],
          formCandidates: [],
          navigationCandidates: [],
        }),
      },
    );
    const stream = await response.text();
    assert.equal(response.status, 200);
    assert.ok(!stream.includes("event: error"));
    assert.ok(!stream.includes("event: tool_success"));
    assert.ok(!stream.includes("event: form_ready"));
    const saved = await call(prefix + "/sessions/" + session.sessionId);
    assert.ok(
      saved.messages.some(
        (m) => m.role === "assistant" && m.content.includes(`这是事项${name}`),
      ),
    );
  }
  await save();
  console.log(origin + "/applications/#/app/TestOnt01/page/" + report.pageId);
} else if (process.argv.includes("--cleanup")) {
  for (const id of report.sessions) {
    const state = await call(prefix + "/sessions/" + id);
    assert.ok(!state.session.formReference);
    await call(prefix + "/sessions/" + id, "DELETE");
  }
  assert.deepEqual(baseline(await list()), report.originalSessions);
  assert.deepEqual(
    (await call("/apis/locode/page/info/definition/mu4w7smip6i4mi")).data,
    report.originalPage,
  );
  await call("/apis/locode/page/info/recycle/" + report.pageId, "POST");
  report.cleaned = true;
  await save();
  console.log(
    "Temporary sessions removed, temporary page recycled, original sessions and page unchanged.",
  );
}
