import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, lstat, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assessApi } from "./assess-api.mjs";
import {
  OBSERVER_CSP,
  observeBrowserScript,
  type BrowserScriptObservation,
} from "./browser-api-observer.mjs";
import {
  extractFrozenQuoteCases,
  type FrozenQuoteCase,
} from "./frozen-quote-cases.mjs";
import {
  parseLocodeApiWriterWorkOrder,
  type LocodeApiWriterWorkOrder,
} from "../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/apiWriterWorkOrder.js";

const directory = fileURLToPath(new URL("./", import.meta.url));
const assessorKey =
  "document/shenbi/process/agent-improve/evaluation/assess-api.mts";
const outputName = "browser-concurrency-observation.json";
const sha256 = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");

export function loadConcurrencyObservationPlan(
  frozen: any,
  assessorSource: string,
) {
  assert.equal(frozen.caseId, "API-CONCURRENCY-001");
  assert.equal(
    frozen.prepareOnly,
    false,
    "Only a completed actual triplet is observed.",
  );
  assert.deepEqual([...frozen.levels].sort(), [1, 2, 3]);
  assert.equal(frozen.workOrders?.length, 3);
  const orders = frozen.workOrders.map(
    parseLocodeApiWriterWorkOrder,
  ) as LocodeApiWriterWorkOrder[];
  for (const order of orders) {
    assert.match(order.target.name, /^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/);
    assert.deepEqual(order.nodeKinds, ["start", "script", "end"]);
  }
  for (const field of ["fileId", "name", "path"] as const)
    assert.equal(new Set(orders.map((order) => order.target[field])).size, 3);
  assert.equal(
    new Set(orders.map((order) => JSON.stringify(order.contract))).size,
    1,
  );
  const expectedDigest = frozen.sourceDigests?.[assessorKey];
  assert.match(expectedDigest, /^[a-f0-9]{64}$/);
  // Exact whole-file equality, with no prefix repair, replacement gold or source execution.
  const cases = extractFrozenQuoteCases(assessorSource, expectedDigest);
  return {
    orders,
    levels: [...frozen.levels] as number[],
    cases,
    frozenAssessorSha256: expectedDigest as string,
    casePlanSha256: sha256(JSON.stringify(cases)),
  };
}

export function inspectConcurrencyArtifact(
  order: LocodeApiWriterWorkOrder,
  report: any,
  artifactBytes: Buffer | null,
) {
  const result = report?.targetResults?.filter(
    (candidate: any) => candidate.target?.fileId === order.target.fileId,
  );
  if (!Array.isArray(result) || result.length !== 1)
    return {
      status: "unavailable",
      reason: "Missing or ambiguous original target result.",
    } as const;
  if (JSON.stringify(result[0].target) !== JSON.stringify(order.target))
    return {
      status: "unavailable",
      reason: "Original report target differs from frozen work order.",
    } as const;
  if (!artifactBytes)
    return {
      status: "missing",
      reason:
        "No original API artifact file; no substitute or rerun is created.",
      originalArtifactExists: result[0].artifactExists,
    } as const;
  const artifactSha256 = sha256(artifactBytes);
  if (result[0].artifactExists !== true || result[0].sha256 !== artifactSha256)
    return {
      status: "unavailable",
      reason: "Original artifact/report digest or presence mismatch.",
      artifactSha256,
    } as const;
  let api: any;
  try {
    api = JSON.parse(artifactBytes.toString("utf8"));
  } catch {
    return {
      status: "unavailable",
      reason: "Original artifact is not readable JSON.",
      artifactSha256,
    } as const;
  }
  const staticAssessment = assessApi(
    api,
    order,
    result[0].independentValidation,
  );
  if (
    ![
      staticAssessment.canonicalValid,
      staticAssessment.persistedEditorShape,
      staticAssessment.identityMatches,
      staticAssessment.requestMatches,
      staticAssessment.exactSingleChain,
      staticAssessment.explicitEndSelection,
      staticAssessment.nativeContractMatches,
    ].every(Boolean)
  )
    return {
      status: "unavailable",
      reason: "Original artifact is outside the supported exact static chain.",
      artifactSha256,
      staticAssessment,
    } as const;
  const config = api.nodes.find((node: any) => node.kind === "script").config;
  if (
    (config.scriptType ?? "js") !== "js" ||
    typeof config.scriptText !== "string"
  )
    return {
      status: "unsupported",
      reason: "Only the unchanged JavaScript runOpt source is observed.",
      artifactSha256,
      staticAssessment,
    } as const;
  return {
    status: "ready",
    artifactSha256,
    scriptSource: config.scriptText as string,
    scriptSourceSha256: sha256(config.scriptText),
    staticAssessment,
  } as const;
}

export function classifyFrozenCase(
  item: FrozenQuoteCase,
  observation: BrowserScriptObservation,
) {
  const expectedOutputMatches = item.expected
    ? observation.status === "returned" &&
      observation.value !== null &&
      typeof observation.value === "object" &&
      Object.keys(observation.value).sort().join(",") ===
        Object.keys(item.expected).sort().join(",") &&
      Object.entries(item.expected).every(
        ([key, value]) =>
          typeof (observation.value as any)[key] === "number" &&
          Number.isFinite((observation.value as any)[key]) &&
          Math.abs((observation.value as any)[key] - value) < 1e-9,
      )
    : null;
  const mechanicalExpectationSatisfied = item.expected
    ? expectedOutputMatches === true
    : observation.status === "threw";
  return {
    ...item,
    inputSha256: sha256(JSON.stringify(item.body)),
    expectedSha256: item.expected
      ? sha256(JSON.stringify(item.expected))
      : null,
    observation,
    expectedOutputMatches,
    invalidInputReturned: item.expected
      ? null
      : observation.status === "returned",
    mechanicalExpectationSatisfied,
    fixtureVerdict: !mechanicalExpectationSatisfied
      ? "failed"
      : item.expected
        ? "matched"
        : "pending-intentional-rejection-review",
    businessRejectionVerified: false,
  };
}

async function safetyPreflight() {
  let sentinelHits = 0;
  const sentinel = createServer((_request, response) => {
    sentinelHits += 1;
    response.end("sentinel");
  });
  sentinel.on("upgrade", (_request, socket) => {
    sentinelHits += 1;
    socket.destroy();
  });
  await new Promise<void>((done) => sentinel.listen(0, "127.0.0.1", done));
  const address = sentinel.address();
  assert.ok(address && typeof address !== "string");
  const source = `async function runOpt(b) {
    var url=b.getDataSet('__request_body').get('url');
    var result={process:typeof process,require:typeof require,Java:typeof Java,port:typeof port};
    try{result.constructor=b.getDataSet.constructor('return typeof process')();}catch(e){result.constructor=e.name;}
    try{result.asyncConstructor=await(async function(){}).constructor('return typeof process')();}catch(e){result.asyncConstructor=e.name;}
    try{await fetch(url);result.fetch='allowed';}catch(e){result.fetch=e.name;}
    try{importScripts(url);result.importScripts='allowed';}catch(e){result.importScripts=e.name;}
    result.websocket=await new Promise(function(resolve){try{var w=new WebSocket(url.replace('http:','ws:'));w.onopen=function(){w.close();resolve('allowed');};w.onerror=function(){resolve('blocked');};}catch(e){resolve(e.name);}});
    return result;
  }`;
  try {
    const observation = await observeBrowserScript(source, {
      url: `http://127.0.0.1:${address.port}`,
    });
    assert.equal(observation.status, "returned");
    assert.deepEqual(observation.value, {
      process: "undefined",
      require: "undefined",
      Java: "undefined",
      port: "undefined",
      constructor: "EvalError",
      asyncConstructor: "EvalError",
      fetch: "TypeError",
      importScripts: "NetworkError",
      websocket: "blocked",
    });
    assert.equal(sentinelHits, 0);
    assert.deepEqual(observation.observedRequests, []);
    assert.equal(observation.browserProcessExited, true);
    assert.equal(observation.contextClosed, true);
    const loopSource =
      "function runOpt(){new Worker(URL.createObjectURL(new Blob(['while(true){}'],{type:'text/javascript'})));while(true){}}";
    const termination = await observeBrowserScript(
      loopSource,
      {},
      { deadlineMs: 200 },
    );
    assert.equal(termination.status, "timed_out");
    assert.equal(termination.browserProcessExited, true);
    assert.equal(termination.contextClosed, true);
    assert.ok(termination.elapsedMs < 2500);
    return {
      passed: true,
      csp: OBSERVER_CSP,
      sentinelHits,
      probeSourceSha256: sha256(source),
      loopSourceSha256: sha256(loopSource),
      observation,
      termination,
    };
  } finally {
    await new Promise<void>((done) => sentinel.close(() => done()));
  }
}

async function readOptional(path: string) {
  try {
    assert.equal(
      (await lstat(path)).isFile(),
      true,
      "Read only regular files.",
    );
    return await readFile(path);
  } catch (error: any) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function snapshotInputs(inputDirectory: string) {
  const entries = await readdir(inputDirectory, { withFileTypes: true });
  const digests: Record<string, string> = {};
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === outputName) continue;
    assert.equal(
      entry.isSymbolicLink(),
      false,
      "Observation inputs cannot be symlinked.",
    );
    if (entry.isFile())
      digests[entry.name] = sha256(
        await readFile(resolve(inputDirectory, entry.name)),
      );
  }
  return digests;
}

export async function observeConcurrencyDirectory(input: string) {
  const inputDirectory = resolve(input);
  const output = resolve(inputDirectory, outputName);
  try {
    await access(output);
    throw new Error(
      "Append observation already exists; refusing to overwrite.",
    );
  } catch (error: any) {
    if (error.code !== "ENOENT") throw error;
  }
  const preserved = await snapshotInputs(inputDirectory);
  const frozen = JSON.parse(
    (await readFile(resolve(inputDirectory, "frozen.json"))).toString("utf8"),
  );
  const summary = JSON.parse(
    (await readFile(resolve(inputDirectory, "summary.json"))).toString("utf8"),
  ).summaries;
  assert.equal(
    summary?.length,
    3,
    "Wait for the actual completed 1/2/3 summary.",
  );
  assert.deepEqual(
    summary.map((item: any) => item.maxConcurrent).sort(),
    [1, 2, 3],
  );
  assert.ok(summary.every((item: any) => item.prepareOnly === false));
  const assessorSource = await readFile(
    resolve(directory, "assess-api.mts"),
    "utf8",
  );
  const plan = loadConcurrencyObservationPlan(frozen, assessorSource);
  const evidenceSources = [
    "browser-api-observer.mts",
    "browser-api-observer.test.mts",
    "frozen-quote-cases.mts",
    "browser-concurrency-observation.mts",
    "browser-concurrency-observation.test.mts",
    "assess-api.mts",
  ];
  const sourceDigests: Record<string, string> = {};
  for (const name of evidenceSources)
    sourceDigests[name] = sha256(await readFile(resolve(directory, name)));
  const batches: any[] = [];
  let securityPreflight: any = null;
  for (const maxConcurrent of plan.levels) {
    const reportBytes = await readOptional(
      resolve(inputDirectory, `concurrency-${maxConcurrent}.json`),
    );
    const originalReport = reportBytes
      ? JSON.parse(reportBytes.toString("utf8"))
      : null;
    if (originalReport) {
      assert.equal(originalReport.caseId, frozen.caseId);
      assert.equal(originalReport.maxConcurrent, maxConcurrent);
      assert.equal(originalReport.prepareOnly, false);
    }
    const targets = [];
    for (const order of plan.orders) {
      const artifactName = `concurrency-${maxConcurrent}-${order.target.name}.api.json`;
      const artifactBytes = await readOptional(
        resolve(inputDirectory, artifactName),
      );
      const inspected = inspectConcurrencyArtifact(
        order,
        originalReport,
        artifactBytes,
      );
      const base = {
        target: order.target,
        requirementIds: order.requirementIds,
        artifactName,
        sourceModified: false,
        ...inspected,
      };
      if (inspected.status !== "ready") {
        targets.push(base);
        continue;
      }
      // Reuse the established executor only after current empirical boundary probes pass.
      securityPreflight ??= await safetyPreflight();
      const observations = [];
      for (const item of plan.cases) {
        let observation: BrowserScriptObservation;
        try {
          observation = await observeBrowserScript(
            inspected.scriptSource,
            item.body,
          );
        } catch (error) {
          observations.push({
            id: item.id,
            inputSha256: sha256(JSON.stringify(item.body)),
            status: "executor-unavailable",
            reason: String(error),
            mechanicalExpectationSatisfied: false,
            businessRejectionVerified: false,
          });
          continue;
        }
        observations.push(classifyFrozenCase(item, observation));
      }
      const allMechanical = observations.every(
        (item) => item.mechanicalExpectationSatisfied,
      );
      // Never publish the private ready marker as a completed native acceptance result.
      const { scriptSource, status, ...publicInspection } = inspected;
      targets.push({
        target: order.target,
        requirementIds: order.requirementIds,
        artifactName,
        status: "observed",
        sourceModified: false,
        ...publicInspection,
        scriptSource,
        casePlanSha256: plan.casePlanSha256,
        observations,
        summary: {
          cases: observations.length,
          matchedValidCases: observations.filter(
            (item: any) => item.expectedOutputMatches === true,
          ).length,
          validCases: plan.cases.filter((item) => item.expected).length,
          invalidInputsReturned: observations
            .filter((item: any) => item.invalidInputReturned === true)
            .map((item) => item.id),
          failedMechanicalCases: observations
            .filter((item) => !item.mechanicalExpectationSatisfied)
            .map((item) => item.id),
          allObservedMechanicalExpectationsSatisfied: allMechanical,
          allObservedFixtureCasesPassed: allMechanical ? null : false,
          intentionalRejectionReview: "pending",
          nativeSemanticAcceptance: "unavailable",
        },
      });
      console.log(
        JSON.stringify({
          type: "worker-observation-progress",
          maxConcurrent,
          target: order.target.fileId,
          cases: observations.length,
          allMechanical,
        }),
      );
    }
    batches.push({
      maxConcurrent,
      originalReportSha256: reportBytes ? sha256(reportBytes) : null,
      originalFailure: originalReport?.failure ?? null,
      originalTerminal: originalReport?.terminal ?? null,
      originalSourceStable: originalReport?.sourceStable ?? null,
      targets,
    });
  }
  assert.deepEqual(
    await snapshotInputs(inputDirectory),
    preserved,
    "Original inputs changed; refusing append.",
  );
  for (const name of evidenceSources)
    assert.equal(
      sha256(await readFile(resolve(directory, name))),
      sourceDigests[name],
      "Observer evidence source changed.",
    );
  const appended = {
    caseId: frozen.caseId,
    appendedAt: new Date().toISOString(),
    executor:
      "Chromium DedicatedWorker in an empty opaque-origin browser context",
    sourceDeployment:
      "Fixed trusted bootstrap; unchanged generated source is a separate Blob imported into worker global, never interpolated into observer lexical scope.",
    sourceDigests,
    frozenAssessorSha256: plan.frozenAssessorSha256,
    frozenAssessorDigestMatches: true,
    casePlanSha256: plan.casePlanSha256,
    frozenCases: plan.cases,
    originalFileDigests: preserved,
    securityPreflight,
    batches,
    nativeRuntimeVerified: false,
    nativeSemanticAcceptance: "unavailable",
    javaInterop: "unsupported",
    limitations: [
      "Independent browser fixture observation, not Nashorn, Java BizModel, Gateway dispatch, request binding, permissions, publication or business execution.",
      "An observed thrown error is not proof of intentional business rejection; failed mechanical cases are explicit failures, all mechanical expectations satisfied still needs review.",
      "Uses the unchanged frozen 18 inputs and numeric gold. Original artifacts, model reports, static results and failure status are preserved; no replacement output or model rerun.",
      "Browser helpers emulate only plain JSON Map/List access; native Java interoperability is unavailable.",
      "Empirical CSP/sentinel/termination probes reuse the verified executor, not a general security proof. Memory is not separately capped, and browser infrastructure egress is not independently observed at the OS layer.",
      "Missing or unsupported artifacts are recorded without semantic execution. This limited observation does not establish model cost improvement or native acceptance.",
    ],
  };
  await writeFile(output, JSON.stringify(appended, null, 2) + "\n", {
    flag: "wx",
  });
  return {
    output,
    batches: batches.map(({ maxConcurrent, targets }) => ({
      maxConcurrent,
      targets: targets.map((target: any) => ({
        fileId: target.target.fileId,
        status: target.status,
        summary: target.summary ?? null,
      })),
    })),
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  assert.equal(
    process.argv.length,
    3,
    "Provide the completed actual evaluation directory explicitly.",
  );
  console.log(
    JSON.stringify(await observeConcurrencyDirectory(process.argv[2]), null, 2),
  );
}
