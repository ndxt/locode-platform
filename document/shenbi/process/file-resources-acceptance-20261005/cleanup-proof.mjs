import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const evidenceDirectory = dirname(fileURLToPath(import.meta.url));
const ledger = JSON.parse(
  await readFile(
    resolve(
      process.argv[2] ??
        resolve(evidenceDirectory, "runs/20261005082300470-5373ee3d.json"),
    ),
    "utf8",
  ),
);
const source = await readFile(
  resolve("document/model-design/process/test-ontplogy-case.md"),
  "utf8",
);
const account = source.match(
  /username[：:]\s*(codefan)\s+password[：:]\s*([^\s。；，|]+)/,
);
assert.ok(account);
let token;
const base = "http://localhost:8080/apis";
const report = {
  kind: "file_resource_cleanup_proof",
  observedAt: new Date().toISOString(),
  applicationId: ledger.environment.applicationId,
  topUnit: ledger.environment.topUnit,
  scope: ledger.scope,
  checks: [],
  originalDataMutation: false,
};
async function request(path, body) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:8080",
      ...(token ? { "x-auth-token": token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30000),
  });
  const json = await response.json();
  return {
    status: response.status,
    code: json.code,
    data: json.data,
    token: response.headers.get("x-auth-token"),
  };
}
async function check(id, action) {
  try {
    report.checks.push({ id, result: "passed", evidence: await action() });
  } catch (error) {
    report.checks.push({
      id,
      result: "failed",
      error: String(error.message).slice(0, 300),
    });
  }
}
try {
  const login = await request("/sys/auth/testLogin", {
    username: account[1],
    password: account[2],
    topUnit: ledger.environment.topUnit,
    loginSource: "cleanup-proof",
  });
  assert.equal(login.code, 0);
  token = login.token;
  assert.ok(token);
  await check("only-original-root-directory-and-file-ids-remain", async () => {
    const folders = await request(
      `/file/info/folder/${ledger.environment.applicationId}/sub`,
    );
    const files = await request(
      `/file/info/folder/${ledger.environment.applicationId}/files`,
    );
    assert.equal(folders.code, 0);
    assert.equal(files.code, 0);
    const folderIds = folders.data.map((folder) => folder.folderId).sort();
    const fileIds = files.data.map((file) => file.fileId).sort();
    assert.deepEqual(
      folderIds,
      ledger.environment.originalRootIds.folders.sort(),
    );
    assert.deepEqual(fileIds, ledger.environment.originalRootIds.files.sort());
    assert.ok(folders.data.every((folder) => folder.folderName !== ""));
    return {
      folderIds,
      fileIds,
      rootFolderCount: folderIds.length,
      rootFileCount: fileIds.length,
    };
  });
  for (const folder of ledger.created.folders) {
    await check(`created-directory-${folder.folderId}-absent`, async () => {
      const result = await request(
        `/file/info/folder/${encodeURIComponent(folder.folderId)}/sub`,
      );
      assert.ok(result.status === 404 || result.code === 404);
      return {
        folderId: folder.folderId,
        httpStatus: result.status,
        businessCode: result.code,
      };
    });
  }
  for (const file of ledger.created.files) {
    await check(`created-file-${file.fileId}-absent`, async () => {
      const result = await request(
        `/file/info/file/${encodeURIComponent(file.fileId)}`,
      );
      assert.ok(result.status === 404 || result.code === 404);
      return {
        fileId: file.fileId,
        httpStatus: result.status,
        businessCode: result.code,
      };
    });
  }
} catch (error) {
  report.fatal = String(error.message).slice(0, 300);
}
report.summary = {
  passed: report.checks.filter((item) => item.result === "passed").length,
  failed: report.checks.filter((item) => item.result === "failed").length,
  fatal: Boolean(report.fatal),
};
const reportPath = resolve(
  process.argv[3] ?? resolve(evidenceDirectory, "cleanup-proof.json"),
);
await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ reportPath, ...report.summary }));
if (report.summary.failed || report.summary.fatal) process.exitCode = 1;
