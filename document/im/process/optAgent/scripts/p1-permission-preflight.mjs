import { readFile, writeFile } from "node:fs/promises";
import { parseRuntimePolicy } from "../../../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimePolicy.ts";
import { parseRuntimeCandidates } from "../../../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeAgent.ts";
import {
  revalidateRuntimeHistory,
  resolveAuthorizedRuntimeTools,
} from "../../../../../locode-www/vendor/claude-lib/apps/web-api/src/server.ts";

// Read-only: the user changes the applicant role between prepare/revoked/restored.
// Calls the production pre-model validators directly, never a model endpoint.
const phase = process.argv[2];
if (!["prepare", "revoked", "restored"].includes(phase))
  throw new Error("Expected prepare, revoked or restored");
const root = new URL("../../../../../", import.meta.url);
const savedUrl = new URL(
  "locode-platform-core/target/p1-permission-reference.json",
  root,
);
const base = "http://127.0.0.1:8080/apis";
const app = "TestOnt01",
  tenant = "Toftxj8v",
  apiId = "fb9a0c137bda9408f5cc0a";
const accounts = await readFile(
  new URL("document/model-design/process/test-ontplogy-case.md", root),
  "utf8",
);
const match = accounts.match(/^\| A \| (UserA) \| ([^|]+) \|/m);
const login = await fetch(base + "/sys/auth/testLogin", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    username: match[1],
    password: match[2].trim(),
    topUnit: tenant,
    loginSource: "p1-permission-preflight",
  }),
});
const token = login.headers.get("x-auth-token");
if (!token || (await login.json()).code !== 0) throw new Error("Login failed");
const headers = new Headers({ "x-auth-token": token });
const get = async (path) => {
  const response = await fetch(base + path, {
    headers,
    cache: "no-store",
    redirect: "manual",
  });
  return { http: response.status, payload: await response.json() };
};
const detail = await get(
  `/dde/meta/mcp-tools/${apiId}?applicationId=${app}&topUnit=${tenant}`,
);
const report = {
  at: new Date().toISOString(),
  phase,
  applicationId: app,
  apiId,
  user: "UserA",
  modelCalls: 0,
  roleChanges: false,
  detailStatus: { http: detail.http, code: detail.payload.code },
  checks: [],
};
const check = (name, passed) => {
  report.checks.push({ name, passed: Boolean(passed) });
  if (!passed) throw new Error(name);
};
try {
  let reference;
  if (phase === "prepare") {
    check(
      "Applicant currently sees target API",
      detail.http === 200 && detail.payload.code === 0,
    );
    reference = {
      optApiId: apiId,
      definitionDigest: detail.payload.data._meta.definitionDigest,
    };
    await writeFile(savedUrl, JSON.stringify(reference));
  } else reference = JSON.parse(await readFile(savedUrl, "utf8"));
  const config = await get(`/app/info/${app}`);
  check("Read dynamic application policy", config.payload.code === 0);
  const input = {
    session: { applicationId: app, topUnit: tenant, userId: "Urlk7ejo" },
    policy: parseRuntimePolicy(config.payload.data.appSetUp.optAgent),
    requestHeaders: headers,
    tools: parseRuntimeCandidates([reference]),
    messages: [
      {
        id: "reference",
        role: "assistant",
        content: "Empty-period acceptance reference",
        createdAt: "",
        capabilityReferences: { apis: [reference], navigation: [] },
      },
      { id: "followup", role: "user", content: "Follow up", createdAt: "" },
    ],
  };
  const options = { locodeApiBaseUrl: base, fetcher: fetch };
  if (phase === "revoked") {
    check(
      "Java no longer describes revoked API",
      detail.http !== 200 || detail.payload.code !== 0,
    );
    const tools = await resolveAuthorizedRuntimeTools(input, options);
    check("Stale candidate is excluded before the model", tools.length === 0);
    let historyStatus;
    try {
      await revalidateRuntimeHistory(input, options);
    } catch (error) {
      historyStatus = error.status;
    }
    check(
      "Historical capability prevents resending old context",
      historyStatus === 409,
    );
  } else {
    check(
      "Applicant currently sees target API",
      detail.http === 200 && detail.payload.code === 0,
    );
    check(
      "Current definition is the prepared definition",
      detail.payload.data?._meta?.definitionDigest ===
        reference.definitionDigest,
    );
    check(
      "Dynamic discovery resolves the existing candidate",
      (await resolveAuthorizedRuntimeTools(input, options)).length === 1,
    );
    await revalidateRuntimeHistory(input, options);
    check("Authorized history can be reused", true);
  }
} catch (error) {
  report.failure = error.message;
  process.exitCode = 1;
}
await writeFile(
  new URL(`locode-platform-core/target/p1-permission-${phase}.json`, root),
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report, null, 2));
