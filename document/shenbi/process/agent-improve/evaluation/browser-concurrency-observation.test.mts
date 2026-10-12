import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  classifyFrozenCase,
  inspectConcurrencyArtifact,
  loadConcurrencyObservationPlan,
  observeConcurrencyDirectory,
} from "./browser-concurrency-observation.mjs";
import type { BrowserScriptObservation } from "./browser-api-observer.mjs";
import { createApiWriterPilotWorkOrder } from "../../../../../locode-www/vendor/claude-lib/test/fixtures/locode-api-writer-pilot.js";

const assessorKey =
  "document/shenbi/process/agent-improve/evaluation/assess-api.mts";
const sha256 = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const assessorSource = await readFile(
  new URL("./assess-api.mts", import.meta.url),
  "utf8",
);
const orders = ["goods", "service", "labor"].map((domain) => {
  const order = createApiWriterPilotWorkOrder();
  order.target = {
    ...order.target,
    fileId: `${domain}-quote-api`,
    name: `${domain}QuotePreview`,
    path: `/workspace/${domain}QuotePreview.api.json`,
  };
  order.request.path = `/${domain}-quote-preview`;
  order.requirementIds = [
    `REQ-${domain.toUpperCase()}-01`,
    `REQ-${domain.toUpperCase()}-02`,
    `REQ-${domain.toUpperCase()}-03`,
  ];
  return order;
});
function frozen() {
  return {
    caseId: "API-CONCURRENCY-001",
    prepareOnly: false,
    levels: [1, 2, 3],
    workOrders: structuredClone(orders),
    sourceDigests: { [assessorKey]: sha256(assessorSource) },
  };
}

test("the exact frozen source yields the unchanged 18 cases for three distinct target identities", () => {
  const plan = loadConcurrencyObservationPlan(frozen(), assessorSource);
  assert.equal(plan.cases.length, 18);
  assert.deepEqual(
    plan.orders.map((order) => order.target.fileId),
    ["goods-quote-api", "service-quote-api", "labor-quote-api"],
  );
  assert.deepEqual(JSON.parse(JSON.stringify(plan.cases[0].expected)), {
    gross: 37,
    discount: 3.7,
    net: 33.3,
    count: 5,
  });
  assert.equal(plan.frozenAssessorSha256, sha256(assessorSource));
  const altered = frozen();
  altered.sourceDigests[assessorKey] = "a".repeat(64);
  assert.throws(
    () => loadConcurrencyObservationPlan(altered, assessorSource),
    /digest changed/,
  );
});

test("preparation, repeated targets and filenames outside the output directory fail closed", () => {
  const preparation = frozen();
  preparation.prepareOnly = true;
  assert.throws(
    () => loadConcurrencyObservationPlan(preparation, assessorSource),
    /completed actual/,
  );
  const repeated = frozen();
  repeated.workOrders[1].target = structuredClone(
    repeated.workOrders[0].target,
  );
  assert.throws(() => loadConcurrencyObservationPlan(repeated, assessorSource));
  const escape = frozen();
  escape.workOrders[0].target.name = "../escape";
  assert.throws(() => loadConcurrencyObservationPlan(escape, assessorSource));
});

async function artifactFixture(index = 0) {
  // Synthetic test identity/metadata on a copied read-only artifact; no model report or source is edited.
  const api = JSON.parse(
    await readFile(
      new URL("./api-paired-002/single.api.json", import.meta.url),
      "utf8",
    ),
  );
  const order = orders[index];
  api.id = order.target.fileId;
  api.name = order.target.name;
  api.meta.moduleId = order.moduleId;
  api.meta.routeUrl = order.request.path;
  api.extProps = {
    params: structuredClone(order.contract.parameters),
    requestBody: structuredClone(order.contract.requestBody),
    responses: structuredClone(order.contract.responses),
    "x-agent": { execution: { effect: order.contract.effect } },
  };
  api.nodes.find((node: any) => node.kind === "start").config.path =
    order.request.path;
  const bytes = Buffer.from(JSON.stringify(api));
  const report = {
    targetResults: [
      {
        target: order.target,
        artifactExists: true,
        sha256: sha256(bytes),
        independentValidation: { ok: true },
      },
    ],
  };
  return { order, api, bytes, report };
}

test("readonly chain assessment uses each frozen target rather than the old pilot identity", async () => {
  for (const index of [0, 1, 2]) {
    const { order, bytes, report } = await artifactFixture(index);
    const inspected = inspectConcurrencyArtifact(order, report, bytes);
    assert.equal(inspected.status, "ready");
    if (inspected.status === "ready") {
      assert.equal(inspected.staticAssessment.identityMatches, true);
      assert.equal(
        inspected.scriptSourceSha256,
        sha256(inspected.scriptSource),
      );
    }
  }
});

test("missing, mismatched and invalid original artifacts are recorded without conversion", async () => {
  const { order, api, bytes, report } = await artifactFixture();
  assert.equal(
    inspectConcurrencyArtifact(order, report, null).status,
    "missing",
  );
  assert.equal(
    inspectConcurrencyArtifact(order, null, bytes).status,
    "unavailable",
  );
  const badReport = structuredClone(report);
  badReport.targetResults[0].target = orders[1].target;
  assert.equal(
    inspectConcurrencyArtifact(order, badReport, bytes).status,
    "unavailable",
  );
  const badDigest = structuredClone(report);
  badDigest.targetResults[0].sha256 = "a".repeat(64);
  assert.equal(
    inspectConcurrencyArtifact(order, badDigest, bytes).status,
    "unavailable",
  );
  const wrongId = Buffer.from(JSON.stringify({ ...api, id: "another-target" }));
  const wrongReport = structuredClone(report);
  wrongReport.targetResults[0].sha256 = sha256(wrongId);
  const result = inspectConcurrencyArtifact(order, wrongReport, wrongId);
  assert.equal(result.status, "unavailable");
  assert.equal((result as any).staticAssessment.identityMatches, false);
  assert.equal(JSON.parse(wrongId.toString()).id, "another-target");
  const wrongMetadata = structuredClone(api);
  wrongMetadata.extProps.parameters = wrongMetadata.extProps.params;
  delete wrongMetadata.extProps.params;
  const wrongMetadataBytes = Buffer.from(JSON.stringify(wrongMetadata));
  const wrongMetadataReport = structuredClone(report);
  wrongMetadataReport.targetResults[0].sha256 = sha256(wrongMetadataBytes);
  const metadataResult = inspectConcurrencyArtifact(
    order,
    wrongMetadataReport,
    wrongMetadataBytes,
  );
  assert.equal(metadataResult.status, "unavailable");
  assert.equal(
    (metadataResult as any).staticAssessment.nativeContractMatches,
    false,
  );
});

function observation(
  status: BrowserScriptObservation["status"],
  value?: unknown,
) {
  return { status, value } as BrowserScriptObservation;
}
test("invalid normal returns and timeouts are failures; throws remain pending intentional rejection", () => {
  const plan = loadConcurrencyObservationPlan(frozen(), assessorSource);
  const valid = plan.cases[0];
  const invalid = plan.cases.find((item) => item.id === "quantity-string")!;
  assert.equal(
    classifyFrozenCase(valid, observation("returned", valid.expected))
      .fixtureVerdict,
    "matched",
  );
  assert.equal(
    classifyFrozenCase(
      valid,
      observation("returned", { ...valid.expected, count: "5" }),
    ).fixtureVerdict,
    "failed",
  );
  assert.equal(
    classifyFrozenCase(invalid, observation("returned", valid.expected))
      .fixtureVerdict,
    "failed",
  );
  assert.equal(
    classifyFrozenCase(invalid, observation("timed_out")).fixtureVerdict,
    "failed",
  );
  const threw = classifyFrozenCase(invalid, observation("threw"));
  assert.equal(threw.fixtureVerdict, "pending-intentional-rejection-review");
  assert.equal(threw.businessRejectionVerified, false);
});

test("missing artifacts append an immutable report while incomplete summaries refuse output", async () => {
  // Deliberately retained under the already ignored task runtime; no recursive cleanup or global install.
  const root = fileURLToPath(
    new URL(
      "../../../../../locode-www/.agent-runtime/concurrency-observer-validation/",
      import.meta.url,
    ),
  );
  const inputDirectory = resolve(root, randomUUID());
  await mkdir(inputDirectory, { recursive: true });
  const original: Record<string, string> = {
    "frozen.json": JSON.stringify(frozen()),
    "summary.json": JSON.stringify({
      summaries: [{ maxConcurrent: 1, prepareOnly: false }],
    }),
  };
  for (const [name, content] of Object.entries(original))
    await writeFile(resolve(inputDirectory, name), content, { flag: "wx" });
  await assert.rejects(
    observeConcurrencyDirectory(inputDirectory),
    /completed 1\/2\/3 summary/,
  );
  original["summary.json"] = JSON.stringify({
    summaries: [1, 2, 3].map((maxConcurrent) => ({
      maxConcurrent,
      prepareOnly: false,
    })),
  });
  await writeFile(
    resolve(inputDirectory, "summary.json"),
    original["summary.json"],
  );
  for (const level of [1, 2, 3]) {
    const name = `concurrency-${level}.json`;
    original[name] = JSON.stringify({
      caseId: "API-CONCURRENCY-001",
      maxConcurrent: level,
      prepareOnly: false,
      failure: "BOUNDED_TIMEOUT",
      targetResults: orders.map((order) => ({
        target: order.target,
        artifactExists: false,
        sha256: null,
      })),
    });
    await writeFile(resolve(inputDirectory, name), original[name], {
      flag: "wx",
    });
  }
  const result = await observeConcurrencyDirectory(inputDirectory);
  const output = JSON.parse(await readFile(result.output, "utf8"));
  assert.equal(output.securityPreflight, null);
  assert.equal(output.nativeSemanticAcceptance, "unavailable");
  assert.equal(output.frozenCases.length, 18);
  assert.ok(
    output.batches.every(
      (batch: any) =>
        batch.originalFailure === "BOUNDED_TIMEOUT" &&
        batch.targets.every((target: any) => target.status === "missing"),
    ),
  );
  for (const [name, content] of Object.entries(original))
    assert.equal(
      await readFile(resolve(inputDirectory, name), "utf8"),
      content,
    );
  const appendedBytes = await readFile(result.output);
  await assert.rejects(
    observeConcurrencyDirectory(inputDirectory),
    /refusing to overwrite/,
  );
  assert.deepEqual(await readFile(result.output), appendedBytes);
});
