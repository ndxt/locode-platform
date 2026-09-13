import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";

// Tests published Agent-generated artifacts. Does not generate, publish or grant permissions.
// Each run keeps its business records and checkpoints, including failed attempts.
const root = new URL("../../../", import.meta.url);
const output = new URL("locode-platform-core/target/", root);
const base = process.env.ONTOLOGY_HTTP_BASE ?? "http://127.0.0.1:8080/apis";
const ids = {
  save: "56efbc810574",
  submit: "f047ddfb0e9b",
  approve: "ba1315d64e57",
  reject: "5fbf4f7d6c9d",
  flow: "de59e0c34e0e",
  table: "_B7-adZPSvm9Nx5CBgx0Zw",
};
const environment = await readFile(
  new URL("document/model-design/test-ontplogy-case.md", root),
  "utf8",
);
const report = { at: new Date().toISOString(), ids, checks: [], passed: false };
const runId = Date.now();
async function checkpoint() {
  await mkdir(output, { recursive: true });
  const body = JSON.stringify(report, null, 2);
  await writeFile(
    new URL(`ontology-purpose-approval-${runId}.json`, output),
    body,
  );
  await writeFile(
    new URL("ontology-purpose-approval-latest.json", output),
    body,
  );
}
function success(result, label) {
  assert.equal(result.http, 200, `${label}: HTTP ${result.http}`);
  assert.equal(
    result.code,
    0,
    `${label}: code ${result.code}, ${result.message ?? ""}`,
  );
  return result.data;
}
async function login(role) {
  const account =
    role === "admin"
      ? environment.match(/username：([^\s]+) password：([^\s。]+)/)
      : environment.match(
          new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, "m"),
        );
  assert.ok(account, `Missing documented ${role} account`);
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
  success(
    await request("/sys/auth/testLogin", "POST", {
      username: account[1],
      password: account[2].trim(),
      topUnit: "Toftxj8v",
      loginSource: "web-purpose-approval",
    }),
    `login ${role}`,
  );
  assert.ok(token, "Missing session");
  return request;
}
try {
  const admin = await login("admin");
  for (const id of [ids.save, ids.submit, ids.approve, ids.reject]) {
    const draft = success(
      await admin(`/dde/info/draft/${id}`),
      "read API scope",
    );
    assert.equal(draft.applicationId, "TestOnt01");
    assert.equal(draft.moduleId, "Mq37gdbdS4-vEr7jxWFGBw");
  }
  const applicant = await login("A"),
    reviewer = await login("B"),
    outsider = await login("U");
  const payload = {
    collector: "AI_TEST用途审批",
    department: "AI_TEST本体验收",
    purpose: "AI_TEST应急领用",
    lines: [{ productName: "柴油", specification: "手填0号", quantity: 2.5 }],
  };
  for (const [name, request] of [
    ["reviewer", reviewer],
    ["outsider", outsider],
  ]) {
    const denied = await request(`/dde/run/${ids.save}`, "POST", payload);
    assert.equal(denied.code, 403, `${name} must not save`);
    report.checks.push({ operation: "save-denied", name, code: denied.code });
  }
  let previousNodeId;
  for (const decision of ["approve", "reject"]) {
    const saved = success(
      await applicant(`/dde/run/${ids.save}`, "POST", payload),
      "save",
    );
    report.checks.push({
      operation: "save",
      decision,
      requestId: saved.requestId,
    });
    await checkpoint();
    const submitted = success(
      await applicant(`/dde/run/${ids.submit}`, "POST", {
        requestId: saved.requestId,
      }),
      "submit",
    );
    assert.equal(submitted.flowCode, ids.flow);
    assert.ok(submitted.flowInstId);
    report.checks.push({ operation: "submit", decision, ...submitted });
    await checkpoint();
    const repeatedSubmit = await applicant(`/dde/run/${ids.submit}`, "POST", {
      requestId: saved.requestId,
    });
    assert.equal(
      repeatedSubmit.code,
      701,
      "Pending request cannot be submitted again",
    );
    const nodes = success(
      await admin(`/flow/manager/instance/${submitted.flowInstId}/nodeList`),
      "read tasks",
    );
    const active = (Array.isArray(nodes) ? nodes : nodes.objList).filter(
      (node) => node.nodeState === "N",
    );
    assert.equal(active.length, 1, "Exactly one review task expected");
    const nodeInstId = active[0].nodeInstId;
    const body = { objectKey: saved.requestId, nodeInstId };
    const denied = await applicant(`/dde/run/${ids[decision]}`, "POST", body);
    assert.equal(
      denied.code,
      403,
      "Applicant must not have approval permission",
    );
    report.checks.push({
      operation: "applicant-review-denied",
      decision,
      code: denied.code,
    });
    if (previousNodeId) {
      const mismatch = await reviewer(`/dde/run/${ids[decision]}`, "POST", {
        ...body,
        nodeInstId: previousNodeId,
      });
      assert.equal(
        mismatch.code,
        701,
        "Foreign task must not approve this request",
      );
      report.checks.push({
        operation: "foreign-task-denied",
        code: mismatch.code,
      });
    }
    const result = success(
      await reviewer(`/dde/run/${ids[decision]}`, "POST", body),
      decision,
    );
    report.checks.push({ operation: "review", decision, nodeInstId, result });
    await checkpoint();
    const repeated = success(
      await reviewer(`/dde/run/${ids[decision]}`, "POST", body),
      "repeat review",
    );
    assert.deepEqual(
      repeated,
      result,
      "Repeated same decision must return the same result",
    );
    const head = success(
      await admin(
        `/res/data/${ids.table}?requestId=${encodeURIComponent(saved.requestId)}`,
      ),
      "read business state",
    );
    assert.equal(
      head.reviewState,
      decision === "approve" ? "approved" : "rejected",
    );
    assert.equal(head.purpose, payload.purpose);
    const instance = success(
      await admin(`/flow/manager/instance/${submitted.flowInstId}`),
      "read flow state",
    );
    assert.equal(
      instance.flowInst.instState,
      decision === "approve" ? "C" : "F",
    );
    const completedNodes = success(
      await admin(`/flow/manager/instance/${submitted.flowInstId}/nodeList`),
      "read completed task",
    );
    const completed = (
      Array.isArray(completedNodes) ? completedNodes : completedNodes.objList
    ).find((node) => node.nodeInstId === nodeInstId);
    assert.ok(completed, "Completed task missing");
    assert.equal(completed.nodeState, "C");
    assert.equal(
      completed.nodeOptTag,
      decision === "approve" ? "agree" : "reject",
    );
    assert.equal(completed.userCode, "Uscubjwi");
    report.checks.push({
      operation: "persisted-result-and-repeat",
      decision,
      nodeInstId,
      state: head.reviewState,
    });
    await checkpoint();
    previousNodeId = nodeInstId;
  }
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  await checkpoint();
  console.log(
    JSON.stringify({
      passed: report.passed,
      checks: report.checks.length,
      report:
        "locode-platform-core/target/ontology-purpose-approval-latest.json",
      error: report.error,
    }),
  );
}
