import { acceptanceAccount } from "./ontology-test-config.mjs";
import fs from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../../../../", import.meta.url));
const base = process.env.ONTOLOGY_HTTP_BASE || "http://127.0.0.1:8080/apis";
const [, username, password] = acceptanceAccount("admin");
if (!username || !password)
  throw new Error("Missing documented test login fields");
const report = { base, username, checks: [] };
let token;
async function request(path, method = "GET", body, authenticated = true) {
  const started = Date.now();
  console.error("[HTTP] " + method + " " + path);
  const headers = {
    Accept: "application/json",
    Origin: "http://localhost:8080",
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (authenticated && token) headers["x-auth-token"] = token;
  const res = await fetch(base + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(300000),
  });
  const text = await res.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { message: "Non-JSON response", length: text.length };
  }
  console.error(
    "[HTTP] status=" + res.status + " elapsedMs=" + (Date.now() - started),
  );
  return { res, payload };
}
try {
  const login = await request(
    "/sys/auth/testLogin",
    "POST",
    {
      username,
      password,
      loginSource: "web-ontology-integration",
      topUnit: "Txuy9xgj",
    },
    false,
  );
  token = login.res.headers.get("x-auth-token");
  report.checks.push({
    name: "real-test-login",
    http: login.res.status,
    code: login.payload.code,
    hasSession: !!token,
    responseKeys: Object.keys(login.payload),
  });
  if (!token) {
    console.log(JSON.stringify(report));
    process.exitCode = 1;
  } else {
    const app = "P5r46zx8",
      module = "P5r46zx8_7jFPWQVQThagZUqYdhB9Sg";
    const pkg = `${root}/locode-www/vendor/claude-lib/packages/locode-mcp`;
    const require = createRequire(`${pkg}/package.json`);
    const { ontologySchema } = require("@shenbi/schema/ontology");
    const { LocodeArtifactService } = await import(
      pathToFileURL(`${pkg}/dist/artifactService.js`).href
    );
    const checker = new LocodeArtifactService({
      applicationId: app,
      baseUrl: new URL(base).origin,
      apiPrefix: new URL(base).pathname,
      authToken: token,
    });
    let publishedStorageId, scopeVersion, scopeSourceHash;
    report.checks.push({
      name: "ontology-shared-contract",
      origin: "shared-typescript",
      hasContract:
        !!ontologySchema.$id &&
        ["objectType", "actionType", "functionDef", "policy"].every(
          (key) => !!ontologySchema.$defs?.[key],
        ),
    });

    {
      const scope = await request(
        `/app/ontology/context/scope/${app}/${module}`,
      );
      const current = scope.payload.data?.ontologies?.[0];
      publishedStorageId = current?.ontologyId;
      scopeVersion = current?.version;
      scopeSourceHash = current?.sourceVersion?.dependencyHash;
      report.checks.push({
        name: "ontology-context-scope",
        http: scope.res.status,
        code: scope.payload.code,
        total: scope.payload.data?.total,
        ontologyId: publishedStorageId,
        version: scopeVersion,
        hasSourceVersion: !!scopeSourceHash,
      });
    }
    let slug;
    {
      const path = `/app/ontology/draft/${app}/${module}`;
      const anon = await request(path, "GET", undefined, false);
      report.checks.push({
        name: "anonymous-draft-denied",
        http: anon.res.status,
        code: anon.payload.code,
      });
      const draft = await request(path);
      const data = draft.payload.data;
      report.checks.push({
        name: "authenticated-draft",
        http: draft.res.status,
        code: draft.payload.code,
        hasData: !!data,
        dataKeys: data && typeof data === "object" ? Object.keys(data) : [],
      });
      const revisions = await request(
        `/app/ontology/draft/revisions/${app}/${module}`,
      );
      report.checks.push({
        name: "draft-revisions",
        http: revisions.res.status,
        code: revisions.payload.code,
        data: revisions.payload.data,
      });
      const validation = await checker.validateOntologyDraft(app, module);
      if (!validation?.inputHash || !Array.isArray(validation.diagnostics))
        throw new Error("Malformed shared ontology validation report");
      const diagnostics = validation.diagnostics;
      report.checks.push({
        name: "draft-validation",
        origin: "shared-typescript",
        status: "complete",
        validArray: true,
        rulesVersion: validation.rulesVersion,
        inputHash: validation.inputHash,
        artifactCheck: validation.artifactCheck,
        count: diagnostics.length,
        codes: [...new Set(diagnostics.map((d) => d.code))].slice(0, 15),
      });
      slug = data?.ontologyId;
      if (slug) {
        const published = await request(
          `/app/ontology/published/${encodeURIComponent(slug)}`,
        );
        report.checks.push({
          name: "existing-published-history",
          http: published.res.status,
          code: published.payload.code,
          version: published.payload.data?.version,
        });
      }
    }
    if (!process.argv.includes("--http-only")) {
      const pkg = `${root}/locode-www/vendor/claude-lib/packages/locode-mcp`;
      const require = createRequire(`${pkg}/package.json`);
      const { Client } = await import(
        pathToFileURL(
          require.resolve("@modelcontextprotocol/sdk/client/index.js"),
        ).href
      );
      const { StdioClientTransport } = await import(
        pathToFileURL(
          require.resolve("@modelcontextprotocol/sdk/client/stdio.js"),
        ).href
      );
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [`${pkg}/bin/locode-mcp-server.mjs`],
        cwd: pkg,
        env: {
          ...process.env,
          LOCODE_BASE_URL: new URL(base).origin,
          LOCODE_API_PREFIX: new URL(base).pathname,
          LOCODE_AUTH_TOKEN: token,
          LOCODE_APPLICATION_ID: app,
          LOCODE_MCP_DEBUG: "0",
        },
        stderr: "pipe",
      });
      const client = new Client(
        { name: "ontology-integration-check", version: "1.0.0" },
        { capabilities: {} },
      );
      try {
        transport.stderr?.on("data", (chunk) => {
          report.mcpStderr =
            (report.mcpStderr || "") +
            String(chunk).replaceAll(token, "[REDACTED]").slice(0, 3000);
        });
        console.error("[MCP] initialize");
        await client.connect(transport);
        const list = await client.listTools();
        const names = list.tools
          .map((t) => t.name)
          .filter((n) => n.includes("ontology"));
        report.checks.push({
          name: "mcp-initialize-tools-list",
          ontologyTools: names,
        });
        for (const [name, args] of [
          ["ontology_schema", {}],
          ["ontology_scope", { moduleId: module }],
          ["ontology_validate", { applicationId: app, moduleId: module }],
          ...(publishedStorageId
            ? [["ontology_summary", { ontologyId: publishedStorageId }]]
            : []),
        ]) {
          if (!names.includes(name)) {
            report.checks.push({ name, missing: true });
            continue;
          }
          console.error("[MCP] " + name);
          const result = await client.callTool(
            { name, arguments: args },
            undefined,
            { timeout: 300000 },
          );
          const text = result.content?.find((c) => c.type === "text")?.text;
          let data;
          try {
            data = JSON.parse(text);
          } catch {}
          report.checks.push({
            name: `mcp-${name}`,
            isError: result.isError === true,
            contentTypes: result.content?.map((c) => c.type),
            textLengths: result.content
              ?.filter((c) => c.type === "text")
              .map((c) => c.text.length),
            ...(name === "ontology_summary"
              ? {
                  ontologyId: data?.ontologyId,
                  version: data?.version,
                  sourceHash: data?.sourceVersion?.dependencyHash,
                  scopeConsistent:
                    data?.ontologyId === publishedStorageId &&
                    data?.version === scopeVersion &&
                    data?.sourceVersion?.dependencyHash === scopeSourceHash,
                }
              : {}),
            ...(result.isError
              ? {
                  errors: result.content
                    ?.filter((c) => c.type === "text")
                    .map((c) =>
                      c.text.slice(0, 1500).replaceAll(token, "[REDACTED]"),
                    ),
                }
              : {}),
          });
        }
      } finally {
        await client.close();
      }
    }
  }
} catch (error) {
  report.error = {
    name: error.name,
    message: String(error.message)
      .replaceAll(password, "[REDACTED]")
      .replaceAll(token || "__no_token__", "[REDACTED]"),
  };
  process.exitCode = 1;
}
const requiredTools = [
  "ontology_schema",
  "ontology_scope",
  "ontology_summary",
  "ontology_full",
  "ontology_neighborhood",
  "ontology_validate",
  "ontology_drift",
];
const failed = report.checks.filter((c) =>
  c.name === "anonymous-draft-denied"
    ? c.http !== 401
    : c.missing ||
      c.isError ||
      ("http" in c && (c.http !== 200 || c.code !== 0)) ||
      (c.name === "real-test-login" && !c.hasSession) ||
      (c.name === "ontology-shared-contract" && !c.hasContract) ||
      (c.name === "ontology-context-scope" &&
        (!c.ontologyId || !c.hasSourceVersion)) ||
      (c.name === "mcp-ontology_summary" && c.scopeConsistent !== true) ||
      (c.name === "draft-validation" && !c.validArray) ||
      (c.name === "authenticated-draft" && !c.hasData) ||
      (c.name === "mcp-initialize-tools-list" &&
        requiredTools.some((t) => !c.ontologyTools.includes(t))),
);
report.passed =
  !report.error &&
  !failed.length &&
  report.checks.some((c) => c.name === "draft-validation");
if (!report.passed) process.exitCode = 1;
fs.mkdirSync(root + "/locode-platform-core/target", { recursive: true });
fs.writeFileSync(
  root + "/locode-platform-core/target/ontology-http-mcp-smoke.json",
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report, null, 2));
