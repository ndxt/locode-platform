import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { API_TARGETS, canonicalJson, compareDocument } from "./read-api.mjs";

// Offline consumer grader. stdout only; no HTTP, sessions, artifact writes or saved Swagger.
// node check-api-contract.mjs <read-api-report.json> <T03,T06,...> [payload-observations.json]
// Optional payload evidence is an independent capture, never canonical.fakeData as runtime proof.
// Its shape is exercised below in check-api-contract.test.mjs. Payloads are not copied to output.
const root = fileURLToPath(new URL("../../../../", import.meta.url));
const store = resolve(root, "locode-www/node_modules/.pnpm");
const presenterPath = resolve(
  root,
  "locode-www/apps/applications/src/swagger/api-doc-view.ts",
);
const { tsImport } = await import(
  pathToFileURL(
    resolve(store, "tsx@4.22.4/node_modules/tsx/dist/esm/api/index.mjs"),
  )
);
const { presentApiDocView } = await tsImport(
  pathToFileURL(presenterPath).href,
  import.meta.url,
);
const { default: Ajv } = await import(
  pathToFileURL(resolve(store, "ajv@8.20.0/node_modules/ajv/dist/ajv.js"))
);
const { default: addFormats } = await import(
  pathToFileURL(
    resolve(
      store,
      "ajv-formats@3.0.1_ajv@8.20.0/node_modules/ajv-formats/dist/index.js",
    ),
  )
);
const ajv = new Ajv({
  strictSchema: true,
  strictTypes: false,
  allowUnionTypes: true,
  allErrors: true,
  validateFormats: true,
  ownProperties: true,
  coerceTypes: false,
  useDefaults: false,
  removeAdditional: false,
});
addFormats(ajv, { mode: "full" });
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nonblank = (v) => typeof v === "string" && v.trim().length > 0;
const owns = (v, key) => record(v) && Object.hasOwn(v, key);
const hash = (v) => createHash("sha256").update(v).digest("hex");
const equal = (a, b) =>
  a !== undefined && b !== undefined && canonicalJson(a) === canonicalJson(b);
const digest = (v) => typeof v === "string" && /^[a-f0-9]{64}$/i.test(v);
const result = (values) =>
  values.includes("failed")
    ? "failed"
    : values.includes("unverified")
      ? "unverified"
      : "passed";
const roles = ["developer", "applicant", "approver", "unauthorized"];
const fields = [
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
const dateFields = new Set(["createdAt", "reviewedAt"]);
const localDateTimePattern = "^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$";

function isLocalDateTimePattern(pattern) {
  return (
    typeof pattern === "string" &&
    pattern.replaceAll("[0-9]", "\\d") === localDateTimePattern
  );
}

function dateDeclaration(schema) {
  if (schema?.format === "date-time") return "passed";
  if (isLocalDateTimePattern(schema?.pattern)) return "passed";
  return "unverified";
}

function validLocalDateTime(value) {
  const match =
    typeof value === "string" &&
    value.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return false;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  if (year < 1) return false;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hour &&
    date.getUTCMinutes() === minute &&
    date.getUTCSeconds() === second
  );
}

// Applied only to an in-memory schema copy. AJV preserves $ref and union semantics.
ajv.addKeyword({
  keyword: "check1003LocalDateTimeCalendar",
  type: "string",
  schemaType: "boolean",
  validate: (enabled, value) => !enabled || validLocalDateTime(value),
  errors: false,
});
const unsupportedOas = new Set([
  "$schema",
  "$id",
  "$defs",
  "const",
  "if",
  "then",
  "else",
  "contains",
  "minContains",
  "maxContains",
  "prefixItems",
  "patternProperties",
  "propertyNames",
  "dependencies",
  "dependentRequired",
  "dependentSchemas",
  "unevaluatedItems",
  "unevaluatedProperties",
  "additionalItems",
]);

export function parseTargets(argument) {
  const selected = typeof argument === "string" ? argument.split(",") : [];
  assert(
    selected.length > 0 &&
      selected.every((v) => API_TARGETS.includes(v)) &&
      new Set(selected).size === selected.length,
    "Explicit unique T03..T09 selection required",
  );
  return selected;
}

function walk(schema, visit, pointer = "") {
  if (!record(schema)) return;
  visit(schema, pointer);
  for (const key of ["properties", "$defs", "definitions"])
    if (record(schema[key]))
      for (const [name, value] of Object.entries(schema[key]))
        walk(
          value,
          visit,
          `${pointer}/${key}/${name.replaceAll("~", "~0").replaceAll("/", "~1")}`,
        );
  for (const key of [
    "items",
    "additionalProperties",
    "not",
    "if",
    "then",
    "else",
  ])
    walk(schema[key], visit, `${pointer}/${key}`);
  for (const key of ["oneOf", "anyOf", "allOf", "prefixItems"])
    if (Array.isArray(schema[key]))
      schema[key].forEach((value, i) =>
        walk(value, visit, `${pointer}/${key}/${i}`),
      );
}

function instanceSchema(schema) {
  const copy = structuredClone(schema);
  walk(copy, (node) => {
    // OpenAPI 3.0.3 4.8 extensions are annotations, not instance constraints.
    // Remove them only in schema nodes; declared properties named x-* remain intact.
    for (const key of Object.keys(node))
      if (key.startsWith("x-")) delete node[key];
    if (isLocalDateTimePattern(node.pattern))
      node.check1003LocalDateTimeCalendar = true;
  });
  return copy;
}

export function validatePayload(schema, payload) {
  if (!record(schema))
    return { result: "unverified", reason: "Canonical schema unavailable" };
  try {
    const validate = ajv.compile(instanceSchema(schema));
    const valid = validate(payload);
    return {
      result: valid ? "passed" : "failed",
      errors: (validate.errors ?? []).map((e) => ({
        instancePath: e.instancePath,
        schemaPath: e.schemaPath,
        keyword: e.keyword,
        message: e.message,
      })),
    };
  } catch {
    return {
      result: "unverified",
      reason:
        "Unsupported/malformed schema, unknown format or unresolved ref; no default acceptance",
    };
  }
}

export function inspectSchema(schema) {
  if (!record(schema))
    return { result: "unverified", issues: ["Schema unavailable"] };
  const issues = [],
    formats = [],
    dateDeclarations = [],
    oasIssues = [],
    recordNodes = [];
  walk(schema, (node, pointer) => {
    if (node.type === "object" || record(node.properties)) {
      if (!Array.isArray(node.required) || node.required.length === 0)
        issues.push({ pointer, code: "OBJECT_REQUIRED_UNDECLARED_OR_EMPTY" });
      else if (
        new Set(node.required).size !== node.required.length ||
        node.required.some(
          (key) => typeof key !== "string" || !owns(node.properties, key),
        )
      )
        issues.push({ pointer, code: "OBJECT_REQUIRED_INVALID" });
    }
    if (owns(node, "format")) {
      const available =
        nonblank(node.format) && Object.hasOwn(ajv.formats, node.format);
      formats.push({ pointer, format: node.format, available });
      if (!available) issues.push({ pointer, code: "FORMAT_UNAVAILABLE" });
    }
    for (const [name, value] of Object.entries(node.properties ?? {}))
      if (dateFields.has(name))
        dateDeclarations.push({
          pointer: `${pointer}/properties/${name}`,
          result: dateDeclaration(value),
          format: value?.format ?? null,
          pattern: value?.pattern ?? null,
        });
    if (Array.isArray(node.type) || node.type === "null")
      oasIssues.push({ pointer, code: "OAS303_TYPE_MUST_BE_NON_NULL_STRING" });
    if (node.type === "array" && !record(node.items))
      issues.push({ pointer, code: "ARRAY_ITEMS_SCHEMA_MISSING" });
    if (Array.isArray(node.items))
      oasIssues.push({ pointer, code: "OAS303_TUPLE_ITEMS_UNSUPPORTED" });
    if (owns(node, "nullable") && typeof node.nullable !== "boolean")
      oasIssues.push({ pointer, code: "OAS303_NULLABLE_INVALID" });
    for (const keyword of ["exclusiveMinimum", "exclusiveMaximum"])
      if (owns(node, keyword) && typeof node[keyword] !== "boolean")
        oasIssues.push({
          pointer,
          code: "OAS303_EXCLUSIVE_BOUND_MUST_BE_BOOLEAN",
        });
    for (const keyword of Object.keys(node))
      if (unsupportedOas.has(keyword))
        oasIssues.push({
          pointer,
          code: "KEYWORD_OUTSIDE_OAS303_SCHEMA",
          keyword,
        });
    const present = fields.filter((name) => owns(node.properties, name));
    if (present.length >= 3)
      recordNodes.push({ pointer, schema: node, present });
  });
  let compilable = true;
  try {
    ajv.compile(instanceSchema(schema));
  } catch {
    compilable = false;
  }
  return {
    result: issues.length
      ? "failed"
      : compilable
        ? result(dateDeclarations.map((v) => v.result))
        : "unverified",
    issues,
    jsonSchemaCompileResult: compilable ? "passed" : "unverified",
    extensionScope:
      "OpenAPI x-* annotations are retained in source and excluded only from instance constraints; their business semantics are not validated",
    formats,
    dateDeclarations,
    oas303Subset: {
      result: oasIssues.length ? "failed" : "passed",
      issues: oasIssues,
      scope:
        "Schema dialect subset checks; not a full OpenAPI meta-schema validator",
    },
    recordNodes,
  };
}

function recordFields(schema, targetId) {
  const nodes = inspectSchema(schema).recordNodes;
  const maximum = Math.max(0, ...nodes.map((n) => n.present.length));
  const candidates = nodes.filter((n) => n.present.length === maximum);
  const mandatory = targetId === "T05" || targetId === "T06";
  if (candidates.length !== 1)
    return {
      result: "unverified",
      requiredForTarget: mandatory,
      reason:
        "No unique declared application-record schema; no envelope/array path is guessed",
    };
  const node = candidates[0],
    checks = fields.map((name) => {
      const property = node.schema.properties[name];
      const present = record(property),
        required = node.schema.required?.includes(name) === true;
      const nullable = present
        ? validatePayload(property, null)
        : { result: "unverified" };
      const expectedType = name === "quantity" ? "integer" : "string";
      const types = Array.isArray(property?.type)
        ? property.type
        : typeof property?.type === "string"
          ? [property.type]
          : [];
      const nullAllowed = ["flowInstId", "decision", "reviewedAt"].includes(
        name,
      );
      const typeDeclared =
        types.includes(expectedType) &&
        types.every(
          (type) => type === expectedType || (nullAllowed && type === "null"),
        ) &&
        (nullAllowed || nullable.result === "failed");
      return {
        field: name,
        present,
        required,
        expectedType,
        typeDeclared,
        format: property?.format ?? null,
        dateDeclarationResult: dateFields.has(name)
          ? dateDeclaration(property)
          : null,
        explicitNullAccepted:
          nullable.result === "passed"
            ? true
            : nullable.result === "failed"
              ? false
              : null,
      };
    });
  const quantity = node.schema.properties.quantity;
  const nonblankConstraints = Object.fromEntries(
    ["itemName", "purpose"].map((name) => {
      const probe = validatePayload(node.schema.properties[name], "   ");
      return [
        name,
        probe.result === "failed"
          ? "declared-rejects-blank"
          : probe.result === "passed"
            ? "declared-allows-blank"
            : "unverified",
      ];
    }),
  );
  return {
    result: !mandatory
      ? "unverified"
      : checks.every((v) => v.present && v.required && v.typeDeclared) &&
          ["flowInstId", "decision", "reviewedAt"].every(
            (name) =>
              checks.find((v) => v.field === name).explicitNullAccepted ===
              true,
          )
        ? result(
            ["createdAt", "reviewedAt"].map(
              (name) =>
                checks.find((v) => v.field === name).dateDeclarationResult,
            ),
          )
        : "failed",
    requiredForTarget: mandatory,
    schemaPointer: node.pointer,
    checks,
    quantityPositiveIntegerDeclared:
      quantity?.type === "integer" &&
      typeof quantity.minimum === "number" &&
      quantity.minimum >= 1,
    nonblankConstraints,
    scope:
      "T05/T06 complete-record response declaration only. Lists/commands are not forced into eleven-field envelopes; runtime state/null/default/guard semantics remain unverified.",
  };
}

function operationCheck(draft, doc, publication) {
  const agreement = compareDocument(
    draft,
    doc,
    publication.before,
    publication.after,
  );
  if (!agreement.currentPublished || !agreement.dynamicDocumentIdentity)
    return {
      result: "unverified",
      reason: "Stable current published identity unavailable",
      agreement,
    };
  const needed = ["params", "requestBody", "responses", "optDesc", "fakeData"];
  const expectedMethod = { G: "GET", P: "POST", U: "PUT", D: "DELETE" }[
    draft.config?.taskType
  ];
  if (!expectedMethod)
    return {
      result: "unverified",
      reason: "Canonical HTTP task type unavailable",
      agreement,
    };
  if (
    doc.httpMethod !== expectedMethod ||
    !equal(doc.routeUrl, draft.config.routeUrl)
  )
    return {
      result: "failed",
      reason: "Canonical task type/route and dynamic document disagree",
      agreement,
    };
  if (needed.some((key) => draft.fieldPresence?.[key] !== true))
    return {
      result: "unverified",
      reason: "Canonical field-presence evidence incomplete",
      agreement,
    };
  if (needed.some((key) => agreement.canonicalFieldAgreement[key] !== true))
    return {
      result: "failed",
      reason: "Canonical draft and dynamic document disagree",
      agreement,
    };
  let presented;
  try {
    presented = presentApiDocView(structuredClone(doc));
  } catch {
    return {
      result: "failed",
      reason: "Actual ApiDocView presenter rejected document",
      agreement,
    };
  }
  const pathEntries = Object.entries(presented.spec.paths ?? {});
  const methods =
    pathEntries.length === 1 ? Object.entries(pathEntries[0][1]) : [];
  if (
    presented.spec.openapi !== "3.0.3" ||
    methods.length !== 1 ||
    methods[0][1].operationId !== draft.identity.optApiId
  )
    return {
      result: "failed",
      reason: "Projected version/path/operation identity invalid",
      agreement,
    };
  const operation = methods[0][1],
    issues = [];
  if (!nonblank(operation.description))
    issues.push("OPERATION_DESCRIPTION_MISSING");
  const pairs = operation.parameters.map((p) => `${p.in}:${p.name}`);
  if (new Set(pairs).size !== pairs.length) issues.push("DUPLICATE_PARAMETER");
  const schemas = [];
  for (const parameter of operation.parameters) {
    if (parameter.in === "path" && parameter.required !== true)
      issues.push("PATH_PARAMETER_REQUIRED_FALSE");
    if (!record(parameter.schema) || Object.keys(parameter.schema).length === 0)
      issues.push("PARAMETER_SCHEMA_EMPTY");
    else schemas.push(parameter.schema);
  }
  if (
    draft.fieldPresence?.requestBody === true &&
    agreement.canonicalFieldAgreement.requestBody !== true
  )
    issues.push("CANONICAL_REQUEST_BODY_DISAGREEMENT");
  if (record(doc.requestBody)) {
    const content = operation.requestBody?.content;
    if (
      !record(content) ||
      !Object.values(content).some((v) => record(v.schema))
    )
      issues.push("REQUEST_BODY_MEDIA_SCHEMA_MISSING");
    else schemas.push(...Object.values(content).map((v) => v.schema));
  }
  const successful = (Array.isArray(doc.responses) ? doc.responses : []).filter(
    (v) => record(v) && /^2\d\d$/.test(v.statusCode),
  );
  if (successful.length === 0) issues.push("SUCCESS_RESPONSE_MISSING");
  if (
    Array.isArray(doc.responses) &&
    new Set(doc.responses.map((v) => v?.statusCode)).size !==
      doc.responses.length
  )
    issues.push("DUPLICATE_RESPONSE_STATUS");
  const successChecks = successful.map((response) => {
    const projected =
      operation.responses?.[response.statusCode]?.content?.[
        response.contentType
      ]?.schema;
    const inspected = inspectSchema(response.schema);
    return {
      statusCode: response.statusCode,
      contentType: response.contentType ?? null,
      projectionAgreement:
        nonblank(response.contentType) && equal(projected, response.schema),
      schemaResult: inspected.result,
      issues: inspected.issues,
      formatChecks: inspected.formats,
      oas303Subset: inspected.oas303Subset,
    };
  });
  for (const response of successful) schemas.push(response.schema);
  const schemaOas = schemas.map(
    (schema) => inspectSchema(schema).oas303Subset?.result ?? "unverified",
  );
  return {
    result: result([
      issues.length || presented.warnings.length ? "failed" : "passed",
      ...successChecks.map((v) =>
        v.projectionAgreement ? v.schemaResult : "failed",
      ),
      ...schemas.map((schema) => inspectSchema(schema).result),
      ...schemaOas,
    ]),
    agreement,
    issues,
    presenterWarnings: presented.warnings,
    projectedOpenapiVersion: presented.spec.openapi,
    projectedSpecSha256: hash(canonicalJson(presented.spec)),
    projectedPath: pathEntries[0][0],
    projectedMethod: methods[0][0],
    successChecks,
    fullOpenApiConformance: "unverified",
    scope:
      "Actual presenter plus canonical schema/media/identity and explicit OpenAPI3.0.3 dialect subset; full OpenAPI meta-schema conformance is not claimed.",
  };
}

function payloadChecks(target, report, sourceSha256, evidence) {
  const draft = target.after?.draft?.data,
    doc = target.after?.documents?.developer?.data;
  const observed =
    evidence?.observations?.filter((v) => v.targetId === target.targetId) ?? [];
  if (!observed.length)
    return [
      {
        result: "unverified",
        reason:
          "No independent actual payload capture; declared fakeData is not runtime evidence",
      },
    ];
  return observed
    .map((row) => {
      const publication = target.publication;
      const current =
        equal(publication?.before, publication?.after) &&
        publication?.after?.status === "published" &&
        publication.after.hasPublishedVersion === true &&
        nonblank(publication.after.draftDigest) &&
        publication.after.draftDigest === publication.after.publishedDigest;
      const binding =
        evidence.kind === "independent_api_payload_observations" &&
        evidence.runId === report.runId &&
        current &&
        target.before?.documents?.developer?.ok === true &&
        target.after?.documents?.developer?.ok === true &&
        equal(target.before.documents.developer.data, doc) &&
        evidence.readApiReportSha256 === sourceSha256 &&
        row.optApiId === target.nativeId &&
        row.applicationId === report.scope.applicationId &&
        row.moduleId === report.scope.moduleId &&
        row.topUnit === report.scope.topUnit &&
        roles.includes(row.actorRole) &&
        report.actors?.some(
          (a) => a.role === row.actorRole && a.userCode === row.actorUserCode,
        ) &&
        row.publicationDigest === target.publication?.after?.publishedDigest &&
        row.contentRevision === draft?.config?.contentRevision &&
        nonblank(row.evidenceRef) &&
        Number.isFinite(Date.parse(row.observedAt)) &&
        ["native-fake", "business-success"].includes(row.source) &&
        row.payloadPresent === true &&
        owns(row, "payload") &&
        nonblank(row.rawResponseUtf8) &&
        digest(row.rawResponseSha256) &&
        hash(row.rawResponseUtf8) === row.rawResponseSha256;
      if (!binding)
        return {
          result: "unverified",
          source: row.source ?? null,
          reason:
            "Actual identity/version/actor/raw-byte evidence incomplete or mismatched",
        };
      let raw;
      try {
        raw = JSON.parse(row.rawResponseUtf8);
      } catch {
        return { result: "failed", reason: "Actual response is not JSON" };
      }
      if (!equal(raw, row.payload))
        return {
          result: "failed",
          reason:
            "Payload differs from exact raw response; no envelope stripping or null coercion permitted",
        };
      const method = String(doc?.httpMethod ?? "").toUpperCase();
      // RouteMetadataImpl parses the first gateway segment as applicationId, then the stored route.
      // ApiDocView has no fakeUrl. Dynamic path substitutions require another native binding proof.
      const storedRoute = draft?.config?.routeUrl;
      const expectedRoute =
        row.source === "native-fake" &&
        nonblank(storedRoute) &&
        !/[{}]/.test(storedRoute)
          ? `/dde/fake/gateway/${encodeURIComponent(report.scope.applicationId)}/${storedRoute.replace(/^\/+/, "")}`
          : row.source === "business-success"
            ? doc?.routeUrl
              ? doc?.gatewayUrl
              : doc?.runUrl
            : null;
      if (
        !nonblank(expectedRoute) ||
        row.route !== expectedRoute ||
        row.method !== method ||
        row.nativeRouteOptApiId !== target.nativeId ||
        row.httpStatus !== Number(row.statusCode) ||
        !/^2\d\d$/.test(row.statusCode)
      )
        return {
          result: "unverified",
          reason:
            "Actual successful native route/method/status binding unavailable",
        };
      const matches =
        draft.canonicalMetadata.responses?.filter(
          (v) =>
            v.statusCode === row.statusCode &&
            v.contentType === row.contentType,
        ) ?? [];
      if (matches.length !== 1)
        return {
          result: "unverified",
          reason: "No unique canonical status/media success schema",
        };
      const validation = validatePayload(matches[0].schema, row.payload);
      return {
        ...validation,
        source: row.source,
        statusCode: row.statusCode,
        evidenceRef: row.evidenceRef,
        rawResponseSha256: row.rawResponseSha256,
        payloadCanonicalJsonSha256: hash(canonicalJson(row.payload)),
        zeroBusinessAndWorkflowWrites: "unverified",
        businessSemanticAcceptance: "unverified",
      };
    })
    .map((check, index) => ({
      ...check,
      source: observed[index].source ?? null,
    }));
}

export function checkApiReport(
  report,
  selected,
  { sourceSha256 = null, payloadEvidence = null } = {},
) {
  assert(
    Array.isArray(selected) &&
      selected.length > 0 &&
      selected.every((v) => API_TARGETS.includes(v)) &&
      new Set(selected).size === selected.length,
    "Explicit unique target selection required",
  );
  assert.equal(report.kind, "independent_get_only_api_readback");
  assert.deepEqual(report.denominators, {
    apiTargets: 7,
    mainTargets: 15,
    requirements: 12,
    subchecks: 41,
  });
  assert(
    Array.isArray(report.targets) &&
      report.targets.length === 7 &&
      API_TARGETS.every(
        (id) => report.targets.filter((t) => t.targetId === id).length === 1,
      ),
  );
  const bound =
    nonblank(report.runId) &&
    nonblank(report.batchId) &&
    digest(report.manifestSha256) &&
    digest(report.batchSha256) &&
    Array.isArray(report.traceIds) &&
    report.traceIds.length > 0 &&
    report.traceIds.every(
      (v) => typeof v === "string" && /^trace_[\w-]+$/.test(v),
    ) &&
    digest(sourceSha256);
  const targets = API_TARGETS.map((targetId) => {
    const target = report.targets.find((v) => v.targetId === targetId),
      requested = selected.includes(targetId);
    const base = {
      targetId,
      nativeId: target.nativeId ?? null,
      requested,
      result: "unverified",
      consumerResult: "unverified",
      fakeRuntimeAcceptance: "unverified",
      businessRuntimeAcceptance: "unverified",
    };
    if (!requested)
      return {
        ...base,
        reason:
          "Not selected; seven-target denominator retained, no pass inherited",
      };
    const admitted =
      bound &&
      report.registrationUnchangedDuringCollection === true &&
      target.selected === true &&
      target.freshness === "current-at-observation" &&
      target.stableDraft === true &&
      target.stableNativeIdentity === true &&
      nonblank(target.nativeId) &&
      target.after?.draft?.result === "observed" &&
      target.after?.draft?.data?.identity?.optApiId === target.nativeId;
    if (!admitted)
      return {
        ...base,
        reason: "Missing complete current registration/identity/draft evidence",
      };
    const draft = target.after.draft.data;
    if (
      draft.identity.applicationId !== report.scope?.applicationId ||
      draft.identity.moduleId !== report.scope?.moduleId ||
      draft.identity.topUnit !== report.scope?.topUnit
    )
      return { ...base, reason: "Canonical scope mismatch" };
    const consumers = Object.fromEntries(
      roles.map((role) => {
        const before = target.before?.documents?.[role],
          after = target.after?.documents?.[role];
        return [
          role,
          before?.ok === true &&
          after?.ok === true &&
          equal(before.data, after.data)
            ? operationCheck(draft, after.data, target.publication ?? {})
            : {
                result: "unverified",
                reason:
                  "Actor dynamic document unavailable/unstable; no 403 requirement inferred",
              },
        ];
      }),
    );
    const successes = (draft.canonicalMetadata?.responses ?? []).filter((v) =>
      /^2\d\d$/.test(v.statusCode),
    );
    const recordChecks = successes.map((v) => ({
      statusCode: v.statusCode,
      ...recordFields(v.schema, targetId),
    }));
    const payloads = payloadChecks(
      target,
      report,
      sourceSha256,
      payloadEvidence,
    );
    return {
      ...base,
      freshness: "current-at-observation",
      consumerResult: result([
        ...["developer", "applicant", "approver"].map(
          (role) => consumers[role].result,
        ),
        ...recordChecks.filter((v) => v.requiredForTarget).map((v) => v.result),
      ]),
      consumers,
      recordFieldDeclarations: recordChecks,
      actualPayloadChecks: payloads,
      actualFakePayloadSchemaResult: result(
        payloads
          .filter((v) => v.source === "native-fake")
          .map((v) => v.result)
          .concat(
            payloads.some((v) => v.source === "native-fake")
              ? []
              : ["unverified"],
          ),
      ),
      scope:
        "Consumer projection/payload schema only. Eleven-field detail declarations, runtime guards, permissions, fake zero-write proof and complete API acceptance remain separate.",
    };
  });
  return {
    kind: "independent_offline_api_consumer_check",
    runId: report.runId,
    batchId: report.batchId,
    observedAt: new Date().toISOString(),
    sourceApiReportSha256: sourceSha256,
    targets,
    denominators: report.denominators,
    coverage: {
      denominator: 7,
      selected: selected.length,
      consumerPassed: targets.filter((v) => v.consumerResult === "passed")
        .length,
      consumerFailed: targets.filter((v) => v.consumerResult === "failed")
        .length,
      consumerUnverified: targets.filter(
        (v) => v.consumerResult === "unverified",
      ).length,
      completedApiAcceptance: 0,
    },
    result: "unverified",
    networkRequestsMade: 0,
    businessWritesMade: 0,
    limitations: [
      "No HTTP/fake/business call or credential file read. Stored data is the sole evidence.",
      "Actual presentApiDocView is loaded with installed tsx; no Swagger or business implementation copied.",
      "AJV with full installed format validation does not coerce/add/remove values; unresolved schemas never pass.",
      "Literal fakeData never proves native fake output. Payload shape never proves runtime guards, permissions or zero-write effects.",
      "OpenAPI3.0.3 dialect subset checks are distinct from full specification conformance and native JSON Schema unions.",
    ],
  };
}

export async function main(args = process.argv.slice(2)) {
  assert(
    args.length === 2 || args.length === 3,
    "Usage: check-api-contract.mjs <read-api-report.json> <T03,T06,...> [payload-observations.json]",
  );
  const bytes = await readFile(resolve(args[0]));
  const report = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
  const output = checkApiReport(report, parseTargets(args[1]), {
    sourceSha256: hash(bytes),
    payloadEvidence: args[2]
      ? JSON.parse(await readFile(resolve(args[2]), "utf8"))
      : null,
  });
  output.sourceApiReportRef = resolve(args[0]);
  output.payloadEvidenceRef = args[2] ? resolve(args[2]) : null;
  output.runtime = {
    presenterPath,
    presenterSourceSha256: hash(await readFile(presenterPath)),
    tsx: "4.22.4",
    ajv: "8.20.0",
    ajvFormats: "3.0.1",
  };
  process.stdout.write(JSON.stringify(output, null, 2) + "\n");
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main().catch(() => {
    process.stderr.write(
      "Offline API consumer check refused/unavailable; no raw/private error emitted.\n",
    );
    process.exitCode = 1;
  });
