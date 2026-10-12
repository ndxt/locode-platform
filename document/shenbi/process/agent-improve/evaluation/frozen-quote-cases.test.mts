import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { extractFrozenQuoteCases } from "./frozen-quote-cases.mjs";

test("extract the original 18 literal inputs and gold without executing source", async () => {
  const source = await readFile(
    new URL("./assess-api.mts", import.meta.url),
    "utf8",
  );
  const digest = createHash("sha256").update(source).digest("hex");
  const cases = extractFrozenQuoteCases(source, digest);
  assert.equal(cases.length, 18);
  assert.deepEqual(JSON.parse(JSON.stringify(cases[0])), {
    id: "normal",
    body: {
      items: [
        { productId: "A", quantity: 2, unitPrice: 12.5 },
        { productId: "B", quantity: 3, unitPrice: 4 },
      ],
      discountRate: 0.1,
    },
    expected: { gross: 37, discount: 3.7, net: 33.3, count: 5 },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(cases[2].expected)), {
    gross: 1.01,
    discount: 0.1,
    net: 0.91,
    count: 3,
  });
  assert.equal(
    (cases.find((item) => item.id === "too-many")?.body as any).items.length,
    21,
  );
  assert.equal(
    (cases.find((item) => item.id === "discount-negative")?.body as any)
      .discountRate,
    -0.1,
  );
  assert.throws(
    () => extractFrozenQuoteCases(source, "changed"),
    /digest changed/,
  );
  const hostile = source.replace("quote(2, 12.5)", "process.exit(1)");
  assert.throws(
    () =>
      extractFrozenQuoteCases(
        hostile,
        createHash("sha256").update(hostile).digest("hex"),
      ),
    /unsupported expression/,
  );
});
