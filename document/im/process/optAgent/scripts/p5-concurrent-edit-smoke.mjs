// Real local HTTP/Java persistence acceptance, not a browser or model simulation.
// Creates one private TestOnt01 fixture; never submits a form or executes a business API.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../../../../../", import.meta.url);
const reportFile = new URL(
  "locode-platform-core/target/p5-concurrent-edit.json",
  root,
);
const origin = process.env.LOCODE_ACCEPTANCE_ORIGIN || "http://localhost:8890";
const { token } = JSON.parse(
  await readFile(
    process.env.LOCODE_ACCEPTANCE_AUTH_FILE ||
      new URL("locode-platform-core/target/p5-auth.json", root),
    "utf8",
  ),
);
assert.ok(token, "An existing authenticated test token is required.");
const app = "TestOnt01";
const api = "fb9a0c137bda9408f5cc0a"; // Existing read-only acceptance API, metadata only.
const runtime = "/api/agent/runtime";
const java = "/apis/locode/im/agent/conversations";
const report = {
  at: new Date().toISOString(),
  checks: [],
  modelCalls: 0,
  businessDispatches: 0,
  cleaned: false,
};
const save = () => writeFile(reportFile, JSON.stringify(report, null, 2));
async function request(path, method = "GET", body) {
  const response = await fetch(origin + path, {
    method,
    headers: { "content-type": "application/json", "x-auth-token": token },
    signal: AbortSignal.timeout(20000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, payload: await response.json() };
}
async function call(path, method, body, expected = 200) {
  const result = await request(path, method, body);
  assert.equal(
    result.status,
    expected,
    `Unexpected HTTP status: ${method || "GET"} ${path}`,
  );
  if (expected === 200 && "code" in result.payload)
    assert.equal(result.payload.code, 0);
  return result.payload;
}
async function listOriginals() {
  let cursor;
  const rows = [],
    seen = new Set();
  do {
    const page = await call(
      `${runtime}/sessions?` +
        new URLSearchParams({
          applicationId: app,
          ...(cursor ? { cursor } : {}),
        }),
    );
    rows.push(
      ...page.sessions
        .filter((row) => row.sessionId !== report.sessionId)
        .map((row) => ({ id: row.sessionId, updatedAt: row.updatedAt })),
    );
    cursor = page.nextCursor;
    if (cursor) {
      assert.ok(!seen.has(cursor));
      seen.add(cursor);
    }
  } while (cursor);
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}
const previous = await readFile(reportFile, "utf8")
  .then(JSON.parse)
  .catch(() => null);
assert.ok(
  !previous?.sessionId || previous.cleaned,
  "Clean the recorded fixture before rerunning.",
);
const original = await listOriginals();
try {
  const metadata = await call(
    `/apis/locode/dde/meta/mcp-tools/${api}?applicationId=${app}&topUnit=Toftxj8v`,
  );
  report.sessionId = (
    await call(`${runtime}/sessions`, "POST", {
      applicationId: app,
      profileId: "default",
    })
  ).sessionId;
  await save();
  const path = `${runtime}/sessions/${report.sessionId}/form`;
  const initial = (
    await call(path, "POST", {
      reference: {
        optApiId: api,
        definitionDigest: metadata.data._meta.definitionDigest,
      },
      values: { fromDate: "2099-01-01", reviewState: "all" },
    })
  ).form;
  const clients = await Promise.all([call(path), call(path)]);
  assert.equal(clients[0].form.revision, initial.revision);
  assert.equal(clients[1].form.revision, initial.revision);
  const values = ["2099-01-02", "2099-01-03"].map((toDate) => ({
    ...initial.values,
    toDate,
  }));
  const race = await Promise.all(
    values.map((value) =>
      request(path, "PUT", { revision: initial.revision, values: value }),
    ),
  );
  assert.deepEqual(race.map((result) => result.status).sort(), [200, 409]);
  const winner = race.findIndex((result) => result.status === 200);
  const persisted = (await call(path)).form;
  assert.deepEqual(persisted.values, values[winner]);
  assert.notEqual(persisted.revision, initial.revision);
  assert.equal(persisted.execution, undefined);
  await call(
    path,
    "PUT",
    { revision: initial.revision, values: values[1 - winner] },
    409,
  );
  await call(path, "DELETE", { revision: initial.revision }, 409);
  assert.deepEqual((await call(path)).form, persisted);
  report.checks.push(
    "Concurrent form saves: exactly one 200 and one 409; stale save/cancel cannot overwrite the winner.",
  );

  const oldSummary = await call(
    `${runtime}/sessions/${report.sessionId}/summary`,
  );
  const next = (
    await call(path, "PUT", {
      revision: persisted.revision,
      values: { ...persisted.values, toDate: "2099-01-04" },
    })
  ).form;
  await call(
    `${runtime}/sessions/${report.sessionId}`,
    "DELETE",
    {
      revision: oldSummary.revision,
      discardFormRevision: oldSummary.formRevision,
    },
    409,
  );
  assert.deepEqual((await call(path)).form, next);
  report.checks.push(
    "A stale management dialog cannot delete a conversation changed in another client.",
  );

  // Exercise the actual database CAS independently of the single Node process cache.
  const stored = (await call(`${java}/${report.sessionId}`)).data;
  const snapshots = ["P5 concurrent A", "P5 concurrent B"].map((title) => {
    const state = structuredClone(stored.state);
    state.session.title = title;
    return state;
  });
  const databaseRace = await Promise.all(
    snapshots.map((state) =>
      request(`${java}/${report.sessionId}`, "PUT", {
        applicationId: app,
        revision: stored.revision,
        state,
      }),
    ),
  );
  assert.ok(databaseRace.every((result) => result.status === 200));
  assert.deepEqual(
    databaseRace.map((result) => result.payload.code).sort((a, b) => a - b),
    [0, 409],
  );
  const databaseWinner = databaseRace.findIndex(
    (result) => result.payload.code === 0,
  );
  assert.equal(databaseRace[databaseWinner].payload.code, 0);
  const reloaded = (await call(`${java}/${report.sessionId}`)).data;
  assert.equal(
    reloaded.state.session.title,
    snapshots[databaseWinner].session.title,
  );
  assert.deepEqual(reloaded.state.session.formDraft.values, next.values);
  assert.equal(reloaded.state.session.formDraft.execution, undefined);
  report.checks.push(
    "Real Java/database concurrent CAS: one winner, one conflict, form values preserved without dispatch.",
  );
  assert.deepEqual(await listOriginals(), original);
  report.originalsUnchanged = true;
  report.passed = true;
} catch (error) {
  report.passed = false;
  // Assertion messages contain only protocol statuses, test values and local source locations.
  report.failure = error.message;
  throw error;
} finally {
  try {
    if (report.sessionId) {
      const summary = await call(
        `${runtime}/sessions/${report.sessionId}/summary`,
      );
      assert.equal(summary.canDelete, true);
      await call(`${runtime}/sessions/${report.sessionId}`, "DELETE", {
        revision: summary.revision,
        ...(summary.formRevision
          ? { discardFormRevision: summary.formRevision }
          : {}),
      });
      const deleted = await request(`${java}/${report.sessionId}`);
      assert.equal(deleted.status, 200);
      assert.equal(deleted.payload.code, 404);
      report.cleaned = true;
    }
  } finally {
    await save();
  }
}
console.log(
  JSON.stringify({
    passed: report.passed,
    checks: report.checks,
    cleaned: report.cleaned,
    modelCalls: report.modelCalls,
    businessDispatches: report.businessDispatches,
  }),
);
