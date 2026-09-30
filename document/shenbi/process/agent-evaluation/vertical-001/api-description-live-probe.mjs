import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { connect } from "./backend.mjs";
import { canonicalJson } from "./contract-verification.mjs";

const outputPath = process.argv[2];
assert.ok(outputPath, "Explicit output path required");
const optApiId = "6367092985e478d8bb1ac7";
const { client } = await connect();
const hash = (value) =>
  createHash("sha256").update(canonicalJson(value)).digest("hex");
const before = await client.request(`/dde/info/draft/${optApiId}`);
assert.equal(before.applicationId, "TestOnt01");
assert.equal(before.moduleId, "9608a7606877b2452a1cdc");
assert.ok(
  (before.optDesc?.length ?? 0) <= 256,
  "Inspect an unexpected prior draft before probing",
);
const snapshot = await client.request("/app/workspace/TestOnt01/snapshot");
const node = snapshot.fileTree.nodes.find((row) => row.remoteId === optApiId);
assert.ok(node, "Known draft is missing from the manifest");
const operationId = `description-probe-${randomUUID()}`;
const command = {
  operationId,
  transactionId: operationId,
  clientId: "vertical-validation-observer",
  baseRevision: snapshot.revision,
  operations: [
    {
      kind: "upsert",
      nodeId: node.id,
      fileType: "api",
      remoteId: optApiId,
      node,
      expectedNodeRevision: node.nodeRevision,
      expectedContentRevision: node.contentRevision,
      draft: { ...before, optDesc: "x".repeat(257) },
    },
  ],
};
let rejection;
try {
  await client.request("/app/workspace/TestOnt01/commit", {
    method: "POST",
    body: command,
  });
  throw new Error(
    "Invalid description unexpectedly saved; inspect immediately",
  );
} catch (error) {
  assert.ok(error.businessCode, "Expected a native business rejection");
  const details = (error.payload?.data ?? error.payload)?.object;
  assert.equal(details?.field, "optDesc");
  assert.equal(details?.code, "WORKSPACE_ARTIFACT_VALIDATION_FAILED");
  assert.equal(details?.cause?.maxLength, 256);
  assert.equal(details?.cause?.actualLength, 257);
  rejection = {
    httpStatus: error.httpStatus,
    businessCode: error.businessCode,
    details,
  };
}
const after = await client.request(`/dde/info/draft/${optApiId}`);
assert.equal(hash(after), hash(before), "Invalid request changed the draft");
const afterSnapshot = await client.request("/app/workspace/TestOnt01/snapshot");
assert.equal(
  afterSnapshot.revision,
  snapshot.revision,
  "Invalid request changed the workspace",
);
const report = {
  caseId: "VERTICAL-API-002",
  observedAt: new Date().toISOString(),
  optApiId,
  operationId,
  workspaceRevision: snapshot.revision,
  beforeSha256: hash(before),
  afterSha256: hash(after),
  unchanged: true,
  rejection,
  boundaries: [
    "Invalid metadata request only; no business rows, publication or queue replay.",
    "Real backend loaded preflight; successful rejection does not prove old outbox recovery.",
  ],
};
await writeFile(outputPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report));
