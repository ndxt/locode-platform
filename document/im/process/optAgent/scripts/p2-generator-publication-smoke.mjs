// Publish only the two disposable TestOnt01 files from p2-generator-smoke.mjs.
// --apply --cleanup exercises real discovery/runtime, revokes owned grants and recycles fixtures.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
const root = new URL("../../../../../", import.meta.url);
assert.ok(
  process.argv.includes("--apply"),
  "Use --apply for authorized TestOnt01 publication",
);
const engine = process.argv[2] || "claude";
const generated = JSON.parse(
  await readFile(
    new URL(`locode-platform-core/target/p2-generated-${engine}.json`, root),
    "utf8",
  ),
);
const accounts = await readFile(
  new URL("document/model-design/process/test-ontplogy-case.md", root),
  "utf8",
);
const a = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const origin = "http://127.0.0.1:8890";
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
assert.equal(generated.files.length, 2);
assert.ok(generated.files.every((f) => ["page", "api"].includes(f.type)));
const headers = { "content-type": "application/json", "x-auth-token": token };
async function call(path, method = "GET", body, allowError = false) {
  const response = await fetch(origin + "/apis/locode" + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(45000),
  });
  const data = await response.json();
  if (!allowError) assert.equal(data.code, 0, `${path}: ${data.message}`);
  return allowError ? data : data.data;
}
const { LocodeArtifactService } = await import(
  new URL(
    "locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts",
    root,
  )
);
const service = new LocodeArtifactService({
  applicationId: "TestOnt01",
  baseUrl: origin,
  apiPrefix: "/apis/locode",
  authToken: token,
});
const validation = service.validateArtifacts(
  generated.files.map((f) => ({
    fileType: f.type,
    fileId: f.id,
    name: f.content.name,
    content: f.content,
  })),
);
assert.equal(validation.ok, true, JSON.stringify(validation.issues));
let prior;
try {
  prior = JSON.parse(
    await readFile(
      new URL(
        `locode-platform-core/target/p2-generated-${engine}-publication.json`,
        root,
      ),
      "utf8",
    ),
  );
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const ownedGrants = prior?.runId === generated.runId ? prior.grants : [];
const report = {
  engine,
  runId: generated.runId,
  at: new Date().toISOString(),
  checks: [],
  grants: ownedGrants ?? [],
  published: [],
  recycled: [],
  errors: [],
};
let browser;
try {
  const roles = await call("/sys/power/userRole/Uuxbgvbt?topUnit=Toftxj8v");
  assert.ok(roles.length);
  const roleCode = roles[0].roleCode;
  assert.ok(roleCode);
  for (const file of generated.files) {
    assert.ok(file.path.includes(generated.runId));
    const domain = file.type === "api" ? "dde" : "page";
    const draft = await call(`/${domain}/info/draft/${file.id}`);
    assert.equal(draft.applicationId, "TestOnt01");
    await call(`/${domain}/info/publish/${file.id}`, "POST");
    report.published.push(file.id);
    if (file.type === "api") {
      const before = await call(
        `/dde/meta/mcp-tools/${file.id}?applicationId=TestOnt01&topUnit=Toftxj8v`,
        "GET",
        undefined,
        true,
      );
      if (before.code !== 0) {
        await call("/sys/power/rolePower?topUnit=Toftxj8v", "POST", {
          roleCode,
          optApiId: file.id,
          powerType: "A",
        });
        report.grants.push({ roleCode, id: file.id });
      }
      const tool = await call(
        `/dde/meta/mcp-tools/${file.id}?applicationId=TestOnt01&topUnit=Toftxj8v`,
      );
      report.apiMetadata = tool;
      assert.equal(tool.inputSchema.properties.recordId.type, "string");
      assert.ok(tool.inputSchema.required.includes("recordId"));
      assert.equal(tool._meta.execution.effect, "read");
      assert.deepEqual(
        draft.extProps["x-p2-manual"],
        file.content.extProps["x-p2-manual"],
      );
      const result = await call(`/dde/run/${file.id}?recordId=P2-echo`);
      assert.deepEqual(result, { recordId: "P2-echo" });
      report.checks.push(
        "published generated API discovered and returns real DDE echo",
      );
    } else {
      const meta = await call(
        `/page/meta/entries/${file.id}?applicationId=TestOnt01`,
      );
      assert.deepEqual(meta.params, file.content.params);
      assert.deepEqual(meta.paramsSchema, file.content.paramsSchema);
      const { chromium } = createRequire(
        new URL("locode-www/apps/preview/package.json", root),
      )("@playwright/test");
      browser = await chromium.launch({ headless: true, channel: "chrome" });
      const context = await browser.newContext();
      await context.addInitScript(
        (t) =>
          localStorage.setItem(
            "locode2_store",
            JSON.stringify({
              accessToken: t,
              user: { userCode: "Uuxbgvbt" },
              bootstrapAuth: {
                topUnit: "Toftxj8v",
                applicationId: "TestOnt01",
              },
            }),
          ),
        token,
      );
      const page = await context.newPage();
      await page.goto(
        `${origin}/#/app/TestOnt01/page/${file.id}?recordId=P2-echo`,
      );
      await page
        .waitForFunction(
          () => document.body.innerText.includes("P2-echo"),
          {},
          { timeout: 10000 },
        )
        .catch(async (error) => {
          report.renderedText = (await page.locator("body").innerText()).slice(
            0,
            1500,
          );
          throw error;
        });
      await page.reload();
      await page.waitForFunction(
        () => document.body.innerText.includes("P2-echo"),
        {},
        { timeout: 45000 },
      );
      report.checks.push(
        "published generated page receives parameter and restores after reload",
      );
      await browser.close();
      browser = undefined;
    }
  }
  if (process.argv.includes("--cleanup")) {
    for (const grant of report.grants) {
      await call(
        `/sys/power/rolePower/${grant.roleCode}/A/${grant.id}`,
        "DELETE",
      );
      const denied = await call(
        `/dde/meta/mcp-tools/${grant.id}?applicationId=TestOnt01&topUnit=Toftxj8v`,
        "GET",
        undefined,
        true,
      );
      assert.equal(denied.code, 403);
    }
    report.checks.push(
      "revoked test grants disappear from authorized tool discovery",
    );
    for (const file of generated.files) {
      await call(
        `/${file.type === "api" ? "dde" : "page"}/info/recycle/${file.id}`,
        "POST",
      );
      report.recycled.push(file.id);
      if (file.type === "page") {
        const absent = await call(
          `/page/meta/entries/${file.id}?applicationId=TestOnt01`,
          "GET",
          undefined,
          true,
        );
        assert.equal(absent.code, 404);
      }
    }
  }
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  await writeFile(
    new URL(
      `locode-platform-core/target/p2-generated-${engine}-publication.json`,
      root,
    ),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify({ ...report, apiMetadata: undefined }));
}
