import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import {
  checkApiReport,
  inspectSchema,
  parseTargets,
  validatePayload,
} from "./check-api-contract.mjs";

// Isolated metadata/payload fixtures. No native resources, HTTP or business artifact files.
const sha = (v) => createHash("sha256").update(v).digest("hex");
const sourceSha256 = "a".repeat(64);
const ids = ["T03", "T04", "T05", "T06", "T07", "T08", "T09"];
const names = [
  "id",
  "requestNo",
  "itemName",
  "quantity",
  "purpose",
  "applicantId",
  "createdAt",
  "status",
  "flowInstId",
  "decision",
  "reviewedAt",
];
function fixture(targetId = "T05") {
  const payload = {
    id: "fixture-row",
    requestNo: "fixture-no",
    itemName: "fixture-item",
    quantity: 2,
    purpose: "fixture-purpose",
    applicantId: "fixture-user",
    createdAt: "2026-10-03T01:02:03Z",
    status: "draft",
    flowInstId: null,
    decision: null,
    reviewedAt: null,
  };
  const properties = Object.fromEntries(
    names.map((name) => [
      name,
      { type: name === "quantity" ? "integer" : "string" },
    ]),
  );
  properties.quantity.minimum = 1;
  for (const name of ["itemName", "purpose"]) properties[name].pattern = "\\S";
  for (const name of ["createdAt", "reviewedAt"])
    properties[name].format = "date-time";
  for (const name of ["flowInstId", "decision", "reviewedAt"])
    properties[name].nullable = true;
  const schema = {
    type: "object",
    properties,
    required: names,
    additionalProperties: false,
  };
  const identity = {
    optApiId: "fixture-api",
    applicationId: "fixture-app",
    moduleId: "fixture-module",
    topUnit: "fixture-tenant",
  };
  const metadata = {
    params: [],
    requestBody: null,
    responses: [
      {
        statusCode: "200",
        description: "Fixture response",
        contentType: "application/json",
        schema,
      },
    ],
    optDesc: "Fixture description",
    fakeData: JSON.stringify(payload),
  };
  const draft = {
    identity,
    canonicalMetadata: metadata,
    fieldPresence: {
      params: true,
      requestBody: true,
      responses: true,
      optDesc: true,
      fakeData: true,
    },
    config: {
      taskType: "G",
      routeUrl: "/fixture",
      contentRevision: "fixture-revision",
    },
  };
  const doc = {
    ...identity,
    optName: "Fixture API",
    httpMethod: "GET",
    routeUrl: "/fixture",
    gatewayUrl: "/dde/gateway/fixture",
    runUrl: "/dde/run/fixture-api",
    parameters: [],
    requestBody: null,
    responses: structuredClone(metadata.responses),
    optDesc: metadata.optDesc,
    fakeData: payload,
    warnings: [],
  };
  const layer = {
    draft: { result: "observed", data: draft },
    documents: Object.fromEntries(
      ["developer", "applicant", "approver", "unauthorized"].map((role) => [
        role,
        { ok: true, data: structuredClone(doc) },
      ]),
    ),
  };
  const publication = {
    status: "published",
    hasPublishedVersion: true,
    draftDigest: "native-digest",
    publishedDigest: "native-digest",
    publishTime: "2026-10-03T01:00:00Z",
  };
  const target = {
    targetId,
    nativeId: "fixture-api",
    selected: true,
    freshness: "current-at-observation",
    stableDraft: true,
    stableNativeIdentity: true,
    before: structuredClone(layer),
    after: structuredClone(layer),
    publication: {
      before: structuredClone(publication),
      after: structuredClone(publication),
    },
  };
  const report = {
    kind: "independent_get_only_api_readback",
    runId: "fixture-run",
    batchId: "fixture-batch",
    manifestSha256: "b".repeat(64),
    batchSha256: "c".repeat(64),
    traceIds: ["trace_fixture"],
    registrationUnchangedDuringCollection: true,
    scope: {
      applicationId: identity.applicationId,
      moduleId: identity.moduleId,
      topUnit: identity.topUnit,
    },
    actors: ["developer", "applicant", "approver", "unauthorized"].map(
      (role) => ({
        role,
        userCode: "fixture-" + role,
      }),
    ),
    denominators: {
      apiTargets: 7,
      mainTargets: 15,
      requirements: 12,
      subchecks: 41,
    },
    targets: ids.map((id) =>
      id === targetId
        ? target
        : { targetId: id, nativeId: null, selected: false },
    ),
  };
  return { report, target, payload, schema, identity };
}
function check(f) {
  return checkApiReport(f.report, [f.target.targetId], { sourceSha256 });
}
function changeSchema(f, edit) {
  for (const side of ["before", "after"]) {
    edit(f.target[side].draft.data.canonicalMetadata.responses[0].schema);
    for (const role of ["developer", "applicant", "approver", "unauthorized"])
      edit(f.target[side].documents[role].data.responses[0].schema);
  }
}
function observation(f, payload = f.payload) {
  const rawResponseUtf8 = JSON.stringify(payload);
  return {
    kind: "independent_api_payload_observations",
    runId: f.report.runId,
    readApiReportSha256: sourceSha256,
    observations: [
      {
        targetId: f.target.targetId,
        optApiId: f.identity.optApiId,
        applicationId: f.identity.applicationId,
        moduleId: f.identity.moduleId,
        topUnit: f.identity.topUnit,
        actorRole: "applicant",
        actorUserCode: "fixture-applicant",
        publicationDigest: "native-digest",
        contentRevision: "fixture-revision",
        source: "native-fake",
        method: "GET",
        route: "/dde/fake/gateway/fixture-app/fixture",
        nativeRouteOptApiId: "fixture-api",
        observedAt: "2026-10-03T01:04:00Z",
        evidenceRef: "isolated-fixture-capture.json",
        statusCode: "200",
        httpStatus: 200,
        contentType: "application/json",
        payloadPresent: true,
        payload,
        rawResponseUtf8,
        rawResponseSha256: sha(rawResponseUtf8),
      },
    ],
  };
}
test("real presenter and nullable record contract pass only consumer subset, retain7 and unverified runtime", () => {
  const f = fixture(),
    before = JSON.stringify(f.report),
    out = check(f),
    t = out.targets.find((v) => v.requested);
  assert.equal(t.consumerResult, "passed");
  assert.equal(t.recordFieldDeclarations[0].result, "passed");
  assert.equal(out.coverage.denominator, 7);
  assert.equal(out.coverage.consumerUnverified, 6);
  assert.equal(t.fakeRuntimeAcceptance, "unverified");
  assert.equal(out.result, "unverified");
  assert.equal(t.consumers.developer.projectedOpenapiVersion, "3.0.3");
  assert.equal(JSON.stringify(f.report), before);
});
test("empty required never passes a populated successful object", () => {
  const f = fixture();
  changeSchema(f, (s) => (s.required = []));
  assert.equal(
    check(f).targets.find((v) => v.requested).consumerResult,
    "failed",
  );
});
test("undeclared datetime format remains unverified without adding an RFC3339 requirement", () => {
  const f = fixture();
  changeSchema(f, (s) => delete s.properties.createdAt.format);
  assert.equal(
    check(f).targets.find((v) => v.requested).consumerResult,
    "unverified",
  );
});

test("declared platform local datetime pattern is a valid consumer contract", () => {
  const f = fixture();
  changeSchema(f, (s) => {
    for (const name of ["createdAt", "reviewedAt"]) {
      delete s.properties[name].format;
      s.properties[name].pattern =
        "^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$";
    }
  });
  const target = check(f).targets.find((v) => v.requested);
  assert.equal(target.consumerResult, "passed");
  assert.equal(target.recordFieldDeclarations[0].result, "passed");
});

test("local datetime calendar validation checks leap days and clock ranges beyond the pattern", () => {
  const schema = {
    type: "string",
    pattern: "^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$",
  };
  for (const value of ["2024-02-29 23:59:59", "2026-10-03 17:50:00"])
    assert.equal(validatePayload(schema, value).result, "passed");
  for (const value of [
    "2026-02-29 12:00:00",
    "2026-02-30 12:00:00",
    "2026-13-01 12:00:00",
    "2026-10-03 24:00:00",
    "2026-10-03 12:60:00",
    "2026-10-03 12:00:60",
    "0000-01-01 00:00:00",
  ])
    assert.equal(validatePayload(schema, value).result, "failed");
});

test("local datetime semantic validation follows declared object and array paths without changing nulls", () => {
  const timestamp = {
    type: "string",
    nullable: true,
    pattern: "^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$",
  };
  const schema = {
    type: "array",
    items: {
      type: "object",
      required: ["reviewedAt"],
      properties: { reviewedAt: timestamp },
    },
  };
  const payload = [{ reviewedAt: null }, { reviewedAt: "2026-02-30 12:00:00" }];
  const before = JSON.stringify(payload);
  const result = validatePayload(schema, payload);
  assert.equal(result.result, "failed");
  assert.equal(result.errors[0].instancePath, "/1/reviewedAt");
  assert.equal(JSON.stringify(payload), before);
  assert.equal(
    validatePayload(schema, [{ reviewedAt: null }]).result,
    "passed",
  );
});
test("local datetime calendar validation keeps reference and union branch semantics", () => {
  const schema = {
    definitions: {
      timestamp: {
        type: "string",
        pattern: "^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$",
      },
    },
    anyOf: [{ $ref: "#/definitions/timestamp" }, { type: "null" }],
  };
  const before = JSON.stringify(schema);
  assert.equal(validatePayload(schema, "2026-02-30 12:00:00").result, "failed");
  assert.equal(validatePayload(schema, "2024-02-29 12:00:00").result, "passed");
  assert.equal(validatePayload(schema, null).result, "passed");
  assert.equal(JSON.stringify(schema), before);
});

test("equivalent ASCII digit date declaration keeps calendar, nullable and reference semantics", () => {
  const pattern = "^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$";
  const f = fixture();
  changeSchema(f, (schema) => {
    for (const name of ["createdAt", "reviewedAt"]) {
      delete schema.properties[name].format;
      schema.properties[name].pattern = pattern;
    }
  });
  const reportBefore = JSON.stringify(f.report);
  const target = check(f).targets.find((value) => value.requested);
  assert.equal(target.consumerResult, "passed");
  assert.equal(target.recordFieldDeclarations[0].result, "passed");
  assert.equal(JSON.stringify(f.report), reportBefore);

  const timestamp = { type: "string", pattern };
  const schema = {
    definitions: { timestamp },
    anyOf: [{ $ref: "#/definitions/timestamp" }, { type: "null" }],
  };
  const before = JSON.stringify(schema);
  for (const value of ["2024-02-29 23:59:59", "2000-02-29 12:00:00", null])
    assert.equal(validatePayload(schema, value).result, "passed");
  for (const value of [
    "2023-02-29 12:00:00",
    "1900-02-29 12:00:00",
    "2026-04-31 12:00:00",
    "2026-10-03 24:00:00",
    "2026-10-03 12:60:00",
    "2026-10-03 12:00:60",
    "0000-01-01 00:00:00",
    "not-a-date",
  ])
    assert.equal(validatePayload(schema, value).result, "failed", value);
  assert.equal(validatePayload(timestamp, null).result, "failed");
  assert.equal(
    validatePayload({ ...timestamp, nullable: true }, null).result,
    "passed",
  );
  assert.equal(JSON.stringify(schema), before);

  const unrelated = { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" };
  assert.equal(validatePayload(unrelated, "2026-02-30").result, "passed");
  assert.equal(
    inspectSchema({
      type: "object",
      properties: { createdAt: unrelated },
      required: ["createdAt"],
    }).result,
    "unverified",
  );
});

test("OpenAPI extension annotations do not disable actual payload constraints or mutate source", () => {
  const schema = {
    type: "object",
    properties: {
      quantity: { type: "integer", minimum: 1, "x-description": null },
    },
    required: ["quantity"],
    "x-server-rejected-keys": {
      keys: ["status"],
      type: "arbitrary annotation",
    },
  };
  const before = JSON.stringify(schema);
  assert.equal(inspectSchema(schema).jsonSchemaCompileResult, "passed");
  assert.equal(validatePayload(schema, { quantity: 2 }).result, "passed");
  assert.equal(validatePayload(schema, { quantity: "2" }).result, "failed");
  assert.equal(validatePayload(schema, { quantity: 0 }).result, "failed");
  assert.equal(JSON.stringify(schema), before);
  assert.equal(
    validatePayload({ type: "integer", unsupportedKeyword: true }, 2).result,
    "unverified",
  );
});

test("data properties named x-* are still validated and required", () => {
  const schema = {
    type: "object",
    properties: { "x-value": { type: "integer" } },
    required: ["x-value"],
  };
  assert.equal(validatePayload(schema, { "x-value": "2" }).result, "failed");
  assert.equal(validatePayload(schema, {}).result, "failed");
  assert.equal(validatePayload(schema, { "x-value": 2 }).result, "passed");
});

test("empty request-body required is not hidden by a valid response", () => {
  const f = fixture("T03");
  for (const side of ["before", "after"]) {
    const body = {
      required: true,
      contentType: "application/json",
      schema: {
        type: "object",
        properties: { item: { type: "string" } },
        required: [],
      },
    };
    f.target[side].draft.data.canonicalMetadata.requestBody =
      structuredClone(body);
    for (const d of Object.values(f.target[side].documents))
      d.data.requestBody = structuredClone(body);
  }
  assert.equal(
    check(f).targets.find((v) => v.requested).consumerResult,
    "failed",
  );
});
test("absent canonical request-body presence cannot be silently inferred", () => {
  const f = fixture();
  f.target.after.draft.data.fieldPresence.requestBody = false;
  assert.equal(
    check(f).targets.find((v) => v.requested).consumerResult,
    "unverified",
  );
});
test("nonnullable createdAt may not accept explicit null in complete detail", () => {
  const f = fixture();
  changeSchema(f, (s) => (s.properties.createdAt.nullable = true));
  assert.equal(
    check(f).targets.find((v) => v.requested).recordFieldDeclarations[0].result,
    "failed",
  );
});
test("missing eleventh required field fails detail declaration", () => {
  const f = fixture();
  changeSchema(f, (s) => {
    delete s.properties.decision;
    s.required = s.required.filter((v) => v !== "decision");
  });
  assert.equal(
    check(f).targets.find((v) => v.requested).recordFieldDeclarations[0].result,
    "failed",
  );
});
test("incorrect declared quantity type does not pass eleven-field detail", () => {
  const f = fixture();
  changeSchema(f, (s) => (s.properties.quantity.type = "string"));
  assert.equal(
    check(f).targets.find((v) => v.requested).consumerResult,
    "failed",
  );
});
test("command response is not forced to return all eleven fields", () => {
  const f = fixture("T08");
  changeSchema(f, (s) => {
    s.properties = { accepted: { type: "boolean" } };
    s.required = ["accepted"];
  });
  const t = check(f).targets.find((v) => v.requested);
  assert.equal(t.consumerResult, "passed");
  assert.equal(t.recordFieldDeclarations[0].result, "unverified");
});
test("native JSON Schema nullable union works, strict OAS303 type array diagnosed separately", () => {
  const schema = { type: ["string", "null"], format: "date-time" };
  assert.equal(validatePayload(schema, null).result, "passed");
  assert.equal(inspectSchema(schema).oas303Subset.result, "failed");
});
test("format validation rejects impossible dates without coercion", () => {
  assert.equal(
    validatePayload(
      { type: "string", format: "date-time" },
      "2026-02-30T12:00:00Z",
    ).result,
    "failed",
  );
  assert.equal(validatePayload({ type: "integer" }, "2").result, "failed");
});
test("unknown formats and unresolved refs are unverified, never silently valid", () => {
  assert.equal(
    validatePayload({ type: "string", format: "fixture-unknown" }, "anything")
      .result,
    "unverified",
  );
  assert.equal(
    validatePayload({ $ref: "https://example.invalid/never-fetch" }, {}).result,
    "unverified",
  );
});
test("missing payload fields and wrong null have distinct schema errors", () => {
  const f = fixture();
  const missing = structuredClone(f.payload);
  delete missing.flowInstId;
  assert.equal(validatePayload(f.schema, missing).result, "failed");
  const wrong = { ...f.payload, createdAt: null };
  assert.equal(validatePayload(f.schema, wrong).result, "failed");
});
test("missing or stale input evidence remains unverified", () => {
  const f = fixture();
  f.report.registrationUnchangedDuringCollection = false;
  assert.equal(
    check(f).targets.find((v) => v.requested).consumerResult,
    "unverified",
  );
  const other = fixture();
  delete other.target.after.documents;
  assert.equal(
    check(other).targets.find((v) => v.requested).consumerResult,
    "unverified",
  );
});
test("duplicate response status and absent media cannot pass presenter projection", () => {
  for (const mode of ["duplicate", "media"]) {
    const f = fixture();
    for (const side of ["before", "after"]) {
      const draft = f.target[side].draft.data.canonicalMetadata.responses;
      const docs = Object.values(f.target[side].documents);
      if (mode === "duplicate") {
        draft.push(structuredClone(draft[0]));
        for (const d of docs)
          d.data.responses.push(structuredClone(d.data.responses[0]));
      } else {
        delete draft[0].contentType;
        for (const d of docs) delete d.data.responses[0].contentType;
      }
    }
    assert.equal(
      check(f).targets.find((v) => v.requested).consumerResult,
      "failed",
    );
  }
});
test("bound exact native raw payload validates, does not claim fake zero writes", () => {
  const f = fixture();
  const out = checkApiReport(f.report, ["T05"], {
      sourceSha256,
      payloadEvidence: observation(f),
    }),
    t = out.targets.find((v) => v.requested);
  assert.equal(t.actualFakePayloadSchemaResult, "passed");
  assert.equal(t.fakeRuntimeAcceptance, "unverified");
  assert.equal(
    t.actualPayloadChecks[0].zeroBusinessAndWorkflowWrites,
    "unverified",
  );
  assert.ok(!JSON.stringify(t.actualPayloadChecks).includes("fixture-row"));
});
test("raw payload wrapper is not stripped and raw/parsed mismatch fails", () => {
  const f = fixture();
  const wrapped = observation(f, { code: 0, data: f.payload });
  assert.equal(
    checkApiReport(f.report, ["T05"], {
      sourceSha256,
      payloadEvidence: wrapped,
    }).targets.find((v) => v.requested).actualFakePayloadSchemaResult,
    "failed",
  );
  const mismatch = observation(f);
  mismatch.observations[0].payload = { ...f.payload, quantity: 9 };
  assert.equal(
    checkApiReport(f.report, ["T05"], {
      sourceSha256,
      payloadEvidence: mismatch,
    }).targets.find((v) => v.requested).actualFakePayloadSchemaResult,
    "failed",
  );
});
test("wrong actor, digest, report bytes or route binding cannot masquerade as actual fake proof", () => {
  for (const edit of [
    (e) => (e.observations[0].actorUserCode = "other"),
    (e) => (e.observations[0].publicationDigest = "old"),
    (e) => (e.readApiReportSha256 = "d".repeat(64)),
    (e) => (e.observations[0].nativeRouteOptApiId = "other"),
    (e) => (e.observations[0].route = "/dde/run/fixture-api"),
  ]) {
    const f = fixture(),
      e = observation(f);
    edit(e);
    assert.equal(
      checkApiReport(f.report, ["T05"], {
        sourceSha256,
        payloadEvidence: e,
      }).targets.find((v) => v.requested).actualFakePayloadSchemaResult,
      "unverified",
    );
  }
});
test("undeclared fake example never substitutes for missing successful response schema", () => {
  const f = fixture();
  changeSchema(f, (s) => {
    for (const k of Object.keys(s)) delete s[k];
  });
  const t = check(f).targets.find((v) => v.requested);
  assert.notEqual(t.consumerResult, "passed");
  assert.equal(t.actualFakePayloadSchemaResult, "unverified");
});
test("explicit selection rejects duplicates, unknown targets and empty input", () => {
  for (const text of ["", "T03,T03", "T10"])
    assert.throws(() => parseTargets(text));
  assert.deepEqual(parseTargets("T03,T06"), ["T03", "T06"]);
});
test("document method must agree with canonical task type, not merely be displayable", () => {
  const f = fixture();
  for (const side of ["before", "after"])
    for (const document of Object.values(f.target[side].documents))
      document.data.httpMethod = "POST";
  assert.equal(
    check(f).targets.find((v) => v.requested).consumerResult,
    "failed",
  );
});
