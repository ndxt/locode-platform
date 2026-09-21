// Real TestOnt01 business acceptance. Creates one marked request through the assistant,
// submits it once, then completes its real review as UserB. Keeps the completed audit trail.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
const root = new URL("../../../../../", import.meta.url),
  origin = "http://127.0.0.1:8890";
assert.ok(
  process.argv.includes("--apply"),
  "Use --apply for real test-data writes",
);
const accounts = await readFile(
  new URL("document/model-design/process/test-ontplogy-case.md", root),
  "utf8",
);
const output = new URL(
  "locode-platform-core/target/p2-business-write-smoke.json",
  root,
);
const resume = process.argv.includes("--resume");
const report = resume
  ? JSON.parse(await readFile(output, "utf8"))
  : {
      at: new Date().toISOString(),
      marker: "P2WRITE" + randomUUID().replaceAll("-", "").slice(0, 12),
      modelTurns: 0,
      checks: [],
      errors: [],
      sessions: [],
    };
if (resume) {
  assert.equal(
    report.submitted,
    undefined,
    "Inspect an existing workflow before resuming; never automatically resubmit it",
  );
  assert.ok(report.saved?.requestId, "Cannot replay an uncertain create");
  report.previousErrors = [...(report.previousErrors ?? []), ...report.errors];
  report.errors = [];
  report.sessions = [];
  report.resumedAt = new Date().toISOString();
}
async function checkpoint() {
  await writeFile(output, JSON.stringify(report, null, 2));
}
async function login(role, userCode) {
  const a = accounts.match(
    new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, "m"),
  );
  assert.ok(a);
  const r = await fetch(origin + "/apis/locode/sys/auth/testLogin", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: a[1],
      password: a[2].trim(),
      topUnit: "Toftxj8v",
    }),
  });
  const token = r.headers.get("x-auth-token");
  assert.ok(token);
  const headers = { "content-type": "application/json", "x-auth-token": token };
  return {
    token,
    userCode,
    headers,
    async req(path, method = "GET", body) {
      const response = await fetch(origin + path, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(45000),
      });
      const payload = await response.json();
      assert.equal(response.status, 200, path + ": " + JSON.stringify(payload));
      return payload;
    },
  };
}
async function data(user, path, method = "GET", body) {
  const p = await user.req("/apis/locode" + path, method, body);
  assert.equal(p.code, 0, path + ": " + p.message);
  return p.data;
}
async function session(user) {
  const s = await user.req("/api/agent/runtime/sessions", "POST", {
    applicationId: "TestOnt01",
    modelProvider: "zhipu",
    model: "glm-5.3",
  });
  assert.ok(s.sessionId);
  report.sessions.push({ id: s.sessionId, userCode: user.userCode });
  return "/api/agent/runtime/sessions/" + s.sessionId;
}
async function form(user, base, id, values) {
  const tool = await data(
    user,
    `/dde/meta/mcp-tools/${id}?applicationId=TestOnt01&topUnit=Toftxj8v`,
  );
  return (
    await user.req(base + "/form", "POST", {
      reference: {
        optApiId: id,
        definitionDigest: tool._meta.definitionDigest,
      },
      values,
    })
  ).form;
}
async function submit(user, base, draft) {
  const completed = (
    await user.req(base + "/form/submit", "POST", { revision: draft.revision })
  ).form;
  assert.equal(
    completed.execution?.result?.code,
    0,
    JSON.stringify(completed.execution),
  );
  const repeat = (
    await user.req(base + "/form/submit", "POST", { revision: draft.revision })
  ).form;
  assert.deepEqual(repeat.execution, completed.execution);
  return completed.execution.result.data;
}
let browser;
const users = [];
try {
  const applicant = await login("A", "Urlk7ejo");
  users.push(applicant);
  const base = await session(applicant);
  if (!report.saved) {
    const values = {
      collector: report.marker,
      department: "P2真实验收",
      lines: [
        { productName: "柴油", specification: "0号", quantity: 1.25 },
        { productName: "汽油", specification: "92号", quantity: 0.5 },
      ],
    };
    await form(applicant, base, "56efbc810574", values);
    await checkpoint();
    const { chromium } = createRequire(
      new URL("locode-www/apps/preview/package.json", root),
    )("@playwright/test");
    browser = await chromium.launch({ headless: true, channel: "chrome" });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    await context.addInitScript(
      ({ token, userCode }) =>
        localStorage.setItem(
          "locode2_store",
          JSON.stringify({
            accessToken: token,
            user: { userCode },
            bootstrapAuth: { topUnit: "Toftxj8v", applicationId: "TestOnt01" },
          }),
        ),
      { token: applicant.token, userCode: applicant.userCode },
    );
    const page = await context.newPage();
    let browserSubmissions = 0;
    context.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/form/submit"))
        browserSubmissions++;
    });
    await page.goto(origin + "/#/app/TestOnt01/page/mu4w7smip6i4mi");
    await page
      .getByLabel("purpose", { exact: true })
      .waitFor({ timeout: 45000 });
    assert.equal(
      await page.getByLabel("collector", { exact: true }).count(),
      0,
    );
    assert.equal(
      await page.getByLabel("department", { exact: true }).count(),
      0,
    );
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === "PUT" &&
          r.url().endsWith(base + "/form") &&
          r.status() === 200,
      ),
      page.getByLabel("purpose", { exact: true }).fill(report.marker),
    ]);
    const prepared = (await applicant.req(base + "/form")).form;
    assert.deepEqual(prepared.values, { ...values, purpose: report.marker });
    report.checks.push(
      "real browser asks only for purpose and preserves both nested lines",
    );
    assert.equal(
      await page.getByRole("button", { name: /^提\s*交$/ }).count(),
      1,
    );
    assert.equal(
      await page.getByRole("button", { name: /^提\s*交$/ }).isEnabled(),
      true,
    );
    report.createDispatched = true;
    await checkpoint();
    const [savedResponse] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          r.url().endsWith(base + "/form/submit"),
      ),
      page.getByRole("button", { name: /^提\s*交$/ }).click(),
    ]);
    const savedForm = (await savedResponse.json()).form;
    assert.equal(savedForm.execution.result.code, 0);
    report.saved = savedForm.execution.result.data;
    assert.ok(report.saved.requestId);
    await checkpoint();
    assert.equal(browserSubmissions, 1);
    const replay = (
      await applicant.req(base + "/form/submit", "POST", {
        revision: prepared.revision,
      })
    ).form;
    assert.deepEqual(replay.execution, savedForm.execution);
    report.checks.push(
      "one browser submit creates one real request; replay returns the same receipt",
    );
    await browser.close();
    browser = undefined;
  }
  const fromDate = report.saved.requestedAt.slice(0, 10);
  const toDate = new Date(Date.parse(fromDate + "T00:00:00Z") + 86400000)
    .toISOString()
    .slice(0, 10);
  const ownRows = await data(
    applicant,
    `/dde/run/b1a109e628c7?fromDate=${fromDate}&toDate=${toDate}`,
  );
  assert.equal(
    ownRows.filter(
      (row) =>
        row.requestId === report.saved.requestId &&
        row.purpose === report.marker,
    ).length,
    1,
  );
  const submitForm = await form(applicant, base, "f047ddfb0e9b", {
    requestId: report.saved.requestId,
  });
  report.submitted = await submit(applicant, base, submitForm);
  assert.ok(report.submitted.flowInstId);
  await checkpoint();
  const stale = await form(applicant, base, "f047ddfb0e9b", {
    requestId: report.saved.requestId,
  });
  const denied = (
    await applicant.req(base + "/form/submit", "POST", {
      revision: stale.revision,
    })
  ).form;
  assert.equal(denied.execution.result.code, 701);
  assert.deepEqual(denied.values, stale.values);
  report.checks.push(
    "real workflow submit returns an instance; a new submission of pending business state is rejected and keeps inputs",
  );
  const developer = await login("D", "Uuxbgvbt");
  users.push(developer);
  const nodes = await data(
    developer,
    `/flow/manager/instance/${report.submitted.flowInstId}/nodeList`,
  );
  const active = (Array.isArray(nodes) ? nodes : nodes.objList).filter(
    (n) => n.nodeState === "N",
  );
  assert.equal(active.length, 1);
  report.nodeInstId = active[0].nodeInstId;
  await checkpoint();
  const reviewer = await login("B", "Uscubjwi");
  users.push(reviewer);
  const reviewBase = await session(reviewer);
  const review = await form(reviewer, reviewBase, "ba1315d64e57", {
    objectKey: report.saved.requestId,
    nodeInstId: report.nodeInstId,
  });
  report.reviewed = await submit(reviewer, reviewBase, review);
  await checkpoint();
  const tables = await data(
    developer,
    "/res/meta/tables/TestOnt01%3AH2?pageSize=100",
  );
  const table = tables.objList.find(
    (t) => t.tableName.toLowerCase() === "p2_purpose_request",
  );
  assert.ok(table);
  const head = await data(
    developer,
    `/res/data/${table.tableId}?requestId=${report.saved.requestId}`,
  );
  assert.equal(head.reviewState, "approved");
  assert.equal(head.purpose, report.marker);
  const instance = await data(
    developer,
    `/flow/manager/instance/${report.submitted.flowInstId}`,
  );
  assert.equal(instance.flowInst.instState, "C");
  const completed = await data(
    developer,
    `/flow/manager/instance/${report.submitted.flowInstId}/nodeList`,
  );
  const node = (Array.isArray(completed) ? completed : completed.objList).find(
    (n) => n.nodeInstId === report.nodeInstId,
  );
  assert.equal(node.nodeState, "C");
  assert.equal(node.nodeOptTag, "agree");
  assert.equal(node.userCode, reviewer.userCode);
  report.checks.push(
    "review through assistant completes the real workflow; business state, operator and node history agree",
  );
  report.finalState = "approved";
  report.retained =
    "One marked completed test request and workflow history retained as acceptance evidence; no inventory movement claimed";
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  for (const s of report.sessions) {
    const u = users.find((u) => u.userCode === s.userCode);
    if (!u) continue;
    const b = "/api/agent/runtime/sessions/" + s.id;
    try {
      const f = (await u.req(b + "/form")).form;
      if (f) await u.req(b + "/form", "DELETE", { revision: f.revision });
      await u.req(b, "DELETE");
    } catch (e) {
      report.errors.push("session cleanup: " + e.message);
      process.exitCode = 1;
    }
  }
  await checkpoint();
  console.log(JSON.stringify(report));
}
