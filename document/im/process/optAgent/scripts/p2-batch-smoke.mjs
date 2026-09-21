// Real GLM query, published browser batch selection, actual isolated H2 writes and failed-only follow-up.
// Requires p2-batch-fixture.mjs --apply. Refuses to replay a table whose revision already changed.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
assert.ok(
  process.argv.includes("--apply"),
  "Use --apply for temporary publication and execution",
);
const root = new URL("../../../../../", import.meta.url);
const origin = "http://127.0.0.1:8890";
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
  const response = await fetch(origin + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(45000),
  });
  const result = await response.json();
  assert.equal(response.status, 200, path + ": " + JSON.stringify(result));
  return result;
}
async function api(path, method = "GET", body) {
  const result = await req("/apis/locode" + path, method, body);
  assert.equal(result.code, 0, path + ": " + result.message);
  return result.data;
}

const fixture = JSON.parse(
  await readFile(
    new URL("locode-platform-core/target/p2-batch-fixture.json", root),
    "utf8",
  ),
);
assert.equal(fixture.errors.length, 0);
const output = new URL("locode-platform-core/target/p2-batch-smoke.json", root);
const report = {
  at: new Date().toISOString(),
  table: fixture.table,
  ids: fixture.ids,
  modelTurns: 0,
  checks: [],
  errors: [],
};
const checkpoint = () => writeFile(output, JSON.stringify(report, null, 2));
let base, browser;
try {
  const initial = await api("/dde/run/" + fixture.ids.query);
  assert.equal(initial.length, 2);
  assert.ok(
    initial.every((r) => r.revision === 0),
    "Do not replay a possibly dispatched batch",
  );
  const query = await api(
    `/dde/meta/mcp-tools/${fixture.ids.query}?applicationId=TestOnt01&topUnit=Toftxj8v`,
  );
  const batch = await api(
    `/dde/meta/mcp-tools/${fixture.ids.batch}?applicationId=TestOnt01&topUnit=Toftxj8v`,
  );
  const session = await req("/api/agent/runtime/sessions", "POST", {
    applicationId: "TestOnt01",
    modelProvider: "zhipu",
    model: "glm-5.3",
  });
  base = "/api/agent/runtime/sessions/" + session.sessionId;
  const purpose = "P2真实批量验收 " + fixture.table;
  async function model(message) {
    report.modelTurns++;
    await checkpoint();
    const response = await fetch(origin + base + "/messages/stream", {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(240000),
      body: JSON.stringify({
        message,
        candidates: [
          {
            optApiId: fixture.ids.query,
            definitionDigest: query._meta.definitionDigest,
          },
        ],
        formCandidates: [
          {
            optApiId: fixture.ids.batch,
            definitionDigest: batch._meta.definitionDigest,
          },
        ],
        navigationCandidates: [],
      }),
    });
    const transcript = await response.text();
    await writeFile(
      new URL(
        `locode-platform-core/target/p2-batch-model-${report.modelTurns}.txt`,
        root,
      ),
      transcript,
    );
    assert.equal(response.status, 200);
    assert.ok(
      transcript.includes("event: form_ready") &&
        !transcript.includes("event: error"),
      "Model must prepare an actual card",
    );
    return (await req(base + "/form")).form;
  }
  const form = await model(
    `请先查询本人测试单据，用真实查询的 selectionResultId 给批量修改用途的 recordIds 绑定对象多选候选，标签包含 caption 和 state。不预选对象，我要在卡片上同时选择草稿与锁定单据来核对逐项结果，所以候选不要排除锁定单据。values 只填写 purpose 为“${purpose}”。不要提交。`,
  );
  assert.equal(form.values.purpose, purpose);
  assert.ok(
    form.values.recordIds === undefined || form.values.recordIds.length === 0,
  );
  const options = form.parameterOptions.recordIds;
  assert.ok(
    Array.isArray(options),
    "The actual card must bind query-derived object choices",
  );
  assert.equal(options.length, 2);
  assert.ok(options.every((o) => initial.some((r) => r.rowid === o.value)));
  report.checks.push(
    "real GLM query supplies two same-caption choices with actual stable IDs; other user row is absent",
  );
  const { chromium } = createRequire(
    new URL("locode-www/apps/preview/package.json", root),
  )("@playwright/test");
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const context = await browser.newContext({
    viewport: { width: 1500, height: 1050 },
  });
  await context.addInitScript(
    ({ token }) =>
      localStorage.setItem(
        "locode2_store",
        JSON.stringify({
          accessToken: token,
          user: { userCode: "Uuxbgvbt" },
          bootstrapAuth: { topUnit: "Toftxj8v", applicationId: "TestOnt01" },
        }),
      ),
    { token },
  );
  const page = await context.newPage();
  await page.goto(origin + "/#/app/TestOnt01/page/mu4w7smip6i4mi");
  await page
    .getByRole("combobox", { name: "recordIds" })
    .waitFor({ timeout: 45000 });
  await page.getByRole("combobox", { name: "recordIds" }).click();
  for (const option of options) {
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === "PUT" && r.url().endsWith(base + "/form"),
      ),
      page.getByText(option.label, { exact: true }).last().click(),
    ]);
  }
  const selected = (await req(base + "/form")).form;
  assert.deepEqual(
    [...selected.values.recordIds].sort(),
    initial.map((r) => r.rowid).sort(),
  );
  await page.reload();
  await page.getByText("共 2 项", { exact: true }).waitFor({ timeout: 45000 });
  report.checks.push(
    "published browser multi-selects real IDs, shows the count and restores both labels after reload",
  );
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
  const executed = (await response.json()).form;
  report.receipt = executed.execution;
  await checkpoint();
  assert.equal(executed.execution.result.code, 0);
  const result = executed.execution.result.data;
  assert.equal(result.affectedRows, 1);
  assert.equal(
    result.results.find((r) => r.rowid === fixture.rows[0].rowid).code,
    0,
  );
  assert.equal(
    result.results.find((r) => r.rowid === fixture.rows[1].rowid).code,
    701,
  );
  await page.getByRole("list", { name: "逐项返回结果" }).waitFor();
  assert.equal(
    await page
      .getByRole("list", { name: "逐项返回结果" })
      .getByRole("listitem")
      .count(),
    2,
  );
  const replay = (
    await req(base + "/form/submit", "POST", { revision: selected.revision })
  ).form;
  assert.deepEqual(replay.execution, executed.execution);
  let after = await api("/dde/run/" + fixture.ids.query);
  assert.equal(
    after.find((r) => r.rowid === fixture.rows[0].rowid).revision,
    1,
  );
  assert.equal(
    after.find((r) => r.rowid === fixture.rows[0].rowid).purpose,
    purpose,
  );
  assert.equal(
    after.find((r) => r.rowid === fixture.rows[1].rowid).revision,
    0,
  );
  assert.equal(
    after.find((r) => r.rowid === fixture.rows[1].rowid).purpose,
    fixture.rows[1].purpose,
  );
  report.checks.push(
    "real DDE updates one editable row and rejects the locked row; browser shows both results; receipt replay leaves revision at one",
  );
  const retry = await model(
    `根据刚才正式接口的逐项返回，只重新准备失败的那一项，成功项不要再办理；用途仍为“${purpose}”。先核对真实查询，绑定真实选择来源，然后准备新卡片，不要提交。`,
  );
  assert.deepEqual(retry.values.recordIds, [fixture.rows[1].rowid]);
  assert.equal(retry.values.purpose, purpose);
  assert.equal(retry.execution, undefined);
  await page.reload();
  await page.getByText("共 1 项", { exact: true }).waitFor({ timeout: 45000 });
  const [retryResponse] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith(base + "/form/submit"),
    ),
    page.getByRole("button", { name: /^提\s*交$/ }).click(),
  ]);
  report.retryReceipt = (await retryResponse.json()).form.execution;
  await checkpoint();
  assert.equal(report.retryReceipt.result.code, 0);
  assert.equal(report.retryReceipt.result.data.affectedRows, 0);
  assert.equal(report.retryReceipt.result.data.results.length, 1);
  assert.equal(
    report.retryReceipt.result.data.results[0].rowid,
    fixture.rows[1].rowid,
  );
  assert.equal(report.retryReceipt.result.data.results[0].code, 701);
  after = await api("/dde/run/" + fixture.ids.query);
  assert.equal(
    after.find((r) => r.rowid === fixture.rows[0].rowid).revision,
    1,
  );
  assert.equal(
    after.find((r) => r.rowid === fixture.rows[1].rowid).revision,
    0,
  );
  report.after = after;
  report.checks.push(
    "second real GLM turn prepares only the failed ID; explicit subset submission never replays the successful record",
  );
} catch (e) {
  report.errors.push(e.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (base) {
    try {
      const f = (await req(base + "/form")).form;
      if (f) await req(base + "/form", "DELETE", { revision: f.revision });
      await req(base, "DELETE");
      report.sessionDeleted = true;
    } catch (e) {
      report.errors.push("cleanup: " + e.message);
      process.exitCode = 1;
    }
  }
  await checkpoint();
  console.log(JSON.stringify(report));
}
