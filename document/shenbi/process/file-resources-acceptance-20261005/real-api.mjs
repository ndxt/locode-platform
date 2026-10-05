import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { inflateRawSync } from "node:zlib";

// Run only after the operator has verified the local MySQL backend is ready.
// Optional private configuration: { baseUrl, applicationId, topUnit, credentialSource,
// actors: [{ username, topUnit?, password?, token? }], permissionExpectations? }.
// Credentials and tokens are consumed in memory and are never included in evidence.
const argumentsList = process.argv.slice(2);
const argument = (name) =>
  argumentsList.includes(name)
    ? argumentsList[argumentsList.indexOf(name) + 1]
    : undefined;
assert.ok(
  argumentsList.includes("--backend-ready"),
  "Explicit --backend-ready is required",
);
const configuration = argument("--config")
  ? JSON.parse(await readFile(resolve(argument("--config")), "utf8"))
  : {};
const baseUrl = configuration.baseUrl ?? "http://127.0.0.1:8080/apis";
assert.ok(
  ["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname),
  "Local backend only",
);
const applicationId = configuration.applicationId ?? "Uif90ce2";
const topUnit = configuration.topUnit ?? "Tydmpovh";
const runId = `${new Date().toISOString().replace(/[-:.TZ]/g, "")}-${randomUUID().slice(0, 8)}`;
const scopeName = `file-resource-acceptance-${runId}`;
const cleanupReportPath = argument("--cleanup-report");
const reportPath = resolve(
  argument("--report") ??
    cleanupReportPath ??
    `document/shenbi/process/file-resources-acceptance-20261005/runs/${runId}.json`,
);
const credentialSource = await readFile(
  resolve(
    configuration.credentialSource ??
      "document/model-design/process/test-ontplogy-case.md",
  ),
  "utf8",
);
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const encode = encodeURIComponent;
const folders = new Map();
const files = new Map();
const retainedFolders = new Set();
const retainedFiles = new Set();
const actors = [];
let owner;
let main;
let report = {
  kind: "file_resource_real_api_acceptance",
  runId,
  startedAt: new Date().toISOString(),
  environment: {
    baseUrl,
    applicationId,
    topUnit,
    storage: "existing backend file interfaces",
  },
  scope: { name: scopeName, folderId: null, originalDataMutation: false },
  model:
    "Same-name records have independent IDs; grouping is frontend presentation, not a backend version model.",
  checks: [],
  observations: [],
  created: { folders: [], files: [] },
  cleanup: [],
};
const success = (result) =>
  result.httpStatus >= 200 &&
  result.httpStatus < 300 &&
  (result.body?.code === undefined || result.body.code === 0);
const denied = (result) =>
  result.httpStatus === 403 || result.body?.code === 403;
const missing = (result) =>
  result.httpStatus === 404 || result.body?.code === 404;
const summary = (result) => ({
  httpStatus: result.httpStatus,
  businessCode: result.body?.code,
  ...(result.body?.message
    ? {
        message: /SQL|ACCESS_TOKEN|PASSWORD|SECRET/i.test(
          String(result.body.message),
        )
          ? "Backend diagnostic omitted from public evidence."
          : String(result.body.message).slice(0, 300),
      }
    : {}),
});
async function request(actor, path, options = {}) {
  const headers = { Origin: new URL(baseUrl).origin, ...options.headers };
  if (actor?.token) headers["x-auth-token"] = actor.token;
  let body = options.body;
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const response = await fetch(baseUrl + path, {
    method: options.method ?? "GET",
    headers,
    body,
    signal: AbortSignal.timeout(30000),
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  let parsed;
  if (
    response.headers.get("Content-Type")?.includes("json") ||
    bytes[0] === 123
  ) {
    try {
      parsed = JSON.parse(bytes.toString("utf8"));
    } catch {
      /* Binary content can start with {. */
    }
  }
  return {
    httpStatus: response.status,
    body: parsed,
    data: parsed?.data,
    bytes,
    token: response.headers.get("x-auth-token"),
    contentType: response.headers.get("Content-Type"),
  };
}
async function saveReport() {
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
}
async function check(id, action) {
  try {
    const evidence = await action();
    report.checks.push({ id, result: "passed", evidence });
  } catch (error) {
    report.checks.push({
      id,
      result: "failed",
      error: String(error.message).slice(0, 500),
    });
  }
  await saveReport();
}
function requireSuccess(result, operation) {
  assert.ok(
    success(result),
    `${operation}: HTTP ${result.httpStatus}, code ${result.body?.code}`,
  );
  return result.data;
}
async function listFolders(folderId, actor = owner) {
  const result = await request(
    actor,
    `/file/info/folder/${encode(folderId)}/sub`,
  );
  const data = requireSuccess(result, "list directories");
  assert.ok(Array.isArray(data), "Directory list must be an array");
  return data;
}
async function listFiles(folderId, actor = owner) {
  const result = await request(
    actor,
    `/file/info/folder/${encode(folderId)}/files`,
  );
  const data = requireSuccess(result, "list files");
  assert.ok(Array.isArray(data), "File list must be an array");
  return data;
}
function rememberFolder(record, parentFolder, name) {
  assert.ok(record?.folderId, "Created directory ID missing");
  assert.equal(
    record.libraryId,
    applicationId,
    "Created directory must belong to current library",
  );
  assert.equal(record.parentFolder, parentFolder);
  assert.ok(
    folders.has(parentFolder) ||
      (parentFolder === applicationId && name === scopeName),
  );
  const path =
    parentFolder === applicationId
      ? `/${name}`
      : `${folders.get(parentFolder).path}/${name}`;
  folders.set(record.folderId, { ...record, path });
  report.created.folders.push({
    folderId: record.folderId,
    parentFolder,
    folderName: name,
    path,
  });
  return folders.get(record.folderId);
}
async function createFolder(
  parentFolder,
  name,
  readPower = "G",
  writePower = "G",
  actor = owner,
) {
  assert.ok(
    folders.has(parentFolder) ||
      (parentFolder === applicationId && name === scopeName),
  );
  const result = await request(actor, "/file/info/folder", {
    method: "POST",
    body: { parentFolder, folderName: name, readPower, writePower },
  });
  return rememberFolder(
    requireSuccess(result, "create directory"),
    parentFolder,
    name,
  );
}
async function updateFolder(folder, changes, actor = owner) {
  assert.ok(
    folders.has(folder.folderId),
    "Only created directories can be changed",
  );
  const result = await request(actor, "/file/info/folder", {
    method: "PUT",
    body: { folderId: folder.folderId, ...changes },
  });
  const data = requireSuccess(result, "update directory");
  Object.assign(folder, data);
  return data;
}
async function metadata(fileId, actor = owner) {
  const result = await request(actor, `/file/info/file/${encode(fileId)}`);
  return requireSuccess(result, "file metadata");
}
function uploadRequest(folder, name, content, actor = owner) {
  assert.ok(
    folder.folderId === applicationId || folders.has(folder.folderId),
    "Created directory scope required",
  );
  if (folder.folderId === applicationId)
    assert.ok(name.startsWith(scopeName), "Unique root filename required");
  const query = new URLSearchParams({
    libraryId: applicationId,
    applicationId,
    topUnit,
    folderPath: folder.path === "/" ? "/" : folder.path.slice(1),
    fileName: name,
  });
  const body = new FormData();
  body.append("file", new File([content], name, { type: "text/plain" }));
  return request(actor, `/file/upload/whole?${query}`, {
    method: "POST",
    body,
  });
}
async function upload(folder, name, content, actor = owner) {
  const result = await uploadRequest(folder, name, content, actor);
  const data = requireSuccess(result, "upload");
  assert.ok(data?.fileId, "Uploaded file ID missing");
  const record = await metadata(data.fileId);
  assert.equal(record.libraryId, applicationId);
  assert.equal(record.folderId, folder.folderId);
  if (!files.has(record.fileId)) {
    files.set(record.fileId, {
      fileId: record.fileId,
      folderId: folder.folderId,
      fileName: record.fileName,
    });
    report.created.files.push({
      fileId: record.fileId,
      folderId: folder.folderId,
      fileName: record.fileName,
    });
  }
  return record;
}
async function updateFile(fileId, changes, actor = owner) {
  assert.ok(files.has(fileId), "Only created files can be changed");
  const result = await request(actor, "/file/info/file", {
    method: "PUT",
    body: { fileId, ...changes },
  });
  return requireSuccess(result, "update file");
}
async function download(fileId, expected, actor = owner, preview = false) {
  const result = await request(
    actor,
    `/file/download/${preview ? "preview" : "file"}/${encode(fileId)}`,
  );
  requireSuccess(result, "download");
  assert.equal(
    sha256(result.bytes),
    sha256(expected),
    "Downloaded content hash differs",
  );
  return {
    fileId,
    sha256: sha256(result.bytes),
    byteLength: result.bytes.length,
    contentType: result.contentType,
  };
}
async function previewText(fileId, bytes, expectedText) {
  const result = await request(
    owner,
    `/file/download/preview/${encode(fileId)}`,
  );
  requireSuccess(result, "text preview");
  assert.equal(
    sha256(result.bytes),
    sha256(bytes),
    "Preview changed original bytes",
  );
  const charset = result.contentType?.match(
    /(?:^|;)\s*charset\s*=\s*"?([^";\s]+)/i,
  )?.[1];
  assert.ok(charset, "Text preview must declare its detected charset");
  assert.equal(
    new TextDecoder(charset).decode(result.bytes),
    expectedText,
    "Declared charset does not correctly decode original text",
  );
  return {
    fileId,
    byteLength: result.bytes.length,
    sha256: sha256(result.bytes),
    contentType: result.contentType,
    charset,
    decodedTextMatches: true,
  };
}
function zipEntries(bytes) {
  const entries = [];
  // Read the central directory, so entries with streaming data descriptors work as well.
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(end >= 0, "ZIP end record missing");
  let offset = bytes.readUInt32LE(end + 16);
  const count = bytes.readUInt16LE(end + 10);
  for (let index = 0; index < count; index++) {
    assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
    const method = bytes.readUInt16LE(offset + 10);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const name = bytes
      .subarray(offset + 46, offset + 46 + nameLength)
      .toString("utf8");
    const start =
      localOffset +
      30 +
      bytes.readUInt16LE(localOffset + 26) +
      bytes.readUInt16LE(localOffset + 28);
    const compressed = bytes.subarray(start, start + compressedSize);
    const content =
      method === 0
        ? compressed
        : method === 8
          ? inflateRawSync(compressed)
          : null;
    assert.ok(content, `Unsupported ZIP method ${method}`);
    entries.push({ name, sha256: sha256(content), byteLength: content.length });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
async function loginActors() {
  const candidates =
    configuration.actors ??
    ["codefan", "UserD", "UserA", "UserB", "UserU", "UserM"].map(
      (username) => ({ username }),
    );
  for (const candidate of candidates) {
    const actor = {
      username: candidate.username,
      topUnit: candidate.topUnit ?? topUnit,
    };
    try {
      if (candidate.token) actor.token = candidate.token;
      else {
        let password = candidate.password;
        if (!password && candidate.credentialFile) {
          const privateCredential = JSON.parse(
            await readFile(resolve(candidate.credentialFile), "utf8"),
          );
          assert.equal(
            privateCredential.username,
            actor.username,
            "Private credential identity mismatch",
          );
          assert.ok(
            typeof privateCredential.password === "string" &&
              privateCredential.password,
          );
          password = privateCredential.password;
        }
        if (!password) {
          const account =
            actor.username === "codefan"
              ? credentialSource.match(
                  /username[：:]\s*(codefan)\s+password[：:]\s*([^\s。；，|]+)/,
                )
              : credentialSource.match(
                  new RegExp(
                    `^\\| [DABUMO] \\| (${actor.username}) \\| ([^|]+) \\|`,
                    "m",
                  ),
                );
          assert.ok(
            account && account[1] === actor.username,
            "Documented account missing",
          );
          password = account[2].trim();
        }
        const loggedIn = await request(null, "/sys/auth/testLogin", {
          method: "POST",
          body: {
            username: actor.username,
            password,
            topUnit: actor.topUnit,
            loginSource: "file-acceptance",
          },
        });
        requireSuccess(loggedIn, "login");
        assert.ok(loggedIn.token, "Login token missing");
        actor.token = loggedIn.token;
      }
      const current = requireSuccess(
        await request(actor, "/sys/auth/currentUser"),
        "current user",
      );
      const loginInfo = requireSuccess(
        await request(actor, "/sys/auth/loginInfo"),
        "login identity context",
      );
      assert.equal(
        loginInfo.topUnit,
        actor.topUnit,
        "Server session tenant differs from requested actor context",
      );
      actor.userCode = current.userCode;
      assert.ok(actor.userCode);
      actors.push(actor);
      report.checks.push({
        id: `login-${actor.username}`,
        result: "passed",
        evidence: {
          username: actor.username,
          userCode: actor.userCode,
          topUnit: actor.topUnit,
        },
      });
    } catch (error) {
      report.checks.push({
        id: `login-${actor.username}`,
        result: "failed",
        error: String(error.message).slice(0, 300),
      });
    }
  }
  assert.ok(
    actors.length >= 2,
    "Need owner and a non-owner authenticated actor",
  );
  let library;
  for (const actor of actors) {
    const result = await request(
      actor,
      `/file/info/library/${encode(applicationId)}`,
    );
    if (success(result)) {
      library = result.data;
      break;
    }
  }
  assert.ok(library, "Current project library unavailable");
  assert.equal(library.libraryId, applicationId);
  assert.equal(library.topUnit, topUnit);
  owner = actors.find((actor) => actor.userCode === library.ownUser);
  assert.ok(
    owner,
    "A documented session matching library.ownUser is required for safe permission restoration",
  );
  report.environment.library = {
    libraryId: library.libraryId,
    topUnit: library.topUnit,
    ownUser: library.ownUser,
    ownUnit: library.ownUnit,
    libraryType: library.libraryType,
  };
  report.environment.owner = {
    username: owner.username,
    userCode: owner.userCode,
  };
  for (const actor of actors.filter((item) => item !== owner)) {
    for (const kind of ["read", "write"]) {
      for (const permission of ["T", "W", "U"]) {
        assert.equal(
          typeof configuration.permissionExpectations?.[actor.username]?.[
            kind
          ]?.[permission],
          "boolean",
          `Explicit membership expectation required: ${actor.username} ${kind} ${permission}`,
        );
      }
    }
  }
}
function expectedPermission(actor, kind, permission) {
  if (["A", "G"].includes(permission)) return true;
  if (["O", "P"].includes(permission)) return false;
  const expected =
    configuration.permissionExpectations?.[actor.username]?.[kind]?.[
      permission
    ];
  assert.equal(
    typeof expected,
    "boolean",
    "Explicit membership expectation required",
  );
  return expected;
}
async function verifyPermissionMatrices(folder) {
  for (const readPower of ["A", "G", "T", "W", "U", "O", "P"]) {
    await check(`read-permission-${readPower}-save`, async () => {
      await updateFolder(folder, { readPower, writePower: "G" });
      const listed = (await listFolders(main.folderId)).find(
        (item) => item.folderId === folder.folderId,
      );
      assert.equal(listed.readPower, readPower);
      assert.equal(listed.writePower, "G");
      assert.ok(listed.createTime);
      return {
        folderId: folder.folderId,
        readPower: listed.readPower,
        writePower: listed.writePower,
        createTime: listed.createTime,
        lastUpdateTime: listed.lastUpdateTime ?? null,
      };
    });
    for (const actor of actors.filter((item) => item !== owner)) {
      await check(`read-${readPower}-${actor.username}`, async () => {
        const result = await request(
          actor,
          `/file/info/folder/${encode(folder.folderId)}/files`,
        );
        const expected = expectedPermission(actor, "read", readPower);
        if (expected)
          assert.ok(success(result), "Configured read access must succeed");
        else
          assert.ok(
            denied(result),
            "Configured read denial must be an explicit 403",
          );
        return {
          actor: actor.userCode,
          readPower,
          expected,
          outcome: success(result) ? "allowed" : "denied",
          ...summary(result),
        };
      });
    }
  }
  for (const writePower of ["G", "T", "W", "U", "O", "P"]) {
    await check(`write-permission-${writePower}-save`, async () => {
      await updateFolder(folder, { readPower: "G", writePower });
      const listed = (await listFolders(main.folderId)).find(
        (item) => item.folderId === folder.folderId,
      );
      assert.equal(listed.writePower, writePower);
      assert.equal(listed.readPower, "G");
      return {
        folderId: folder.folderId,
        readPower: listed.readPower,
        writePower: listed.writePower,
      };
    });
    for (const actor of actors.filter((item) => item !== owner)) {
      await check(`write-${writePower}-${actor.username}`, async () => {
        const childName = `permission-${writePower}-${actor.username}`;
        const result = await request(actor, "/file/info/folder", {
          method: "POST",
          body: {
            parentFolder: folder.folderId,
            folderName: childName,
            readPower: "G",
            writePower: "G",
          },
        });
        if (success(result))
          rememberFolder(result.data, folder.folderId, childName);
        const expected = expectedPermission(actor, "write", writePower);
        if (expected)
          assert.ok(success(result), "Configured write access must succeed");
        else
          assert.ok(
            denied(result),
            "Configured write denial must be an explicit 403",
          );
        return {
          actor: actor.userCode,
          writePower,
          expected,
          outcome: success(result) ? "allowed" : "denied",
          ...summary(result),
        };
      });
    }
  }
  await updateFolder(folder, { readPower: "G", writePower: "G" });
}
async function permissionIndependence(actor) {
  const folder = await createFolder(main.folderId, "independent-permissions");
  const content = Buffer.from(`owner-only-file-${runId}\n`);
  const file = await upload(folder, "permission.txt", content);
  assert.notEqual(
    file.fileOwner,
    actor.userCode,
    "Denial actor must not own the file",
  );
  await updateFolder(folder, { readPower: "G", writePower: "O" });
  await check("read-G-write-O-read-allowed", async () => {
    await listFiles(folder.folderId, actor);
    return download(file.fileId, content, actor);
  });
  const attempts = [
    [
      "create-child",
      () =>
        request(actor, "/file/info/folder", {
          method: "POST",
          body: {
            parentFolder: folder.folderId,
            folderName: "denied-child",
            readPower: "G",
            writePower: "G",
          },
        }),
    ],
    [
      "upload",
      () =>
        uploadRequest(
          folder,
          "denied-upload.txt",
          Buffer.from("denied"),
          actor,
        ),
    ],
    [
      "rename-file",
      () =>
        request(actor, "/file/info/file", {
          method: "PUT",
          body: { fileId: file.fileId, fileName: "denied-name.txt" },
        }),
    ],
    [
      "move-source",
      () =>
        request(actor, "/file/info/file", {
          method: "PUT",
          body: { fileId: file.fileId, folderId: main.folderId },
        }),
    ],
    [
      "delete-file",
      () =>
        request(actor, `/file/info/file/${encode(file.fileId)}`, {
          method: "DELETE",
        }),
    ],
    [
      "rename-folder",
      () =>
        request(actor, "/file/info/folder", {
          method: "PUT",
          body: { folderId: folder.folderId, folderName: "denied-folder" },
        }),
    ],
    [
      "delete-folder",
      () =>
        request(actor, `/file/info/folder/${encode(folder.folderId)}`, {
          method: "DELETE",
        }),
    ],
  ];
  for (const [name, operation] of attempts) {
    await check(`write-O-${name}-denied`, async () => {
      const result = await operation();
      if (success(result) && name === "create-child")
        rememberFolder(result.data, folder.folderId, "denied-child");
      if (success(result) && name === "upload" && result.data?.fileId) {
        files.set(result.data.fileId, {
          fileId: result.data.fileId,
          folderId: folder.folderId,
          fileName: "denied-upload.txt",
        });
        report.created.files.push(files.get(result.data.fileId));
      }
      assert.ok(
        denied(result),
        `Must be forbidden: ${JSON.stringify(summary(result))}`,
      );
      const unchanged = await metadata(file.fileId);
      assert.equal(unchanged.fileName, "permission.txt");
      return summary(result);
    });
  }
  const writable = await createFolder(main.folderId, "non-owner-writable");
  await check("non-owner-G-file-crud-and-move", async () => {
    const content = Buffer.from(`non-owner-write-${runId}`);
    const created = await upload(writable, "non-owner.txt", content, actor);
    assert.equal(created.fileOwner, actor.userCode);
    await updateFile(
      created.fileId,
      { fileName: "non-owner-renamed.txt" },
      actor,
    );
    const rejectedMove = await request(actor, "/file/info/file", {
      method: "PUT",
      body: { fileId: created.fileId, folderId: folder.folderId },
    });
    assert.ok(denied(rejectedMove), "Read-only target must reject move");
    assert.equal((await metadata(created.fileId)).folderId, writable.folderId);
    await updateFile(created.fileId, { folderId: main.folderId }, actor);
    assert.equal((await metadata(created.fileId)).folderId, main.folderId);
    await download(created.fileId, content, actor);
    requireSuccess(
      await request(actor, `/file/info/file/${encode(created.fileId)}`, {
        method: "DELETE",
      }),
      "non-owner delete",
    );
    assert.ok(
      missing(
        await request(owner, `/file/info/file/${encode(created.fileId)}`),
      ),
    );
    return {
      fileId: created.fileId,
      deniedTarget: summary(rejectedMove),
      directDelete: true,
    };
  });
  for (const readPower of ["O", "P"]) {
    await updateFolder(folder, { readPower, writePower: "G" });
    await check(`read-${readPower}-file-download-denied`, async () => {
      const result = await request(
        actor,
        `/file/download/file/${encode(file.fileId)}`,
      );
      assert.ok(
        denied(result),
        `Non-owner download must be forbidden: ${JSON.stringify(summary(result))}`,
      );
      return summary(result);
    });
  }
  await updateFolder(folder, { readPower: "O", writePower: "G" });
  await check("read-O-write-G-independent", async () => {
    const read = await request(
      actor,
      `/file/info/folder/${encode(folder.folderId)}/sub`,
    );
    assert.ok(denied(read));
    const created = await createFolder(
      folder.folderId,
      "write-without-read",
      "G",
      "G",
      actor,
    );
    return { read: summary(read), childFolderId: created.folderId };
  });
  await updateFolder(folder, { readPower: "A", writePower: "G" });
  await check("read-A-anonymous-file-download", () =>
    download(file.fileId, content, null),
  );
  await updateFolder(folder, { readPower: "G", writePower: "G" });
}
async function readActualCleanupScope() {
  assert.equal(report.scope.name, `file-resource-acceptance-${report.runId}`);
  assert.ok(report.scope.folderId && report.scope.folderId !== applicationId);
  const rootChildren = await listFolders(applicationId);
  const scopeRoot = rootChildren.find(
    (folder) => folder.folderId === report.scope.folderId,
  );
  if (!scopeRoot) {
    const missingScope = await request(
      owner,
      `/file/info/folder/${encode(report.scope.folderId)}/sub`,
    );
    assert.ok(
      missing(missingScope),
      "Scope ID exists outside the actual project root; cleanup refused",
    );
    return new Map();
  }
  assert.equal(scopeRoot.libraryId, applicationId);
  assert.equal(scopeRoot.parentFolder, applicationId);
  assert.equal(scopeRoot.folderName, report.scope.name);
  assert.equal(scopeRoot.creator, owner.userCode);
  const actualFolders = new Map([[scopeRoot.folderId, scopeRoot]]);
  const queue = [scopeRoot];
  while (queue.length) {
    const current = queue.shift();
    assert.ok(
      folders.has(current.folderId),
      "Actual scope contains an untracked directory; cleanup refused",
    );
    for (const file of await listFiles(current.folderId)) {
      assert.equal(file.libraryId, applicationId);
      assert.equal(file.folderId, current.folderId);
      assert.ok(
        files.has(file.fileId),
        "Actual scope contains an untracked file; cleanup refused",
      );
    }
    for (const child of await listFolders(current.folderId)) {
      assert.equal(child.libraryId, applicationId);
      assert.equal(child.parentFolder, current.folderId);
      assert.notEqual(child.folderId, applicationId);
      assert.ok(
        !actualFolders.has(child.folderId),
        "Actual directory tree cycle; cleanup refused",
      );
      actualFolders.set(child.folderId, child);
      queue.push(child);
    }
  }
  return actualFolders;
}
async function revalidateCleanupAncestors(folderId, actualFolders) {
  const chain = [];
  let current = actualFolders.get(folderId);
  assert.ok(
    current,
    "Directory is outside the real test subtree; cleanup refused",
  );
  while (current) {
    chain.unshift(current);
    if (current.folderId === report.scope.folderId) break;
    current = actualFolders.get(current.parentFolder);
    assert.ok(current, "Directory has an unverified parent; cleanup refused");
  }
  assert.equal(chain[0].folderId, report.scope.folderId);
  for (const folder of chain) {
    const actual = (await listFolders(folder.parentFolder)).find(
      (item) => item.folderId === folder.folderId,
    );
    assert.ok(
      actual,
      "Directory ancestor changed or vanished; cleanup refused",
    );
    assert.equal(actual.libraryId, applicationId);
    assert.equal(actual.parentFolder, folder.parentFolder);
    if (actual.folderId === report.scope.folderId) {
      assert.equal(actual.folderName, report.scope.name);
      assert.equal(actual.creator, owner.userCode);
    }
  }
}
async function cleanup() {
  if (!owner) return;
  // Resolve real membership first. JSON path strings alone never authorize deletion.
  let actualFolders;
  try {
    if (!report.scope.folderId) return;
    actualFolders = await readActualCleanupScope();
    report.cleanup.push({
      kind: "scope-validation",
      result: "passed",
      actualFolderIds: [...actualFolders.keys()],
    });
  } catch (error) {
    report.cleanup.push({
      kind: "scope-validation",
      result: "failed",
      error: String(error.message).slice(0, 300),
    });
    return;
  }
  for (const [fileId, created] of files) {
    if (retainedFiles.has(fileId)) {
      report.cleanup.push({
        kind: "file",
        id: fileId,
        result: "retained-for-ui",
      });
      continue;
    }
    try {
      const result = await request(owner, `/file/info/file/${encode(fileId)}`);
      if (missing(result)) {
        report.cleanup.push({
          kind: "file",
          id: fileId,
          result: "already-deleted",
        });
        continue;
      }
      const actual = requireSuccess(result, "cleanup file metadata");
      assert.equal(actual.libraryId, applicationId);
      if (actualFolders.has(actual.folderId))
        await revalidateCleanupAncestors(actual.folderId, actualFolders);
      else {
        assert.equal(
          actual.folderId,
          applicationId,
          "File moved outside real test scope; cleanup refused",
        );
        assert.equal(created.fileName, `${report.scope.name}-root.txt`);
        assert.equal(actual.fileName, created.fileName);
        assert.equal(actual.creator, owner.userCode);
        assert.equal(actual.fileOwner, owner.userCode);
      }
      requireSuccess(
        await request(owner, `/file/info/file/${encode(fileId)}`, {
          method: "DELETE",
        }),
        "cleanup file",
      );
      assert.ok(
        missing(await request(owner, `/file/info/file/${encode(fileId)}`)),
      );
      report.cleanup.push({ kind: "file", id: fileId, result: "deleted" });
    } catch (error) {
      report.cleanup.push({
        kind: "file",
        id: fileId,
        result: "failed",
        error: String(error.message).slice(0, 300),
      });
    }
  }
  for (const folder of [...folders.values()].reverse()) {
    if (retainedFolders.has(folder.folderId)) {
      report.cleanup.push({
        kind: "folder",
        id: folder.folderId,
        result: "retained-for-ui",
      });
      continue;
    }
    try {
      assert.ok(folder.folderId !== applicationId);
      assert.ok(folder.path.startsWith(`/${report.scope.name}`));
      if (!actualFolders.has(folder.folderId)) {
        const result = await request(
          owner,
          `/file/info/folder/${encode(folder.folderId)}/sub`,
        );
        assert.ok(
          missing(result),
          "Ledger directory is outside actual scope; cleanup refused",
        );
        report.cleanup.push({
          kind: "folder",
          id: folder.folderId,
          result: "already-deleted",
        });
        continue;
      }
      await revalidateCleanupAncestors(folder.folderId, actualFolders);
      assert.equal(
        (await listFolders(folder.folderId)).length,
        0,
        "Cleanup directory still has descendants; refusing a broad cascading delete",
      );
      assert.equal(
        (await listFiles(folder.folderId)).length,
        0,
        "Cleanup directory still has files; refusing a broad cascading delete",
      );
      requireSuccess(
        await request(owner, `/file/info/folder/${encode(folder.folderId)}`, {
          method: "DELETE",
        }),
        "cleanup directory",
      );
      assert.ok(
        missing(
          await request(
            owner,
            `/file/info/folder/${encode(folder.folderId)}/sub`,
          ),
        ),
      );
      report.cleanup.push({
        kind: "folder",
        id: folder.folderId,
        result: "deleted",
      });
    } catch (error) {
      report.cleanup.push({
        kind: "folder",
        id: folder.folderId,
        result: "failed",
        error: String(error.message).slice(0, 300),
      });
    }
  }
}
try {
  if (cleanupReportPath) {
    report = JSON.parse(await readFile(resolve(cleanupReportPath), "utf8"));
    assert.equal(report.kind, "file_resource_real_api_acceptance");
    assert.equal(report.environment.applicationId, applicationId);
    assert.equal(report.environment.topUnit, topUnit);
    assert.ok(report.scope.name.startsWith("file-resource-acceptance-"));
    report.cleanupHistory = [...(report.cleanupHistory ?? []), report.cleanup];
    report.cleanup = [];
    report.cleanupStartedAt = new Date().toISOString();
    for (const folder of report.created.folders) {
      assert.ok(folder.path.startsWith(`/${report.scope.name}`));
      assert.notEqual(folder.folderId, applicationId);
      folders.set(folder.folderId, folder);
    }
    for (const file of report.created.files) files.set(file.fileId, file);
  }
  await loginActors();
  if (!cleanupReportPath) {
    const originalRootFolders = await listFolders(applicationId);
    const originalRootFiles = await listFiles(applicationId);
    report.environment.rootCountsBefore = {
      folders: originalRootFolders.length,
      files: originalRootFiles.length,
    };
    report.environment.originalRootIds = {
      folders: originalRootFolders.map((folder) => folder.folderId),
      files: originalRootFiles.map((file) => file.fileId),
    };
    main = await createFolder(applicationId, scopeName);
    report.scope.folderId = main.folderId;
    await check("root-and-child-directory-listing", async () => {
      assert.ok(
        (await listFolders(applicationId)).some(
          (folder) => folder.folderId === main.folderId,
        ),
      );
      assert.deepEqual(await listFiles(main.folderId), []);
      return { rootFolderId: applicationId, createdFolderId: main.folderId };
    });
    const source = await createFolder(main.folderId, "source");
    const target = await createFolder(main.folderId, "target");
    const permissions = await createFolder(main.folderId, "permissions");
    const editable = await createFolder(main.folderId, "editable");
    await check("directory-name-and-permissions-update", async () => {
      await updateFolder(editable, {
        folderName: "edited-directory",
        readPower: "T",
        writePower: "W",
      });
      const actual = (await listFolders(main.folderId)).find(
        (folder) => folder.folderId === editable.folderId,
      );
      assert.equal(actual.folderName, "edited-directory");
      assert.equal(actual.readPower, "T");
      assert.equal(actual.writePower, "W");
      await updateFolder(editable, { readPower: "G", writePower: "G" });
      return {
        folderId: actual.folderId,
        folderName: actual.folderName,
        readPower: actual.readPower,
        writePower: actual.writePower,
      };
    });
    await verifyPermissionMatrices(permissions);
    const firstContent = Buffer.from(`同名独立记录甲 ${runId}\n`);
    const secondContent = Buffer.from(`同名独立记录乙 ${runId}\n`);
    const first = await upload(source, "same-name.txt", firstContent);
    const second = await upload(source, "same-name.txt", secondContent);
    await check("same-name-different-content-independent-ids", async () => {
      assert.notEqual(first.fileId, second.fileId);
      const sameName = (await listFiles(source.folderId)).filter(
        (file) => file.fileName === "same-name.txt",
      );
      assert.equal(sameName.length, 2);
      assert.ok(sameName.some((file) => file.fileId === first.fileId));
      assert.ok(sameName.some((file) => file.fileId === second.fileId));
      return {
        fileIds: [first.fileId, second.fileId],
        names: sameName.map((file) => file.fileName),
      };
    });
    await check("download-first-record-content-hash", () =>
      download(first.fileId, firstContent),
    );
    await check("download-second-record-content-hash", () =>
      download(second.fileId, secondContent),
    );
    await check("preview-specific-record-content-hash", () =>
      previewText(second.fileId, secondContent, secondContent.toString("utf8")),
    );
    const textCases = [
      {
        name: "utf8-bom-preview.txt",
        text: "带UTF-8 BOM的中文预览文本。\n原始BOM和内容字节必须保留。\n",
        bytes: Buffer.concat([
          Buffer.from([0xef, 0xbb, 0xbf]),
          Buffer.from(
            "带UTF-8 BOM的中文预览文本。\n原始BOM和内容字节必须保留。\n",
            "utf8",
          ),
        ]),
      },
      {
        name: "ascii-preview.txt",
        text: "ASCII file preview acceptance. Original bytes must not change.\n1234567890\n",
        bytes: Buffer.from(
          "ASCII file preview acceptance. Original bytes must not change.\n1234567890\n",
          "ascii",
        ),
      },
      {
        name: "gb18030-preview.txt",
        text: "这是一段用于文件资源验收的简体中文文本，编码为GB18030。包含数字123和常见标点。\n第二行内容继续使用中文，验证服务端声明的字符集能正确还原原始字节，下载不得改变内容。\n",
        bytes: Buffer.from(
          "1eLKx9K7ts7Tw9PazsS8/tfK1LTR6crVtcS88szl1tDOxM7Esb6jrLHgwuvOqkdCMTgwMzCho7D8uqzK/dfWMTIzus2zo7z7seq146GjCrXatv7Q0MTayN28zND4yrnTw9bQzsSjrNHp1qS3/s7xtsvJ+cP3tcTX1rf7vK/E3NX9yLe7udSt1K3KvNfWvdqjrM/C1Niyu7XDuMSx5MTayN2howo=",
          "base64",
        ),
      },
      {
        name: "utf8-preview.csv",
        text: "名称,数量,说明\n文件资源,123,验证原始字节与字符集\n验收文本,456,中文和ASCII混合\n",
        bytes: Buffer.from(
          "名称,数量,说明\n文件资源,123,验证原始字节与字符集\n验收文本,456,中文和ASCII混合\n",
          "utf8",
        ),
      },
    ];
    for (const textCase of textCases) {
      await check(`text-preview-${textCase.name}-bytes-charset`, async () => {
        const file = await upload(source, textCase.name, textCase.bytes);
        await download(file.fileId, textCase.bytes);
        return previewText(file.fileId, textCase.bytes, textCase.text);
      });
    }
    await check("empty-text-preview-preserves-zero-bytes", async () => {
      const content = Buffer.alloc(0);
      const file = await upload(source, "empty-preview.txt", content);
      assert.equal(file.fileSize, 0);
      await download(file.fileId, content);
      const result = await download(file.fileId, content, owner, true);
      return {
        ...result,
        charsetRequirement:
          "No characters to decode; response header recorded.",
      };
    });
    await check("image-preview-specific-record-content-hash", async () => {
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+cD2kAAAAASUVORK5CYII=",
        "base64",
      );
      const image = await upload(source, "preview-image.png", png);
      await download(image.fileId, png);
      return download(image.fileId, png, owner, true);
    });
    await check("raw-filename-whitespace-preserved", async () => {
      const content = Buffer.from(`raw-name-${runId}`);
      const file = await upload(source, " raw filename .txt ", content);
      assert.equal(file.fileName, " raw filename .txt ");
      return download(file.fileId, content);
    });
    await check("repeat-same-content-reuses-record", async () => {
      const duplicate = await upload(source, "same-name.txt", firstContent);
      assert.equal(duplicate.fileId, first.fileId);
      assert.equal(
        (await listFiles(source.folderId)).filter(
          (file) => file.fileName === "same-name.txt",
        ).length,
        2,
      );
      report.observations.push({
        name: "same-content-upload",
        rule: "Same MD5/name/library/folder/fileOwner reuses fileId.",
        fileId: duplicate.fileId,
        createTimeBefore: first.createTime,
        createTimeAfter: duplicate.createTime,
        backendVersionModel: false,
      });
      return {
        fileId: duplicate.fileId,
        createTimeBefore: first.createTime,
        createTimeAfter: duplicate.createTime,
      };
    });
    await check(
      "folder-archive-includes-both-independent-records",
      async () => {
        const result = await request(
          owner,
          `/file/download/folder/${encode(source.folderId)}`,
        );
        requireSuccess(result, "folder download");
        const entries = zipEntries(result.bytes);
        assert.ok(
          entries.some((entry) => entry.sha256 === sha256(firstContent)),
        );
        assert.ok(
          entries.some((entry) => entry.sha256 === sha256(secondContent)),
        );
        return { entries };
      },
    );
    const beforeRename = await metadata(first.fileId);
    await check("rename-single-id-preserves-other-record", async () => {
      const changed = await updateFile(first.fileId, {
        fileName: "renamed-record.txt",
      });
      assert.equal(changed.fileId, first.fileId);
      assert.equal(changed.fileName, "renamed-record.txt");
      assert.equal((await metadata(second.fileId)).fileName, "same-name.txt");
      assert.equal(changed.fileMd5, beforeRename.fileMd5);
      assert.equal(changed.createTime, beforeRename.createTime);
      return download(first.fileId, firstContent);
    });
    await check("move-single-id-within-current-library", async () => {
      const changed = await updateFile(first.fileId, {
        folderId: target.folderId,
      });
      assert.equal(changed.fileId, first.fileId);
      assert.equal(changed.folderId, target.folderId);
      assert.equal(changed.libraryId, applicationId);
      assert.equal(changed.fileMd5, beforeRename.fileMd5);
      assert.equal(changed.createTime, beforeRename.createTime);
      assert.ok(
        !(await listFiles(source.folderId)).some(
          (file) => file.fileId === first.fileId,
        ),
      );
      assert.ok(
        (await listFiles(source.folderId)).some(
          (file) => file.fileId === second.fileId,
        ),
      );
      assert.ok(
        (await listFiles(target.folderId)).some(
          (file) => file.fileId === first.fileId,
        ),
      );
      return download(first.fileId, firstContent);
    });
    const rootContent = Buffer.from(`root-file-${runId}\n`);
    const rootFile = await upload(
      { folderId: applicationId, path: "/" },
      `${scopeName}-root.txt`,
      rootContent,
    );
    await check("root-upload-and-listing", async () => {
      assert.ok(
        (await listFiles(applicationId)).some(
          (file) => file.fileId === rootFile.fileId,
        ),
      );
      await download(rootFile.fileId, rootContent);
      return { rootFileId: rootFile.fileId, folderId: rootFile.folderId };
    });
    await check("move-created-file-to-root-and-back", async () => {
      await updateFile(first.fileId, { folderId: applicationId });
      assert.ok(
        (await listFiles(applicationId)).some(
          (file) => file.fileId === first.fileId,
        ),
      );
      await updateFile(first.fileId, { folderId: target.folderId });
      return { fileId: first.fileId, restoredFolderId: target.folderId };
    });
    const nonexistent = `file-resource-missing-${randomUUID()}`;
    await check("invalid-library-id-rejected", async () => {
      const result = await request(
        owner,
        `/file/info/library/${encode(nonexistent)}`,
      );
      assert.ok(missing(result));
      return summary(result);
    });
    await check(
      "invalid-target-folder-rejected-without-changing-file",
      async () => {
        const result = await request(owner, "/file/info/file", {
          method: "PUT",
          body: { fileId: first.fileId, folderId: nonexistent },
        });
        assert.ok(missing(result));
        assert.equal((await metadata(first.fileId)).folderId, target.folderId);
        return summary(result);
      },
    );
    await permissionIndependence(actors.find((actor) => actor !== owner));
    await check("single-record-direct-deletion", async () => {
      requireSuccess(
        await request(owner, `/file/info/file/${encode(second.fileId)}`, {
          method: "DELETE",
        }),
        "delete record",
      );
      assert.ok(
        missing(
          await request(owner, `/file/info/file/${encode(second.fileId)}`),
        ),
      );
      assert.ok(
        !(await listFiles(source.folderId)).some(
          (file) => file.fileId === second.fileId,
        ),
      );
      await download(first.fileId, firstContent);
      return {
        deletedFileId: second.fileId,
        remainingFileId: first.fileId,
        softDelete: false,
      };
    });
    const subtree = await createFolder(main.folderId, "direct-delete-subtree");
    const nested = await createFolder(subtree.folderId, "nested");
    const subtreeFile = await upload(
      subtree,
      "parent.txt",
      Buffer.from(`parent-${runId}`),
    );
    const nestedFile = await upload(
      nested,
      "nested.txt",
      Buffer.from(`nested-${runId}`),
    );
    await check("directory-direct-delete-includes-descendants", async () => {
      requireSuccess(
        await request(owner, `/file/info/folder/${encode(subtree.folderId)}`, {
          method: "DELETE",
        }),
        "delete subtree",
      );
      for (const id of [subtree.folderId, nested.folderId])
        assert.ok(
          missing(await request(owner, `/file/info/folder/${encode(id)}/sub`)),
        );
      for (const id of [subtreeFile.fileId, nestedFile.fileId])
        assert.ok(
          missing(await request(owner, `/file/info/file/${encode(id)}`)),
        );
      assert.ok(
        !(await listFolders(main.folderId)).some(
          (folder) => folder.folderId === subtree.folderId,
        ),
      );
      return {
        deletedFolderIds: [subtree.folderId, nested.folderId],
        deletedFileIds: [subtreeFile.fileId, nestedFile.fileId],
        softDelete: false,
      };
    });
    report.observations.push({
      name: "project-scope-boundary",
      rule: "The global backend supports multiple libraries. Current-project-only guards belong to the real frontend host and require its UI/contract checks, not an invented server restriction.",
    });
    if (argumentsList.includes("--keep-fixture")) {
      const fixture = await createFolder(main.folderId, "ui-fixture");
      const propertiesFolder = await createFolder(
        fixture.folderId,
        "可修改属性目录",
        "T",
        "W",
      );
      const uiFirstContent = Buffer.from(`UI 同名记录甲 ${runId}\n`);
      const uiSecondContent = Buffer.from(`UI 同名记录乙 ${runId}\n`);
      const uiFirst = await upload(fixture, "同名测试.txt", uiFirstContent);
      const uiSecond = await upload(fixture, "同名测试.txt", uiSecondContent);
      for (const id of [
        main.folderId,
        fixture.folderId,
        propertiesFolder.folderId,
      ])
        retainedFolders.add(id);
      for (const id of [uiFirst.fileId, uiSecond.fileId]) retainedFiles.add(id);
      report.fixture = {
        parent: {
          folderId: main.folderId,
          folderName: scopeName,
          path: main.path,
        },
        folder: {
          folderId: fixture.folderId,
          folderName: fixture.folderName,
          path: fixture.path,
        },
        propertiesFolder: {
          folderId: propertiesFolder.folderId,
          folderName: propertiesFolder.folderName,
          path: propertiesFolder.path,
          readPower: propertiesFolder.readPower,
          writePower: propertiesFolder.writePower,
        },
        files: [uiFirst, uiSecond].map((file, index) => ({
          fileId: file.fileId,
          fileName: file.fileName,
          folderId: file.folderId,
          createTime: file.createTime,
          fileSize: file.fileSize,
          sha256: sha256(index === 0 ? uiFirstContent : uiSecondContent),
        })),
      };
    }
    report.environment.originalRootIds = {
      folders: originalRootFolders.map((folder) => folder.folderId),
      files: originalRootFiles.map((file) => file.fileId),
    };
  }
} catch (error) {
  report.fatal = String(error.message).slice(0, 500);
} finally {
  await cleanup();
  if (owner && report.environment.originalRootIds) {
    await check("original-root-records-preserved", async () => {
      const currentFolders = await listFolders(applicationId);
      const currentFiles = await listFiles(applicationId);
      for (const id of report.environment.originalRootIds.folders)
        assert.ok(currentFolders.some((folder) => folder.folderId === id));
      for (const id of report.environment.originalRootIds.files)
        assert.ok(currentFiles.some((file) => file.fileId === id));
      return {
        originalFolderIds: report.environment.originalRootIds.folders,
        originalFileIds: report.environment.originalRootIds.files,
        retainedFixture: Boolean(retainedFolders.size),
      };
    });
  }
  report.finishedAt = new Date().toISOString();
  report.summary = {
    passed: report.checks.filter((item) => item.result === "passed").length,
    failed: report.checks.filter((item) => item.result === "failed").length,
    cleanupFailed: report.cleanup.filter((item) => item.result === "failed")
      .length,
    fatal: Boolean(report.fatal),
  };
  await saveReport();
  console.log(
    JSON.stringify({ reportPath, runId: report.runId, ...report.summary }),
  );
  if (
    report.summary.failed ||
    report.summary.cleanupFailed ||
    report.summary.fatal
  )
    process.exitCode = 1;
}
