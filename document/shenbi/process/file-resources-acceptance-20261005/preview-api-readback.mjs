import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

assert.ok(process.argv[2], "Provide the real-api fixture report");
const ledgerPath = resolve(process.argv[2]);
const ledger = JSON.parse(await readFile(ledgerPath, "utf8"));
assert.equal(ledger.kind, "file_resource_real_api_acceptance");
assert.ok(ledger.fixture?.files?.length);
const source = await readFile(
  resolve("document/model-design/process/test-ontplogy-case.md"),
  "utf8",
);
const account = source.match(
  /username[：:]\s*(codefan)\s+password[：:]\s*([^\s。；，|]+)/,
);
assert.ok(account);
let token;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const report = {
  kind: "ui_text_preview_api_readback",
  observedAt: new Date().toISOString(),
  applicationId: ledger.environment.applicationId,
  topUnit: ledger.environment.topUnit,
  runId: ledger.runId,
  checks: [],
  originalDataMutation: false,
};
async function request(base, path, body) {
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
  const bytes = Buffer.from(await response.arrayBuffer());
  const contentType = response.headers.get("Content-Type");
  let json;
  if (contentType?.includes("json")) {
    try {
      json = JSON.parse(bytes.toString("utf8"));
    } catch {
      /* Actual file content. */
    }
  }
  assert.equal(response.status, 200);
  if (json)
    assert.equal(
      json.code,
      0,
      `Existing API rejected: ${path}, code ${json.code}`,
    );
  return {
    bytes,
    data: json?.data,
    contentType,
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
  const login = await request(
    "http://localhost:8080/apis",
    "/sys/auth/testLogin",
    {
      username: account[1],
      password: account[2],
      topUnit: ledger.environment.topUnit,
      loginSource: "preview-readback",
    },
  );
  token = login.token;
  assert.ok(token);
  for (const base of [
    "http://localhost:8080/apis",
    "http://localhost:5173/apis/locode",
  ]) {
    await check(`authenticated-${new URL(base).port}`, async () => {
      const user = (await request(base, "/sys/auth/currentUser")).data;
      assert.equal(user.userCode, ledger.environment.library.ownUser);
      return { base, userCode: user.userCode };
    });
    for (const file of ledger.fixture.files) {
      await check(
        `text-preview-${new URL(base).port}-${file.fileId}`,
        async () => {
          const metadata = (
            await request(base, `/file/info/file/${file.fileId}`)
          ).data;
          assert.equal(metadata.fileId, file.fileId);
          assert.equal(metadata.libraryId, ledger.environment.applicationId);
          assert.equal(metadata.folderId, ledger.fixture.folder.folderId);
          const downloaded = await request(
            base,
            `/file/download/file/${file.fileId}`,
          );
          const preview = await request(
            base,
            `/file/download/preview/${file.fileId}`,
          );
          assert.equal(hash(downloaded.bytes), file.sha256);
          assert.equal(hash(preview.bytes), file.sha256);
          const charset = preview.contentType?.match(
            /(?:^|;)\s*charset\s*=\s*"?([^";\s]+)/i,
          )?.[1];
          assert.ok(charset);
          assert.equal(
            new TextDecoder(charset).decode(preview.bytes),
            downloaded.bytes.toString("utf8"),
          );
          return {
            base,
            fileId: file.fileId,
            folderId: metadata.folderId,
            fileName: metadata.fileName,
            byteLength: preview.bytes.length,
            sha256: hash(preview.bytes),
            contentType: preview.contentType,
            charset,
            textMatchesOriginalBytes: true,
          };
        },
      );
    }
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
  process.argv[3] ??
    resolve(dirname(ledgerPath), `${ledger.runId}-preview-readback.json`),
);
await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ reportPath, ...report.summary }));
if (report.summary.failed || report.summary.fatal) process.exitCode = 1;
