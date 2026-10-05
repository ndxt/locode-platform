import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Read back the IDs created by the real browser. This never changes file data.
const evidenceDirectory = dirname(fileURLToPath(import.meta.url));
const source = await readFile(
  resolve("document/model-design/process/test-ontplogy-case.md"),
  "utf8",
);
const account = source.match(
  /username[：:]\s*(codefan)\s+password[：:]\s*([^\s。；，|]+)/,
);
assert.ok(account);
const applicationId = "Uif90ce2";
const topUnit = "Tydmpovh";
const uiFixtureReport = JSON.parse(
  await readFile(
    resolve(evidenceDirectory, "runs/20261005082300470-5373ee3d.json"),
    "utf8",
  ),
);
const propertiesFolderId = "i_4VYSNjTqavME_O4IZiuw";
const folderId = "FHJhdpEUROCBUzMj-tGxyg";
const fileId = "2adc71205ae54d3397152f4745629397";
const expectedHash =
  "b7977047c703866b8b5b2ed3fa4aeadef27642ea1e36e3c65cab46c011f65e30";
let token;
const report = {
  kind: "real_browser_upload_api_readback",
  observedAt: new Date().toISOString(),
  applicationId,
  topUnit,
  fileId,
  folderId,
  checks: [],
  originalDataMutation: false,
};
async function request(base, path, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:8080",
      ...(token ? { "x-auth-token": token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30000),
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  let json;
  if (response.headers.get("Content-Type")?.includes("json")) {
    try {
      json = JSON.parse(bytes.toString("utf8"));
    } catch {
      /* Binary download. */
    }
  }
  assert.equal(response.status, 200);
  if (json)
    assert.equal(
      json.code,
      0,
      `Readback API rejected: ${path}, code ${json.code}`,
    );
  return {
    data: json?.data,
    bytes,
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
  const backend = "http://localhost:8080/apis";
  const login = await request(backend, "/sys/auth/testLogin", "POST", {
    username: account[1],
    password: account[2],
    topUnit,
    loginSource: "ui-api-readback",
  });
  token = login.token;
  assert.ok(token);
  for (const base of [backend, "http://localhost:5173/apis/locode"]) {
    await check(`authenticated-${new URL(base).port}`, async () => {
      const user = (await request(base, "/sys/auth/currentUser")).data;
      assert.equal(user.userCode, "Up2s66wx");
      const library = (
        await request(base, `/file/info/library/${applicationId}`)
      ).data;
      assert.equal(library.libraryId, applicationId);
      assert.equal(library.topUnit, topUnit);
      return {
        base,
        userCode: user.userCode,
        libraryId: library.libraryId,
        topUnit: library.topUnit,
      };
    });
  }
  await check("browser-edited-directory-properties", async () => {
    const siblings = (
      await request(
        backend,
        `/file/info/folder/${uiFixtureReport.fixture.folder.folderId}/sub`,
      )
    ).data;
    const actual = siblings.find(
      (folder) => folder.folderId === propertiesFolderId,
    );
    assert.ok(actual);
    assert.equal(actual.libraryId, applicationId);
    assert.equal(actual.folderName, "UI验收已改名目录");
    assert.equal(actual.readPower, "W");
    assert.equal(actual.writePower, "O");
    return {
      folderId: actual.folderId,
      folderName: actual.folderName,
      libraryId: actual.libraryId,
      parentFolder: actual.parentFolder,
      readPower: actual.readPower,
      writePower: actual.writePower,
      createTime: actual.createTime,
      lastUpdateTime: actual.lastUpdateTime,
    };
  });
  await check("browser-file-rename-move-metadata", async () => {
    const file = (await request(backend, `/file/info/file/${fileId}`)).data;
    assert.equal(file.fileId, fileId);
    assert.equal(file.folderId, folderId);
    assert.equal(file.libraryId, applicationId);
    assert.equal(file.applicationId, applicationId);
    assert.equal(file.topUnit, topUnit);
    assert.equal(file.fileName, "浏览器验收已改名.txt");
    assert.equal(file.fileSize, 85);
    assert.equal(file.fileOwner, "Up2s66wx");
    return {
      fileId: file.fileId,
      folderId: file.folderId,
      libraryId: file.libraryId,
      applicationId: file.applicationId,
      topUnit: file.topUnit,
      fileName: file.fileName,
      fileSize: file.fileSize,
      createTime: file.createTime,
      lastUpdateTime: file.lastUpdateTime ?? null,
    };
  });
  await check("browser-upload-target-listing", async () => {
    const rows = (await request(backend, `/file/info/folder/${folderId}/files`))
      .data;
    assert.equal(rows.filter((file) => file.fileId === fileId).length, 1);
    const originalRows = (
      await request(backend, `/file/info/folder/${propertiesFolderId}/files`)
    ).data;
    assert.ok(originalRows.every((file) => file.fileId !== fileId));
    return {
      folderId,
      matchingFileIds: rows
        .filter((file) => file.fileId === fileId)
        .map((file) => file.fileId),
      originalFolderId: propertiesFolderId,
      originalFolderContainsFile: false,
    };
  });
  await check("browser-upload-backend-and-proxy-content-hash", async () => {
    const evidence = [];
    for (const base of [backend, "http://localhost:5173/apis/locode"]) {
      const result = await request(base, `/file/download/file/${fileId}`);
      const hash = createHash("sha256").update(result.bytes).digest("hex");
      assert.equal(hash, expectedHash);
      assert.equal(result.bytes.length, 85);
      evidence.push({
        base,
        fileId,
        sha256: hash,
        byteLength: result.bytes.length,
      });
    }
    return evidence;
  });
  await check("browser-original-upload-operation-history", async () => {
    const query = new URLSearchParams({
      topUnit,
      startPos: "1",
      maxSize: "20",
      optTag: fileId,
      optMethod: "upload",
    });
    const logs = (await request(backend, `/sys/log/query/file?${query}`)).data;
    const log = logs.find(
      (item) => item.optTag === fileId && item.optMethod === "upload",
    );
    assert.ok(log, "Existing upload operation log missing");
    const upload = JSON.parse(log.newValue);
    assert.equal(upload.fileId, fileId);
    assert.equal(upload.folderId, propertiesFolderId);
    assert.equal(upload.libraryId, applicationId);
    assert.equal(upload.applicationId, applicationId);
    assert.equal(upload.topUnit, topUnit);
    assert.equal(upload.fileSize, 85);
    assert.equal(upload.fileName, "浏览器上传验收.txt");
    assert.equal(
      upload.folderPath,
      `${uiFixtureReport.fixture.folder.path.slice(1)}/UI验收已改名目录`,
    );
    const current = (await request(backend, `/file/info/file/${fileId}`)).data;
    assert.equal(current.fileMd5, upload.fileMd5);
    return {
      logId: log.logId,
      fileId,
      uploadedAt: upload.createTime,
      originalFolderId: upload.folderId,
      originalFolderPath: upload.folderPath,
      originalFileName: upload.fileName,
      fileSize: upload.fileSize,
      libraryId: upload.libraryId,
      currentFolderId: current.folderId,
      currentFileName: current.fileName,
      sameContentMd5: upload.fileMd5,
    };
  });
  await check(
    "same-name-two-independent-records-restored-after-single-id-rename",
    async () => {
      const rows = (
        await request(backend, `/file/info/folder/${folderId}/files`)
      ).data;
      const sameName = rows.filter((file) => file.fileName === "同名测试.txt");
      const expected = uiFixtureReport.fixture.files
        .map((file) => file.fileId)
        .sort();
      assert.deepEqual(sameName.map((file) => file.fileId).sort(), expected);
      return {
        fileName: "同名测试.txt",
        fileIds: expected,
        recordCount: sameName.length,
        backendVersionModel: false,
      };
    },
  );
  await check(
    "browser-created-directory-independent-O-O-permissions",
    async () => {
      const rows = (await request(backend, `/file/info/folder/${folderId}/sub`))
        .data;
      const created = rows.find((folder) => folder.folderName === "UI新建目录");
      assert.ok(created);
      assert.equal(created.libraryId, applicationId);
      assert.equal(created.parentFolder, folderId);
      assert.equal(created.creator, "Up2s66wx");
      assert.equal(created.readPower, "O");
      assert.equal(created.writePower, "O");
      return {
        folderId: created.folderId,
        folderName: created.folderName,
        parentFolder: created.parentFolder,
        libraryId: created.libraryId,
        readPower: created.readPower,
        writePower: created.writePower,
        createTime: created.createTime,
      };
    },
  );
  await check("root-preserved-and-no-empty-directory-path", async () => {
    const root = (
      await request(backend, `/file/info/folder/${applicationId}/sub`)
    ).data;
    const rootFiles = (
      await request(backend, `/file/info/folder/${applicationId}/files`)
    ).data;
    const expectedRootIds = [
      ...uiFixtureReport.environment.originalRootIds.folders,
      uiFixtureReport.fixture.parent.folderId,
    ].sort();
    assert.deepEqual(
      root.map((folder) => folder.folderId).sort(),
      expectedRootIds,
    );
    assert.deepEqual(
      rootFiles.map((file) => file.fileId).sort(),
      uiFixtureReport.environment.originalRootIds.files.sort(),
    );
    const directories = [];
    for (const id of [
      applicationId,
      uiFixtureReport.fixture.parent.folderId,
      uiFixtureReport.fixture.folder.folderId,
      propertiesFolderId,
    ]) {
      const children = (await request(backend, `/file/info/folder/${id}/sub`))
        .data;
      assert.ok(
        children.every(
          (folder) =>
            folder.folderName !== "" && folder.libraryId === applicationId,
        ),
      );
      directories.push({
        parentFolder: id,
        children: children.map((folder) => ({
          folderId: folder.folderId,
          folderName: folder.folderName,
        })),
      });
    }
    return {
      rootFolderIds: root.map((folder) => folder.folderId),
      rootFileIds: rootFiles.map((file) => file.fileId),
      directories,
    };
  });
} catch (error) {
  report.fatal = String(error.message).slice(0, 300);
}
report.summary = {
  passed: report.checks.filter((check) => check.result === "passed").length,
  failed: report.checks.filter((check) => check.result === "failed").length,
  fatal: Boolean(report.fatal),
};
const reportPath = resolve(evidenceDirectory, "ui-api-readback.json");
await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ reportPath, ...report.summary }));
if (report.summary.failed || report.summary.fatal) process.exitCode = 1;
