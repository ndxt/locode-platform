import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";

// Read-only checks of the published review detail API; does not publish or change roles/data.
const root = new URL("../../../", import.meta.url);
const output = new URL("locode-platform-core/target/", root);
const base = process.env.ONTOLOGY_HTTP_BASE ?? "http://127.0.0.1:8080/apis";
const apiId = process.env.ONTOLOGY_REVIEW_DETAIL_API ?? "77d4ab11d98e";
const environment = await readFile(
  new URL("document/model-design/test-ontplogy-case.md", root),
  "utf8",
);
const fixture = JSON.parse(
  await readFile(
    new URL("ontology-purpose-self-review-latest.json", output),
    "utf8",
  ),
);
const report = {
  at: new Date().toISOString(),
  apiId,
  passed: false,
  checks: [],
};
const runId = Date.now();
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
  const result = await request("/sys/auth/testLogin", "POST", {
    username: account[1],
    password: account[2].trim(),
    topUnit: "Toftxj8v",
    loginSource: "web-review-detail-acceptance",
  });
  assert.equal(result.code, 0, `Login ${role}`);
  assert.ok(token, "Missing session");
  return request;
}
function success(result) {
  assert.equal(result.http, 200);
  assert.equal(result.code, 0, result.message);
  return result.data;
}
try {
  assert.equal(
    fixture.passed,
    true,
    "Run self-review fixture successfully first",
  );
  assert.equal(fixture.ownerRestored, true, "Fixture owner must be restored");
  const admin = await login("admin");
  const draft = success(await admin("/dde/info/draft/" + apiId));
  assert.equal(draft.applicationId, "TestOnt01");
  assert.equal(draft.moduleId, "Mq37gdbdS4-vEr7jxWFGBw");
  const reviewer = await login("B"),
    applicant = await login("A"),
    outsider = await login("U");
  const requestId = fixture.requestId,
    flowInstId = fixture.flowInstId,
    nodeInstId = fixture.nodeInstId;
  assert.ok(
    requestId && flowInstId && nodeInstId,
    "Missing isolated fixture IDs",
  );
  const headPath = `/res/data/_B7-adZPSvm9Nx5CBgx0Zw?requestId=${encodeURIComponent(requestId)}`;
  const nodesPath = `/flow/manager/instance/${flowInstId}/nodeList`;
  const before = {
    head: success(await admin(headPath)),
    nodes: success(await admin(nodesPath)),
  };
  assert.equal(
    before.head.reviewState,
    "pending",
    "Fixture must still be pending",
  );
  const body = { objectKey: requestId, nodeInstId };
  const detail = success(await reviewer("/dde/run/" + apiId, "POST", body));
  assert.equal(detail.detail.requestId, requestId);
  assert.equal(detail.detail.purpose, before.head.purpose);
  assert.ok(Array.isArray(detail.lines) && detail.lines.length > 0);
  assert.ok(detail.lines.every((line) => line.requestId === requestId));
  report.checks.push({
    name: "reviewer reads own active task detail",
    passed: true,
    requestId,
    nodeInstId,
    lines: detail.lines.length,
  });
  for (const [name, caller, payload, expected] of [
    ["applicant denied", applicant, body, 403],
    ["outsider denied", outsider, body, 403],
    [
      "foreign record rejected",
      reviewer,
      { ...body, objectKey: "e53596bd665f43248f5e748372bcdddf" },
      701,
    ],
    ["missing task rejected", reviewer, { objectKey: requestId }, 701],
  ]) {
    const response = await caller("/dde/run/" + apiId, "POST", payload);
    assert.equal(response.code, expected, name);
    report.checks.push({ name, code: response.code, passed: true });
  }
  const forged = await applicant("/dde/run/" + apiId, "POST", {
    ...body,
    userCode: "Uscubjwi",
  });
  assert.equal(forged.code, 403, "Client userCode cannot change the caller");
  report.checks.push({
    name: "forged reviewer ignored",
    code: forged.code,
    passed: true,
  });
  const after = {
    head: success(await admin(headPath)),
    nodes: success(await admin(nodesPath)),
  };
  assert.deepEqual(
    after,
    before,
    "Read-only calls must not change business or task state",
  );
  report.checks.push({
    name: "business and task states unchanged",
    passed: true,
  });
  report.passed = true;
} catch (e) {
  report.error = e.message;
  process.exitCode = 1;
} finally {
  await mkdir(output, { recursive: true });
  for (const name of [
    `ontology-purpose-review-detail-${runId}.json`,
    "ontology-purpose-review-detail-latest.json",
  ])
    await writeFile(new URL(name, output), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify({
      passed: report.passed,
      checks: report.checks.length,
      error: report.error,
    }),
  );
}
