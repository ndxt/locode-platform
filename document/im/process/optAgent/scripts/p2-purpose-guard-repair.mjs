// TestOnt01 fixture repair, not a runtime allowlist. Preserve all owner/state guards.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const root = new URL("../../../../../", import.meta.url),
  origin = "http://127.0.0.1:8890",
  id = "f047ddfb0e9b";
const accounts = await readFile(
  new URL("document/model-design/process/test-ontplogy-case.md", root),
  "utf8",
);
const a = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const login = await fetch(origin + "/apis/locode/sys/auth/testLogin", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    username: a[1],
    password: a[2].trim(),
    topUnit: "Toftxj8v",
  }),
});
const token = login.headers.get("x-auth-token");
assert.ok(token);
const headers = { "content-type": "application/json", "x-auth-token": token };
async function call(path, method = "GET", body) {
  const r = await fetch(origin + "/apis/locode" + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const p = await r.json();
  assert.equal(p.code, 0, path + ": " + p.message);
  return p.data;
}
const draft = await call("/dde/info/draft/" + id);
assert.equal(draft.applicationId, "TestOnt01");
const status = (
  await call("/dde/info/publication-status?applicationId=TestOnt01")
).find((s) => s.optApiId === id);
assert.ok(status);
console.log(JSON.stringify({ status }));
const edge = draft.dataOptDescJson.edges.find(
  (e) => e.id === "ownerGate-lineCheck",
);
const condition = draft.schemaProps.gatewayEditorDocument.nodes
  .find((n) => n.id === "ownerGate")
  .config.conditions.find((c) => c.expression === edge.expression);
assert.ok(condition);
const oldPattern = String.raw`[\s\S]*\S[\s\S]*`,
  newPattern = String.raw`[\\s\\S]*\\S[\\s\\S]*`;
const before = edge.expression;
assert.ok(before.includes(oldPattern), "Unexpected guard or already repaired");
const after = before.replace(oldPattern, newPattern);
console.log(
  JSON.stringify({
    id,
    before,
    after,
    apply: process.argv.includes("--apply"),
  }),
);
if (process.argv.includes("--apply")) {
  assert.equal(
    status.draftDigest,
    status.publishedDigest,
    "Do not publish unrelated draft changes",
  );
  await writeFile(
    new URL("locode-platform-core/target/p2-purpose-guard-before.json", root),
    JSON.stringify(draft, null, 2),
  );
  edge.expression = after;
  condition.expression = after;
  await call("/dde/info/draft", "PUT", draft);
  const reread = await call("/dde/info/draft/" + id);
  assert.equal(
    reread.dataOptDescJson.edges.find((e) => e.id === edge.id).expression,
    after,
  );
  const updated = (
    await call("/dde/info/publication-status?applicationId=TestOnt01")
  ).find((s) => s.optApiId === id);
  await call("/dde/info/publish/" + id, "POST", {
    expectedDraftDigest: updated.draftDigest,
  });
  await writeFile(
    new URL("locode-platform-core/target/p2-purpose-guard-repair.json", root),
    JSON.stringify(
      { at: new Date().toISOString(), id, before, after, published: true },
      null,
      2,
    ),
  );
}
