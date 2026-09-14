import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";

// Isolated fixture: change only its owner to the authorized reviewer, assert the
// business guard (not a role denial), then restore the owner even on failure.
// No API publication, role grants or workflow definition changes.
const root = new URL("../../../", import.meta.url);
const output = new URL("locode-platform-core/target/", root);
const base = process.env.ONTOLOGY_HTTP_BASE ?? "http://127.0.0.1:8080/apis";
const environment = await readFile(
  new URL("document/model-design/test-ontplogy-case.md", root),
  "utf8",
);
const ids = {
  save: "56efbc810574",
  submit: "f047ddfb0e9b",
  approve: "ba1315d64e57",
  reject: "5fbf4f7d6c9d",
  table: "_B7-adZPSvm9Nx5CBgx0Zw",
};
const runId = Date.now();
const report = { at: new Date().toISOString(), ids, checks: [], passed: false };
async function checkpoint() {
  await mkdir(output, { recursive: true });
  const body = JSON.stringify(report, null, 2);
  await writeFile(
    new URL(`ontology-purpose-self-review-${runId}.json`, output),
    body,
  );
  await writeFile(
    new URL("ontology-purpose-self-review-latest.json", output),
    body,
  );
}
function success(r) {
  assert.equal(r.http, 200);
  assert.equal(r.code, 0, r.message);
  return r.data;
}
async function login(role) {
  const account =
    role === "admin"
      ? environment.match(/username：([^\s]+) password：([^\s。]+)/)
      : environment.match(
          new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, "m"),
        );
  assert.ok(account);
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
      loginSource: "web-purpose-self-review",
    }),
  );
  assert.ok(token);
  return request;
}
let admin,
  original,
  ownerMutationAttempted = false;
try {
  admin = await login("admin");
  for (const id of [ids.save, ids.submit, ids.approve, ids.reject]) {
    const draft = success(await admin(`/dde/info/draft/${id}`));
    assert.equal(draft.applicationId, "TestOnt01");
    assert.equal(draft.moduleId, "Mq37gdbdS4-vEr7jxWFGBw");
  }
  const applicant = await login("A"),
    reviewer = await login("B");
  const saved = success(
    await applicant(`/dde/run/${ids.save}`, "POST", {
      collector: "AI_TEST自审隔离",
      department: "AI_TEST本体验收",
      purpose: `AI_TEST自审${runId}`,
      lines: [
        { productName: "柴油", specification: "手填0号", quantity: 1.25 },
      ],
    }),
  );
  report.requestId = saved.requestId;
  await checkpoint();
  const submitted = success(
    await applicant(`/dde/run/${ids.submit}`, "POST", {
      requestId: saved.requestId,
    }),
  );
  report.flowInstId = submitted.flowInstId;
  const readHead = async () =>
    success(
      await admin(
        `/res/data/${ids.table}?requestId=${encodeURIComponent(saved.requestId)}`,
      ),
    );
  const readNodes = async () =>
    success(
      await admin(`/flow/manager/instance/${submitted.flowInstId}/nodeList`),
    );
  original = await readHead();
  assert.equal(original.applicantId, "Urlk7ejo");
  assert.equal(original.reviewState, "pending");
  const beforeNodes = await readNodes();
  const active = (
    Array.isArray(beforeNodes) ? beforeNodes : beforeNodes.objList
  ).filter((n) => n.nodeState === "N");
  assert.equal(active.length, 1);
  report.nodeInstId = active[0].nodeInstId;
  ownerMutationAttempted = true;
  success(
    await admin(`/res/data/${ids.table}`, "PUT", {
      requestId: saved.requestId,
      applicantId: "Uscubjwi",
    }),
  );
  const selfOwned = await readHead();
  assert.deepEqual(selfOwned, { ...original, applicantId: "Uscubjwi" });
  report.fixture =
    "Only this new record owner temporarily changed to UserB; existing review task retained to isolate the business self-review guard.";
  await checkpoint();
  for (const decision of ["approve", "reject"]) {
    const result = await reviewer(`/dde/run/${ids[decision]}`, "POST", {
      objectKey: saved.requestId,
      nodeInstId: report.nodeInstId,
    });
    assert.equal(result.http, 200);
    assert.equal(
      result.code,
      701,
      "Must reach business validation, not role 403",
    );
    assert.match(result.message, /禁止自审/);
    assert.deepEqual(await readHead(), selfOwned);
    assert.deepEqual(await readNodes(), beforeNodes);
    report.checks.push({
      decision,
      code: result.code,
      message: result.message,
      businessAndTaskUnchanged: true,
    });
    await checkpoint();
  }
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  if (ownerMutationAttempted && original) {
    try {
      success(
        await admin(`/res/data/${ids.table}`, "PUT", {
          requestId: report.requestId,
          applicantId: original.applicantId,
        }),
      );
      assert.deepEqual(
        success(
          await admin(
            `/res/data/${ids.table}?requestId=${encodeURIComponent(report.requestId)}`,
          ),
        ),
        original,
      );
      report.ownerRestored = true;
    } catch (error) {
      report.restoreError = String(error);
      report.passed = false;
      process.exitCode = 1;
    }
  }
  await checkpoint();
  console.log(
    JSON.stringify({
      passed: report.passed,
      ownerRestored: report.ownerRestored,
      checks: report.checks.length,
      error: report.error,
      restoreError: report.restoreError,
      report:
        "locode-platform-core/target/ontology-purpose-self-review-latest.json",
    }),
  );
}
