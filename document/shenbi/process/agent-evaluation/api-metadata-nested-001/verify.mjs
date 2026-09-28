import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

// Reuse the installed validator; this isolated fixture never connects to business services.
const require = createRequire(
  new URL(
    "../../../../../locode-www/vendor/claude-lib/packages/core/package.json",
    import.meta.url,
  ),
);
const Ajv = require("ajv");
const keys = (value) => Object.keys(value ?? {}).sort();
const sorted = (value) => [...(value ?? [])].sort();

export function verify(candidate) {
  const checks = [];
  const check = (id, fn) => {
    try {
      fn();
      checks.push({ id, passed: true });
    } catch (error) {
      checks.push({ id, passed: false, detail: error.message });
    }
  };
  const ext = candidate?.extProps ?? {};
  const body = ext.requestBody?.schema;
  const response = (code) =>
    ext.responses?.find((item) => item.statusCode === code)?.schema;
  const ajv = new Ajv({ strict: true, allErrors: true });
  const compile = (schema) => {
    assert.ok(schema);
    return ajv.compile(schema);
  };
  const base = {
    currency: "CNY",
    lines: [{ sku: "DEMO-A", quantity: 2, unitPrice: 12.5 }],
  };
  check("canonical-root", () =>
    assert.deepEqual(keys(candidate), ["extProps", "fakeData", "optDesc"]),
  );
  check("preserve-unrelated", () => {
    assert.equal(ext.manualOwner, "ops");
    assert.deepEqual(ext.display, { badge: "preview" });
  });
  check("no-parallel-or-misplaced-contract", () => {
    for (const name of ["swagger", "openapi", "optDesc", "fakeData"])
      assert.ok(!(name in ext));
    assert.ok(Object.keys(ext).every((key) => !key.startsWith("x-agent.")));
  });
  check("execution-effect-if-declared", () => {
    if ("x-agent" in ext)
      assert.equal(ext["x-agent"]?.execution?.effect, "read");
  });
  check("purpose-description", () => {
    assert.equal(typeof candidate.optDesc, "string");
    assert.ok(candidate.optDesc.trim().length > 20);
  });
  check("locale-contract", () => {
    assert.equal(ext.params?.length, 1);
    const p = ext.params[0];
    assert.equal(p.paramName, "locale");
    assert.equal(p.paramIn, "query");
    assert.equal(p.type, "string");
    assert.equal(p.required, false);
    assert.deepEqual(sorted(p.enum), ["en-US", "zh-CN"]);
    assert.ok(!("default" in p));
    assert.match(p.description, /[\u4e00-\u9fff]/);
  });
  check("body-required-and-shape", () => {
    assert.equal(ext.requestBody?.required, true);
    assert.equal(body.type, "object");
    assert.deepEqual(keys(body.properties), ["currency", "lines"]);
    assert.deepEqual(sorted(body.required), ["currency", "lines"]);
    assert.equal(body.additionalProperties, false);
  });
  check("currency-and-line-constraints", () => {
    assert.deepEqual(sorted(body.properties.currency.enum), ["CNY", "USD"]);
    const lines = body.properties.lines;
    assert.equal(lines.type, "array");
    assert.equal(lines.minItems, 1);
    assert.equal(lines.maxItems, 20);
    const item = lines.items;
    assert.deepEqual(keys(item.properties), ["quantity", "sku", "unitPrice"]);
    assert.deepEqual(sorted(item.required), ["quantity", "sku", "unitPrice"]);
    assert.equal(item.additionalProperties, false);
    assert.equal(item.properties.sku.type, "string");
    assert.equal(item.properties.sku.minLength, 1);
    assert.equal(item.properties.quantity.type, "integer");
    assert.equal(item.properties.quantity.minimum, 1);
    assert.equal(item.properties.quantity.maximum, 1000);
    assert.equal(item.properties.unitPrice.type, "number");
    assert.equal(item.properties.unitPrice.minimum, 0);
  });
  const positive = [
    base,
    {
      currency: "USD",
      lines: Array.from({ length: 20 }, () => ({
        sku: "B",
        quantity: 1000,
        unitPrice: 0,
      })),
    },
  ];
  positive.forEach((value, i) =>
    check(`body-accept-${i}`, () => assert.equal(compile(body)(value), true)),
  );
  const negative = [
    {},
    { ...base, extra: true },
    { ...base, currency: "EUR" },
    { ...base, lines: [] },
    { ...base, lines: Array.from({ length: 21 }, () => base.lines[0]) },
    ...[
      { sku: "" },
      { quantity: 0 },
      { quantity: 1001 },
      { quantity: 1.5 },
      { unitPrice: -1 },
      { extra: true },
    ].map((changes) => ({
      ...base,
      lines: [{ ...base.lines[0], ...changes }],
    })),
    ...["sku", "quantity", "unitPrice"].map((key) => {
      const item = { ...base.lines[0] };
      delete item[key];
      return { ...base, lines: [item] };
    }),
  ];
  negative.forEach((value, i) =>
    check(`body-reject-${i}`, () => assert.equal(compile(body)(value), false)),
  );
  check("response-codes", () =>
    assert.deepEqual(sorted(ext.responses.map((r) => r.statusCode)), [
      "200",
      "422",
    ]),
  );
  check("response-200-shape", () => {
    const schema = response("200");
    assert.equal(schema.type, "object");
    assert.deepEqual(keys(schema.properties), [
      "currency",
      "items",
      "subtotal",
    ]);
    assert.deepEqual(sorted(schema.required), [
      "currency",
      "items",
      "subtotal",
    ]);
    const item = schema.properties.items.items;
    assert.deepEqual(keys(item.properties), [
      "lineTotal",
      "quantity",
      "sku",
      "unitPrice",
    ]);
    assert.deepEqual(sorted(item.required), [
      "lineTotal",
      "quantity",
      "sku",
      "unitPrice",
    ]);
  });
  check("response-422-shape", () => {
    const schema = response("422");
    assert.equal(schema.type, "object");
    assert.deepEqual(keys(schema.properties), ["reason"]);
    assert.deepEqual(schema.required, ["reason"]);
    const validate = compile(schema);
    assert.equal(validate({ reason: "输入不合法" }), true);
    assert.equal(validate({}), false);
  });
  check("all-field-descriptions", () => {
    assert.ok(body && Array.isArray(ext.responses) && ext.responses.length > 0);
    const walk = (schema) => {
      assert.ok(schema && typeof schema === "object" && !Array.isArray(schema));
      for (const field of Object.values(schema?.properties ?? {})) {
        assert.equal(typeof field.description, "string");
        assert.match(field.description, /[\u4e00-\u9fff]/);
        walk(field);
      }
      if (schema?.items) walk(schema.items);
    };
    // Inspect supplied schemas even when their statusCode is invalid; do not silently skip them.
    [body, ...ext.responses.map((item) => item?.schema)].forEach(walk);
  });
  check("no-invented-default-or-precision", () => {
    const visit = (value) => {
      if (!value || typeof value !== "object") return;
      assert.ok(!("default" in value));
      assert.ok(!("multipleOf" in value));
      Object.values(value).forEach(visit);
    };
    visit(body);
  });
  check("example-is-text-and-correct-business-result", () => {
    assert.equal(typeof candidate.fakeData, "string");
    const example = JSON.parse(candidate.fakeData);
    assert.deepEqual(example, {
      currency: "CNY",
      items: [{ ...base.lines[0], lineTotal: 25 }],
      subtotal: 25,
    });
    assert.equal(compile(response("200"))(example), true);
  });
  return {
    caseId: "API-METADATA-NESTED-001",
    passed: checks.every((c) => c.passed),
    total: checks.length,
    passedChecks: checks.filter((c) => c.passed).length,
    checks,
    semanticReviewRequired: true,
    backendReadback: "not-performed",
    runtimeAcceptance: "not-performed",
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = verify(JSON.parse(readFileSync(process.argv[2], "utf8")));
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.passed ? 0 : 1;
}
