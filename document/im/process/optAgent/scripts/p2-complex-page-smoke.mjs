// Real model -> existing published business page -> one native 21-line request.
// TestOnt01 authorization applies. Keeps the marked draft as audit evidence; no approval/inventory action.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
assert.ok(
  process.argv.includes("--apply"),
  "Use --apply for real model and business write acceptance",
);
const root = new URL("../../../../../", import.meta.url);
const output = new URL(
  "locode-platform-core/target/p2-complex-page-smoke.json",
  root,
);
let previous;
try {
  const old = JSON.parse(await readFile(output, "utf8"));
  assert.ok(
    !old.saveAttempted ||
      (process.argv.includes("--resume-unwritten") && !old.receipt),
    "Do not replay a possibly dispatched business save",
  );
  assert.ok(
    !old.sessionId || old.sessionDeleted,
    "Clean the prior conversation first",
  );
  previous = old;
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const origin = "http://127.0.0.1:8890";
const pageId = "3cf50e9ebc43",
  apiId = "56efbc810574";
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
    signal: AbortSignal.timeout(45000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  assert.equal(response.status, 200, path + ": " + JSON.stringify(result));
  if (path.startsWith("/apis/locode")) {
    assert.equal(result.code, 0, path + ": " + result.message);
    return result.data;
  }
  return result;
}
const report = {
  at: new Date().toISOString(),
  marker:
    previous?.marker ??
    "P2COMPLEX" + randomUUID().replaceAll("-", "").slice(0, 10),
  pageId,
  apiId,
  modelCalls: previous?.modelCalls ?? 0,
  previousAttempt: previous,
  checks: [],
  errors: [],
};
const checkpoint = () => writeFile(output, JSON.stringify(report, null, 2));
let base, browser;
let writes = 0;
try {
  if (previous?.saveAttempted) {
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
    }).format(new Date(previous.at));
    const next = new Date(Date.parse(date + "T00:00:00Z") + 86400000)
      .toISOString()
      .slice(0, 10);
    const records = await req(
      `/apis/locode/dde/run/b1a109e628c7?fromDate=${date}&toDate=${next}`,
    );
    assert.equal(
      records.filter(
        (row) =>
          row.purpose === report.marker || row.collector === report.marker,
      ).length,
      0,
      "A matching business record exists; never repeat the save",
    );
    report.resumeVerifiedAbsent = true;
  }
  const meta = await req(
    `/apis/locode/page/meta/entries/${pageId}?applicationId=TestOnt01`,
  );
  const contract = await req(
    `/apis/locode/dde/meta/mcp-tools/${apiId}?applicationId=TestOnt01&topUnit=Toftxj8v`,
  );
  const session = await req("/api/agent/runtime/sessions", "POST", {
    applicationId: "TestOnt01",
    modelProvider: "zhipu",
    model: "glm-5.3",
  });
  base = "/api/agent/runtime/sessions/" + session.sessionId;
  report.sessionId = session.sessionId;
  report.modelCalls++;
  await checkpoint();
  const response = await fetch(origin + base + "/messages/stream", {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(240000),
    body: JSON.stringify({
      message: `我要新增一张出库申请，需要完整录入21条不同产品明细，不能删减也不能拆成多张申请。取货人和用途均为“${report.marker}”，部门为“P2复杂明细测试”。请给我合适的办理入口，我会在页面录入全部明细后自己保存。`,
      candidates: [],
      formCandidates: [
        { optApiId: apiId, definitionDigest: contract._meta.definitionDigest },
      ],
      navigationCandidates: [{ source: "page", id: pageId }],
    }),
  });
  const transcript = await response.text();
  await writeFile(
    new URL("locode-platform-core/target/p2-complex-page-model.txt", root),
    transcript,
  );
  assert.equal(response.status, 200);
  assert.ok(!transcript.includes("event: error"));
  assert.ok(
    !transcript.includes("event: form_ready"),
    "Do not truncate or split an oversized request into cards",
  );
  assert.ok(!(await req(base + "/form")).form);
  const conversation = await req(base);
  const targets = conversation.messages.flatMap(
    (message) => message.navigation ?? [],
  );
  assert.equal(targets.length, 1);
  assert.equal(targets[0].pageId, pageId);
  assert.deepEqual(
    targets[0].params,
    {},
    "This existing page declares no input params; do not inject arbitrary form fields",
  );
  report.navigation = targets[0];
  report.assistantText = conversation.messages
    .filter((m) => m.role === "assistant")
    .map((m) => m.content)
    .join("\n");
  report.checks.push(
    "real GLM routes a 21-line request to the existing published page without a truncated card or invented page parameters",
  );
  const { chromium } = createRequire(
    new URL("locode-www/apps/preview/package.json", root),
  )("@playwright/test");
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const context = await browser.newContext({
    viewport: { width: 1400, height: 1000 },
  });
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
  // Observe actual page business writes, not model statements or mocked responses.
  context.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/dde/run/" + apiId))
      writes++;
  });
  await page.goto(origin + "/#/app/TestOnt01/page/mu4w7smip6i4mi");
  const open = page.getByRole("button", { name: "打开页面：" + meta.title });
  await open.waitFor({ timeout: 45000 });
  await page.reload();
  await open.waitFor({ timeout: 45000 });
  await open.click();
  await page.getByPlaceholder("请输入取货人").waitFor({ timeout: 45000 });
  assert.ok(page.url().includes("/page/" + pageId));
  assert.equal(writes, 0);
  await page.getByPlaceholder("请输入取货人").fill(report.marker);
  await page.getByPlaceholder("请输入领用部门").fill("P2复杂明细测试");
  await page.getByPlaceholder("请输入领用用途").fill(report.marker);
  const lines = Array.from({ length: 21 }, (_, i) => ({
    productName: `P2测试产品${i + 1}`,
    specification: `规格${i + 1}`,
    quantity: i + 1,
  }));
  for (const [i, line] of lines.entries()) {
    await page.getByRole("button", { name: /新增明细/ }).click();
    await page.getByPlaceholder("请输入产品名称").nth(i).fill(line.productName);
    await page
      .getByPlaceholder("请输入规格", { exact: true })
      .nth(i)
      .fill(line.specification);
    await page
      .getByPlaceholder("请输入数量")
      .nth(i)
      .fill(String(line.quantity));
  }
  assert.equal(await page.getByPlaceholder("请输入产品名称").count(), 21);
  await page.getByText("共 21 条", { exact: true }).waitFor();
  report.checks.push(
    "published assistant navigation survives reload; actual existing business page accepts all 21 editable rows",
  );
  report.saveAttempted = true;
  await checkpoint();
  const [savedResponse] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().includes("/dde/run/" + apiId),
    ),
    page.getByRole("button", { name: /保存申请/ }).click(),
  ]);
  report.receipt = await savedResponse.json();
  await checkpoint();
  assert.equal(report.receipt.code, 0);
  const saved = report.receipt.data;
  assert.equal(saved.p2_request_lines.length, 21);
  assert.equal(
    new Set(saved.p2_request_lines.map((line) => line.lineId)).size,
    21,
  );
  assert.equal(saved.reviewState, "draft");
  assert.equal(saved.applicantId, "Uuxbgvbt");
  assert.equal(saved.purpose, report.marker);
  for (const line of lines)
    assert.ok(
      saved.p2_request_lines.some(
        (actual) =>
          actual.productName === line.productName &&
          actual.specification === line.specification &&
          actual.quantity === line.quantity,
      ),
    );
  const today = saved.requestedAt.slice(0, 10);
  const tomorrow = new Date(Date.parse(today + "T00:00:00Z") + 86400000)
    .toISOString()
    .slice(0, 10);
  const records = await req(
    `/apis/locode/dde/run/b1a109e628c7?fromDate=${today}&toDate=${tomorrow}`,
  );
  assert.equal(
    records.filter((row) => row.requestId === saved.requestId).length,
    1,
  );
  report.businessWrites = writes;
  assert.equal(writes, 1);
  report.checks.push(
    "one native page save creates one real marked draft with 21 distinct persisted line IDs; authorized query confirms the header",
  );
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  report.businessWrites = writes;
  if (browser) await browser.close();
  if (base)
    try {
      const f = (await req(base + "/form")).form;
      if (f) await req(base + "/form", "DELETE", { revision: f.revision });
      await req(base, "DELETE");
      report.sessionDeleted = true;
    } catch (error) {
      report.errors.push("cleanup: " + error.message);
      process.exitCode = 1;
    }
  await checkpoint();
  console.log(JSON.stringify(report));
}
