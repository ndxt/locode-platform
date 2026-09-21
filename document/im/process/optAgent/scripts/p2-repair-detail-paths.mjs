// Targeted TestOnt01 fixture repair. Preserves the rest of the synchronized published page.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
assert.ok(process.argv.includes("--apply"));
const root = new URL("../../../../../", import.meta.url),
  pageId = "3cf50e9ebc43";
const accounts = await readFile(
  new URL("document/model-design/process/test-ontplogy-case.md", root),
  "utf8",
);
const a = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const origin = "http://127.0.0.1:8890/apis/locode";
const login = await fetch(origin + "/sys/auth/testLogin", {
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
async function api(path, method = "GET", body) {
  const r = await fetch(origin + path, {
    method,
    headers: { "content-type": "application/json", "x-auth-token": token },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await r.json();
  assert.equal(r.status, 200);
  assert.equal(payload.code, 0, payload.message);
  return payload.data;
}
const status = async () =>
  (await api("/page/info/publication-status?applicationId=TestOnt01")).find(
    (p) => p.pageId === pageId,
  );
const beforeStatus = await status();
assert.equal(
  beforeStatus.draftDigest,
  beforeStatus.publishedDigest,
  "Do not publish unrelated unpublished edits",
);
const before = await api("/page/info/draft/" + pageId);
assert.equal(before.applicationId, "TestOnt01");
const after = structuredClone(before),
  changes = [];
const pageDefinition = JSON.parse(before.pageDefinition);
const dataStructure = JSON.parse(before.dataStructure);
const fields = {
  "cell-product-name": "productName",
  "cell-specification": "specification",
  "cell-quantity": "quantity",
};
function visit(node) {
  if (!node || typeof node !== "object") return;
  if (node.component === "Form.Item" && fields[node.id]) {
    const field = fields[node.id],
      old = `{{ 'rowValues.' + record.rowKey + '.${field}' }}`;
    assert.equal(
      node.props.name,
      old,
      "Unexpected existing binding; do not overwrite",
    );
    node.props.name = ["rowValues", "{{ record.rowKey }}", field];
    changes.push({ nodeId: node.id, before: old, after: node.props.name });
  }
  if (node.component === "Table" && node.id === "lines-table") {
    const operation = node.props.columns.find(
      (column) => column.key === "operation",
    );
    assert.equal(operation.width, 80);
    operation.width = 96;
    changes.push({
      nodeId: node.id,
      field: "operation.width",
      before: 80,
      after: 96,
    });
  }
  for (const child of Object.values(node)) visit(child);
}
visit(pageDefinition);
assert.equal(changes.length, 4);
after.pageDefinition = JSON.stringify(pageDefinition);
const dir = new URL("locode-platform-core/target/p2-detail-paths/", root);
await mkdir(dir, { recursive: true });
await writeFile(new URL("before.json", dir), JSON.stringify(before, null, 2));
const document = {
  id: pageId,
  name: before.pageName,
  ...pageDefinition,
  ...dataStructure,
};
await writeFile(
  new URL("出库申请录入.page.json", dir),
  JSON.stringify(document, null, 2),
);
execFileSync(
  process.execPath,
  [
    fileURLToPath(
      new URL(
        "locode-www/skills/locode-page/scripts/validate-page-json.mjs",
        root,
      ),
    ),
    fileURLToPath(dir),
  ],
  { stdio: "inherit" },
);
assert.equal(
  (await status()).draftDigest,
  beforeStatus.draftDigest,
  "Page changed during review",
);
await api("/page/info/draft", "PUT", after);
const updated = await status();
await api("/page/info/publish/" + pageId, "POST", {
  expectedDraftDigest: updated.draftDigest,
});
const final = await status();
assert.equal(final.draftDigest, final.publishedDigest);
const published = await api("/page/info/definition/" + pageId);
assert.deepEqual(published.page, pageDefinition);
assert.deepEqual(published.structure, dataStructure);
const report = {
  at: new Date().toISOString(),
  pageId,
  changes,
  beforeStatus,
  afterStatus: final,
  validation:
    "page skill validator passed; native draft/published readback matches; dataStructure unchanged",
};
await writeFile(
  new URL("locode-platform-core/target/p2-detail-paths-repair.json", root),
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report));
