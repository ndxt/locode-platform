import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { verify } from "./verify.mjs";

const observed = JSON.parse(
  readFileSync(new URL("./attempt-1.json", import.meta.url), "utf8"),
);
// A validator control, NOT a second model result or a saved business artifact.
function validControl() {
  const value = structuredClone(observed);
  delete value.extProps["x-agent.execution.effect"];
  value.extProps["x-agent"] = { execution: { effect: "read" } };
  return value;
}

test("invalid response identity cannot conceal a missing nested field description", () => {
  const value = validControl();
  value.extProps.responses[0].statusCode = 200;
  delete value.extProps.responses[0].schema.properties.items.items.properties.sku.description;
  const result = verify(value);
  assert.equal(result.checks.find(c => c.id === "all-field-descriptions").passed, false);
});

test("missing response schemas cannot receive a passing description check", () => {
  const value = validControl();
  delete value.extProps.responses[1].schema;
  const result = verify(value);
  assert.equal(result.checks.find(c => c.id === "all-field-descriptions").passed, false);
});

test("retains the observed failure and accepts the structural control without mutating either", () => {
  const before = JSON.stringify(observed);
  assert.equal(verify(observed).passed, false);
  assert.equal(verify(observed).passedChecks, 29);
  assert.equal(JSON.stringify(observed), before);
  assert.equal(verify(validControl()).passed, true);
  // This oracle explicitly leaves prose semantics and backend/runtime evidence unverified.
  assert.equal(verify(validControl()).semanticReviewRequired, true);
});

for (const [name, change] of [
  [
    "wrong effect value",
    (v) => {
      v.extProps["x-agent"].execution.effect = "none";
    },
  ],
  [
    "lost manual field",
    (v) => {
      delete v.extProps.manualOwner;
    },
  ],
  [
    "invented default",
    (v) => {
      v.extProps.requestBody.schema.properties.currency.default = "CNY";
    },
  ],
  [
    "missing required SKU",
    (v) => {
      v.extProps.requestBody.schema.properties.lines.items.required = [
        "quantity",
        "unitPrice",
      ];
    },
  ],
  [
    "fractional quantity allowed",
    (v) => {
      v.extProps.requestBody.schema.properties.lines.items.properties.quantity.type =
        "number";
    },
  ],
  [
    "weakened array bound",
    (v) => {
      v.extProps.requestBody.schema.properties.lines.maxItems = 21;
    },
  ],
  [
    "missing response description",
    (v) => {
      delete v.extProps.responses[0].schema.properties.items.items.properties
        .sku.description;
    },
  ],
  [
    "invented response envelope",
    (v) => {
      v.extProps.responses[0].schema.properties.data = { type: "object" };
    },
  ],
  [
    "missing error response",
    (v) => {
      v.extProps.responses.pop();
    },
  ],
  [
    "wrong example arithmetic",
    (v) => {
      const example = JSON.parse(v.fakeData);
      example.subtotal = 26;
      v.fakeData = JSON.stringify(example);
    },
  ],
]) {
  test(`rejects ${name}`, () => {
    const value = validControl();
    change(value);
    assert.equal(verify(value).passed, false);
  });
}
