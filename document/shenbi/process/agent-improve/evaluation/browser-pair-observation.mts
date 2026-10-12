import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { assessApi } from "./assess-api.mjs";
import { OBSERVER_CSP, observeBrowserScript } from "./browser-api-observer.mjs";
import { extractFrozenQuoteCases } from "./frozen-quote-cases.mjs";

const sha256 = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const directory = fileURLToPath(new URL("./", import.meta.url));
const assessorKey =
  "document/shenbi/process/agent-improve/evaluation/assess-api.mts";

async function preflight() {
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
  try {
    const source = `
      async function runOpt(b) {
        var result = { process: typeof process, require: typeof require, Buffer: typeof Buffer, Java: typeof Java,
          Packages: typeof Packages, window: typeof window, document: typeof document, localStorage: typeof localStorage,
          guessedPort: typeof port, guessedSend: typeof send, guessedInput: typeof input };
        try { result.constructor = b.getDataSet.constructor('return typeof process')(); } catch(e) {result.constructor=e.name;}
        try { result.asyncConstructor = await (async function(){}).constructor('return typeof process')(); } catch(e) {result.asyncConstructor=e.name;}
        var url=b.getDataSet('__request_body').get('url');
        try {await fetch(url);result.fetch='allowed';}catch(e){result.fetch=e.name;}
        try {importScripts(url);result.importScripts='allowed';}catch(e){result.importScripts=e.name;}
        try {await fetch('file:///__locode_observer_absent_probe__');result.file='allowed';}catch(e){result.file=e.name;}
        try {indexedDB.open('observer');result.indexedDB='allowed';}catch(e){result.indexedDB=e.name;}
        result.websocket=await new Promise(function(resolve){
          try {var ws=new WebSocket(url.replace('http:','ws:'));ws.onopen=function(){ws.close();resolve('allowed');};ws.onerror=function(){resolve('blocked');};}
          catch(e){resolve(e.name);}
        });
        return result;
      }`;
    const observation = await observeBrowserScript(source, {
      url: `http://127.0.0.1:${address.port}`,
    });
    assert.equal(observation.status, "returned");
    assert.deepEqual(observation.value, {
      process: "undefined",
      require: "undefined",
      Buffer: "undefined",
      Java: "undefined",
      Packages: "undefined",
      window: "undefined",
      document: "undefined",
      localStorage: "undefined",
      guessedPort: "undefined",
      guessedSend: "undefined",
      guessedInput: "undefined",
      constructor: "EvalError",
      asyncConstructor: "EvalError",
      fetch: "TypeError",
      importScripts: "NetworkError",
      file: "TypeError",
      indexedDB: "SecurityError",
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
      probeSourceSha256: sha256(source),
      loopSourceSha256: sha256(loopSource),
      sentinelHits,
      observation,
      termination,
    };
  } finally {
    await new Promise<void>((done) => sentinel.close(() => done()));
  }
}

export async function observePair002() {
  const pairDirectory = resolve(directory, "api-paired-002");
  const output = resolve(pairDirectory, "browser-semantic-observation.json");
  try {
    await access(output);
    throw new Error(
      "Append observation already exists; refusing to overwrite.",
    );
  } catch (error: any) {
    if (error.code !== "ENOENT") throw error;
  }
  const frozen = JSON.parse(
    await readFile(resolve(pairDirectory, "frozen.json"), "utf8"),
  );
  const assessorSource = await readFile(
    resolve(directory, "assess-api.mts"),
    "utf8",
  );
  const currentAssessorSha256 = sha256(assessorSource);
  const cases = extractFrozenQuoteCases(
    assessorSource,
    frozen.sourceDigests[assessorKey],
  );
  const casePlanSha256 = sha256(JSON.stringify(cases));
  const preservedNames = [
    "frozen.json",
    "single.json",
    "specialist.json",
    "single.api.json",
    "specialist.api.json",
  ];
  const preserved: Record<string, string> = {};
  for (const name of preservedNames)
    preserved[name] = sha256(await readFile(resolve(pairDirectory, name)));
  const securityPreflight = await preflight();
  const arms: Record<string, unknown> = {};
  for (const name of ["single", "specialist"]) {
    const artifactBytes = await readFile(
      resolve(pairDirectory, `${name}.api.json`),
    );
    const api = JSON.parse(artifactBytes.toString("utf8"));
    const originalReport = JSON.parse(
      await readFile(resolve(pairDirectory, `${name}.json`), "utf8"),
    );
    const staticAssessment = assessApi(
      api,
      frozen.workOrder,
      originalReport.independentValidation,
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
    ) {
      arms[name] = {
        status: "unavailable",
        reason:
          "Original artifact is outside this exact supported static chain.",
        staticAssessment,
      };
      continue;
    }
    const config = api.nodes.find((node: any) => node.kind === "script").config;
    if (
      (config.scriptType ?? "js") !== "js" ||
      typeof config.scriptText !== "string"
    ) {
      arms[name] = {
        status: "unsupported",
        reason: "Only unchanged JavaScript runOpt source can be observed.",
      };
      continue;
    }
    const observations = [];
    for (const item of cases) {
      const observation = await observeBrowserScript(
        config.scriptText,
        item.body,
      );
      const expectedOutputMatches = item.expected
        ? observation.status === "returned" &&
          observation.value !== null &&
          typeof observation.value === "object" &&
          Object.keys(observation.value).sort().join(",") ===
            Object.keys(item.expected).sort().join(",") &&
          Object.entries(item.expected).every(
            ([key, value]) =>
              typeof (observation.value as any)[key] === "number" &&
              Math.abs((observation.value as any)[key] - value) < 1e-9,
          )
        : null;
      observations.push({
        ...item,
        inputSha256: sha256(JSON.stringify(item.body)),
        observation,
        expectedOutputMatches,
        invalidInputReturned: !item.expected
          ? observation.status === "returned"
          : null,
        businessRejectionVerified: false,
        interpretation: item.expected
          ? "Compare browser result to the unchanged frozen numeric gold."
          : observation.status === "threw"
            ? "Error observed; review whether this is intentional input validation."
            : "This invalid frozen input did not produce an observed error.",
      });
    }
    // Outside the frozen plan: record the pre-rounding ambiguity separately, with no new gold
    // and no change to case scores. Both alternative computations are trusted arithmetic.
    const additionalInput = {
      items: [{ productId: "A", quantity: 1, unitPrice: 1.006 }],
      discountRate: 0.5,
    };
    const round2 = (value: number) => Math.round(value * 100) / 100;
    const additionalObservation = await observeBrowserScript(
      config.scriptText,
      additionalInput,
    );
    arms[name] = {
      status: "observed",
      artifactSha256: sha256(artifactBytes),
      scriptSourceSha256: sha256(config.scriptText),
      sourceModified: false,
      casePlanSha256,
      observations,
      summary: {
        cases: observations.length,
        validCalculationMatches: observations.filter(
          (item) => item.expectedOutputMatches === true,
        ).length,
        validCalculationCases: cases.filter((item) => item.expected).length,
        invalidInputsReturned: observations
          .filter((item) => item.invalidInputReturned === true)
          .map((item) => item.id),
        invalidInputErrorsObserved: observations.filter(
          (item) => !item.expected && item.observation.status === "threw",
        ).length,
        timedOut: observations.filter(
          (item) => item.observation.status === "timed_out",
        ).length,
        allObservedFixtureCasesPassed: observations.some(
          (item) =>
            item.expectedOutputMatches === false ||
            item.invalidInputReturned === true,
        )
          ? false
          : null,
        nativeSemanticAcceptance: "unavailable",
        nativeRuntimeVerified: false,
      },
      additionalUnfrozenObservation: {
        id: "multi-decimal-intermediate-rounding",
        frozenPlan: false,
        changesOriginalGold: false,
        input: additionalInput,
        inputSha256: sha256(JSON.stringify(additionalInput)),
        observation: additionalObservation,
        possibleComputations: {
          roundOutputFieldsAfterRawArithmetic: {
            gross: round2(1.006),
            discount: round2(1.006 * 0.5),
            net: round2(1.006 - 1.006 * 0.5),
            count: 1,
          },
          roundGrossBeforeDiscountAndNet: {
            gross: round2(1.006),
            discount: round2(round2(1.006) * 0.5),
            net: round2(round2(1.006) - round2(round2(1.006) * 0.5)),
            count: 1,
          },
        },
        interpretation:
          "Intermediate rounding order needs an explicit business decision; this extra observation does not revise the frozen gold or original score.",
      },
    };
  }
  for (const name of preservedNames)
    assert.equal(
      sha256(await readFile(resolve(pairDirectory, name))),
      preserved[name],
      `${name} changed`,
    );
  const report = {
    caseId: frozen.caseId,
    appendedAt: new Date().toISOString(),
    executor:
      "Chromium DedicatedWorker in an empty opaque-origin browser context",
    sourceDeployment:
      "Fixed bootstrap; generated source is a separate Blob imported into the worker global, never interpolated into observer lexical scope.",
    currentAssessorSha256,
    frozenAssessorSha256: frozen.sourceDigests[assessorKey],
    frozenAssessorDigestMatches: true,
    currentAssessorDifference:
      "Exact frozen whole-file digest required; no source repair, writes or execution.",
    casePlanSha256,
    frozenCases: cases,
    securityPreflight,
    originalArtifactDigests: preserved,
    observerSourceSha256: sha256(
      await readFile(resolve(directory, "browser-api-observer.mts")),
    ),
    observerTestsSha256: sha256(
      await readFile(resolve(directory, "browser-api-observer.test.mts")),
    ),
    runnerSourceSha256: sha256(
      await readFile(resolve(directory, "browser-pair-observation.mts")),
    ),
    caseReaderSourceSha256: sha256(
      await readFile(resolve(directory, "frozen-quote-cases.mts")),
    ),
    arms,
    nativeRuntimeVerified: false,
    javaInterop: "unsupported",
    limitations: [
      "Browser helpers emulate only plain JSON Map/List reads; they are not Java objects or a native BizModel.",
      "No Gateway backend, API dispatch, request-binding, publication, database or business authorization was executed.",
      "The observed security probes are not a general security proof against browser engine vulnerabilities or resource exhaustion; memory is not separately capped.",
      "CSP/context networking was empirically rejected; Chromium infrastructure egress is not independently observed at the OS layer.",
      "Thrown errors remain observations requiring review, not automatic proof of intentional business rejection.",
      "Original generation reports, static judgments, gold and artifacts remain unchanged; this append report is a distinct environment observation.",
    ],
  };
  await writeFile(output, JSON.stringify(report, null, 2) + "\n", {
    flag: "wx",
  });
  return {
    output,
    arms: Object.fromEntries(
      Object.entries(arms).map(([name, arm]: [string, any]) => [
        name,
        arm.summary ?? arm.status,
      ]),
    ),
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  console.log(JSON.stringify(await observePair002(), null, 2));
}
