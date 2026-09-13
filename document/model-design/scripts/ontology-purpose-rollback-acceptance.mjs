import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";

// Executes an unpublished, Agent-generated fault probe. Never provisions or publishes it.
const root = new URL("../../../", import.meta.url);
const base = process.env.ONTOLOGY_HTTP_BASE ?? "http://127.0.0.1:8080/apis";
const apiId = "60a4b0599c6342388055b6888923fde3";
const report = { at: new Date().toISOString(), apiId, passed: false };
let token;
async function request(path, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: new URL(base).origin,
      ...(token ? { "x-auth-token": token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(45000),
  });
  if (path === "/sys/auth/testLogin")
    token = response.headers.get("x-auth-token");
  return { ...(await response.json()), http: response.status };
}
async function data(path) {
  const r = await request(path);
  assert.equal(r.http, 200, path);
  assert.equal(r.code, 0, path);
  return r.data;
}
async function counts() {
  return Promise.all(
    ["_B7-adZPSvm9Nx5CBgx0Zw", "yOVQt4cRSQuvM3beooBGqQ"].map(async (id) => {
      const rows = await data(`/res/data/${id}/list?pageNo=1&pageSize=1`);
      assert.ok(
        Number.isFinite(rows.pageDesc?.totalRows),
        "Missing physical database row count",
      );
      return rows.pageDesc.totalRows;
    }),
  );
}
try {
  const source = await readFile(
    new URL("document/model-design/test-ontplogy-case.md", root),
    "utf8",
  );
  const account = source.match(/username：([^\s]+) password：([^\s。]+)/);
  assert.ok(account, "Missing documented account");
  assert.equal(
    (
      await request("/sys/auth/testLogin", "POST", {
        username: account[1],
        password: account[2].trim(),
        topUnit: "Toftxj8v",
        loginSource: "web-ontology-rollback",
      })
    ).code,
    0,
  );
  assert.ok(token);
  const [original, probe] = await Promise.all([
    data("/dde/info/draft/56efbc810574"),
    data(`/dde/info/draft/${apiId}`),
  ]);
  report.probe = probe;
  assert.equal(probe.applicationId, "TestOnt01");
  assert.equal(probe.moduleId, "Mq37gdbdS4-vEr7jxWFGBw");
  assert.equal(
    probe.extProps?.transactionErrorPolicy,
    "rollbackOnError",
    "Probe lacks explicit rollback policy",
  );
  assert.equal(
    original.extProps?.transactionErrorPolicy,
    "rollbackOnError",
    "Save API lacks explicit rollback policy",
  );
  const graph = probe.dataOptDescJson;
  assert.deepEqual(
    graph.edges,
    original.dataOptDescJson.edges,
    "Fault probe changed save control flow",
  );
  assert.deepEqual(
    graph.nodes.filter((n) => n.id !== "node_end"),
    original.dataOptDescJson.nodes.filter((n) => n.id !== "node_end"),
    "Fault probe changed input or save nodes",
  );
  const end = graph.nodes.find((n) => n.id === "node_end");
  assert.equal(end.callParams.resultType, "error");
  assert.equal(end.callParams.returnData.code, 701);
  assert.equal(
    end.callParams.returnData.message,
    "P3_EXPECTED_ROLLBACK_AFTER_SAVE",
  );
  report.before = await counts();
  report.response = await request(`/dde/runDraft/${apiId}`, "POST", {
    collector: "AI_TEST回滚探针",
    department: "隔离验收",
    purpose: "AI_TEST保存后故障回滚",
    lines: [{ productName: "柴油", specification: "0号", quantity: 12.34 }],
  });
  report.after = await counts();
  assert.equal(
    report.response.code,
    701,
    "Did not reach expected post-save error",
  );
  assert.ok(
    JSON.stringify(report.response).includes("P3_EXPECTED_ROLLBACK_AFTER_SAVE"),
    "An unrelated input or transport error is not rollback evidence",
  );
  assert.deepEqual(
    report.after,
    report.before,
    "Post-save error left persisted rows",
  );
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  const directory = new URL("locode-platform-core/target/", root);
  await mkdir(directory, { recursive: true });
  const json = JSON.stringify(report, null, 2) + "\n";
  await writeFile(
    new URL(
      `ontology-purpose-rollback-${report.at.replace(/[:.]/g, "-")}.json`,
      directory,
    ),
    json,
  );
  await writeFile(
    new URL("ontology-purpose-rollback-latest.json", directory),
    json,
  );
  console.log(
    JSON.stringify({
      passed: report.passed,
      before: report.before,
      after: report.after,
      error: report.error,
    }),
  );
}
