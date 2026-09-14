import { readFile, mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

// Writes only a uniquely named temporary ontology group in the authorized TestOnt01 project.
// Existing business models are neither approved nor changed. Cleanup uses the recycle API.
const root = new URL("../../../", import.meta.url);
const source = await readFile(
  new URL("document/model-design/test-ontplogy-case.md", root),
  "utf8",
);
const base = process.env.ONTOLOGY_HTTP_BASE ?? "http://127.0.0.1:8080/apis";
const report = {
  at: new Date().toISOString(),
  passed: false,
  steps: [],
  temporaryDocId: null,
  cleanup: false,
};
const check = (condition, message) => {
  if (!condition) throw new Error(message);
};
const step = (name) => {
  report.steps.push(name);
  console.log(name);
};
async function session(role) {
  const account = source.match(
    new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, "m"),
  );
  check(account, `Account ${role} unavailable`);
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
      signal: AbortSignal.timeout(90000),
    });
    if (path === "/sys/auth/testLogin")
      token = response.headers.get("x-auth-token");
    return { ...(await response.json()), http: response.status };
  }
  const login = await request("/sys/auth/testLogin", "POST", {
    username: account[1],
    password: account[2].trim(),
    topUnit: "Toftxj8v",
    loginSource: "web-ontology-p1-acceptance",
  });
  check(login.code === 0 && token, `Login ${role} failed`);
  return request;
}
let request;
try {
  request = await session("D");
  step("developer-login");
  const initial = await request("/app/workspace/TestOnt01/snapshot");
  check(initial.code === 0, "Workspace unavailable");
  let folder = initial.data.fileTree.nodes.find(
    (node) => node.type === "directory" && !node.deletedAt,
  );
  if (!folder) {
    folder = {
      id: randomUUID().replaceAll("-", ""),
      type: "directory",
      name: "P1 文件验收",
      parentId: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const createdFolder = await request(
      "/app/workspace/TestOnt01/commit",
      "POST",
      {
        operationId: randomUUID(),
        transactionId: randomUUID(),
        clientId: "ontology-p1-acceptance",
        baseRevision: initial.data.revision,
        operations: [{ kind: "metadata", nodeId: folder.id, node: folder }],
      },
    );
    check(
      createdFolder.code === 0 && createdFolder.data?.status === "committed",
      "Create test folder failed",
    );
    step("create-test-folder");
  }
  report.parentId = folder.id;
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const model = {
    $schema: "locode.business-ontology/v1",
    ontologyId: "p1Acceptance",
    displayName: "P1 文件验收临时模型",
    scope: {
      topUnit: "Toftxj8v",
      applicationId: "TestOnt01",
      moduleId: "TestOnt01_common",
    },
    version: { number: 1, baseVersion: 0, state: "draft" },
    objects: [],
    links: [],
    actions: [],
    policies: [],
    "x-ontology-group": `p1Acceptance${suffix}`,
  };
  report.group = model["x-ontology-group"];
  const payload = {
    applicationId: "TestOnt01",
    moduleId: "TestOnt01_common",
    docType: "ontology",
    docName: `P1验收-${suffix}`,
    docContent: JSON.stringify(model),
  };
  const created = await request(
    `/app/document?parentId=${encodeURIComponent(folder.id)}`,
    "POST",
    payload,
  );
  check(
    created.code === 0 && created.data?.docId,
    "Create temporary group failed",
  );
  report.temporaryDocId = created.data.docId;
  step("create-in-folder");
  const snapshot = await request("/app/workspace/TestOnt01/snapshot");
  const node = snapshot.data?.fileTree?.nodes.find(
    (item) => item.remoteId === report.temporaryDocId,
  );
  check(
    node?.fileType === "ontology" && node.parentId === folder.id,
    "File identity or folder mismatch",
  );
  const read = await request(`/app/document/${report.temporaryDocId}`);
  check(
    read.code === 0 && read.data["x-ontology-group"] === report.group,
    "Reopen mismatch",
  );
  step("read-back-and-folder-identity");
  const updated = {
    ...read.data,
    description: "P1 workspace 保存与冲突验收",
    version: { ...read.data.version },
  };
  delete updated.version.baseVersion;
  const operation = {
    kind: "upsert",
    nodeId: node.id,
    remoteId: node.remoteId,
    fileType: "ontology",
    expectedNodeRevision: node.nodeRevision,
    expectedContentRevision: node.contentRevision,
    node: { ...node, updatedAt: Date.now() },
    draft: {
      ...payload,
      docId: node.remoteId,
      docContent: JSON.stringify(updated),
    },
  };
  const command = {
    operationId: randomUUID(),
    transactionId: randomUUID(),
    clientId: "ontology-p1-acceptance",
    baseRevision: snapshot.data.revision,
    operations: [operation],
  };
  const saved = await request(
    "/app/workspace/TestOnt01/commit",
    "POST",
    command,
  );
  check(saved.code === 0 && saved.http === 200, "Workspace save failed");
  step("workspace-save");
  const reopened = await request(`/app/document/${report.temporaryDocId}`);
  check(
    reopened.code === 0 &&
      reopened.data.description === updated.description &&
      reopened.data.version.number > read.data.version.number,
    "Save/reopen mismatch",
  );
  step("saved-revision-reopen");
  const conflict = await request("/app/workspace/TestOnt01/commit", "POST", {
    ...command,
    operationId: randomUUID(),
    transactionId: randomUUID(),
  });
  check(
    conflict.http === 409 || conflict.code === 409,
    "Stale write was not rejected",
  );
  step("stale-write-rejected");
  const outsider = await session("U");
  const denied = await outsider("/app/workspace/TestOnt01/commit", "POST", {
    ...command,
    operationId: randomUUID(),
    transactionId: randomUUID(),
  });
  check(
    denied.code === 403 || denied.http === 403,
    "Non-developer write was not rejected",
  );
  step("non-developer-write-rejected");
  const final = await request(`/app/document/${report.temporaryDocId}`);
  check(
    final.code === 0 &&
      final.data.description === updated.description &&
      final.data.version.number === reopened.data.version.number,
    "Rejected writes changed model",
  );
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? error.message : "Acceptance failed";
  process.exitCode = 1;
} finally {
  if (request && report.temporaryDocId) {
    try {
      const deleted = await request(
        `/app/document/${report.temporaryDocId}`,
        "DELETE",
      );
      report.cleanup = deleted.code === 0;
    } catch {
      report.cleanup = false;
    }
    if (!report.cleanup) {
      report.passed = false;
      process.exitCode = 1;
    }
  }
  await mkdir(new URL("locode-platform-core/target/", root), {
    recursive: true,
  });
  await writeFile(
    new URL(
      "locode-platform-core/target/ontology-p1-file-acceptance.json",
      root,
    ),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report));
}
