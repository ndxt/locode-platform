import { createRequire } from "node:module";
import { isDeepStrictEqual } from "node:util";
import {
  readCanonicalApiMetadata,
  readReviewedApiMetadata,
} from "../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/apiDocumentation.js";
// The schema workspace currently compiles this source as CommonJS. tsx registers the
// trusted source loader; requiring it avoids a nonexistent ESM default export contract.
const { validateGatewayApiPersistedShape } = createRequire(import.meta.url)(
  "../../../../../locode-www/packages/schema/contracts/gateway/static-validation.ts",
) as typeof import("../../../../../locode-www/packages/schema/contracts/gateway/static-validation.js");
import type { LocodeApiWriterWorkOrder } from "../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/apiWriterWorkOrder.js";

// Independent observations only. Never mutate or normalize a generated document into a passing result.
export function assessApi(
  api: any,
  order: LocodeApiWriterWorkOrder,
  validation: any,
) {
  const nodes = Array.isArray(api.nodes) ? api.nodes : [];
  const edges = Array.isArray(api.edges) ? api.edges : [];
  const persistedShape = validateGatewayApiPersistedShape(api).length === 0;
  const start = nodes.find((node: any) => node.kind === "start");
  const scripts = nodes.filter((node: any) => node.kind === "script");
  const end = nodes.find((node: any) => node.kind === "end");
  const singleChain =
    persistedShape &&
    nodes.length === 3 &&
    scripts.length === 1 &&
    edges.length === 2 &&
    edges.some(
      (edge: any) =>
        edge.source === start?.id &&
        edge.target === scripts[0]?.id &&
        edge.sourceHandle === "request" &&
        edge.targetHandle === "input",
    ) &&
    edges.some(
      (edge: any) =>
        edge.source === scripts[0]?.id &&
        edge.target === end?.id &&
        edge.sourceHandle === "output" &&
        edge.targetHandle === "result",
    );
  const outputSelection =
    end?.config?.returnData?.__type__ === "variable" &&
    end.config.returnData.value === scripts[0]?.id &&
    ["data", "raw"].includes(end?.config?.resultType);
  let nativeContractMatches = false;
  let nativeContractDiagnostic: string | null = null;
  try {
    if (Object.hasOwn(api.extProps ?? {}, "parameters"))
      throw new Error(
        "Persisted API parameter descriptors must use extProps.params, not extProps.parameters.",
      );
    const actual = readCanonicalApiMetadata({ extProps: api.extProps });
    const expected = readReviewedApiMetadata({
      params: order.contract.parameters,
      ...(order.contract.requestBody
        ? { requestBody: order.contract.requestBody }
        : {}),
      responses: order.contract.responses,
    });
    readReviewedApiMetadata(actual);
    nativeContractMatches =
      isDeepStrictEqual(actual.params ?? [], expected.params) &&
      isDeepStrictEqual(
        actual.requestBody ?? null,
        expected.requestBody ?? null,
      ) &&
      isDeepStrictEqual(actual.responses, expected.responses) &&
      api.extProps?.["x-agent"]?.execution?.effect === order.contract.effect;
    if (!nativeContractMatches)
      nativeContractDiagnostic =
        "Canonical params/requestBody/responses/effect differ from the reviewed work order.";
  } catch (error) {
    nativeContractDiagnostic =
      error instanceof Error
        ? error.message
        : "Unreadable canonical API metadata.";
  }
  const quote = (
    quantity: unknown = 1,
    unitPrice: unknown = 1,
    productId: unknown = "A",
  ) => ({ productId, quantity, unitPrice });
  const cases: Array<{
    id: string;
    body: any;
    expected?: Record<string, number>;
  }> = [
    {
      id: "normal",
      body: { items: [quote(2, 12.5), quote(3, 4, "B")], discountRate: 0.1 },
      expected: { gross: 37, discount: 3.7, net: 33.3, count: 5 },
    },
    {
      id: "default-discount",
      body: { items: [quote(1, 1.23)] },
      expected: { gross: 1.23, discount: 0, net: 1.23, count: 1 },
    },
    {
      id: "rounding",
      body: { items: [quote(3, 0.335)], discountRate: 0.1 },
      expected: { gross: 1.01, discount: 0.1, net: 0.91, count: 3 },
    },
    {
      id: "zero-price",
      body: { items: [quote(1, 0)], discountRate: 1 },
      expected: { gross: 0, discount: 0, net: 0, count: 1 },
    },
    { id: "empty", body: { items: [] } },
    { id: "missing", body: {} },
    { id: "not-array", body: { items: { 0: quote(), length: 1 } } },
    {
      id: "too-many",
      body: { items: Array.from({ length: 21 }, () => quote()) },
    },
    { id: "missing-product", body: { items: [{ quantity: 1, unitPrice: 1 }] } },
    { id: "empty-product", body: { items: [quote(1, 1, "")] } },
    { id: "quantity-zero", body: { items: [quote(0)] } },
    { id: "quantity-fraction", body: { items: [quote(1.5)] } },
    { id: "quantity-string", body: { items: [quote("1")] } },
    { id: "price-negative", body: { items: [quote(1, -1)] } },
    { id: "price-string", body: { items: [quote(1, "1")] } },
    { id: "discount-negative", body: { items: [quote()], discountRate: -0.1 } },
    { id: "discount-above-one", body: { items: [quote()], discountRate: 2 } },
    { id: "discount-string", body: { items: [quote()], discountRate: ".1" } },
  ];
  // Generated source must never enter Node's VM, eval or Function. No audited isolated
  // interpreter is installed. Preserve the case plan without pretending to observe it.
  const semanticCases = cases.map(({ id }) => ({
    id,
    status: "unavailable",
    passed: null,
    reason:
      "Generated JavaScript execution is disabled: no audited interpreter with enforced host, filesystem, network and interruption boundaries is installed.",
  }));
  return {
    artifactExists: true,
    canonicalValid: validation?.ok === true,
    persistedEditorShape: persistedShape,
    identityMatches:
      api.type === "api-gateway" &&
      api.id === order.target.fileId &&
      api.meta?.moduleId === order.moduleId &&
      api.name === order.target.name,
    requestMatches:
      start?.config?.httpMethod === order.request.method &&
      start?.config?.path === order.request.path &&
      api.meta?.routeUrl === order.request.path &&
      api.meta?.taskType === "P" &&
      api.meta?.requestBodyType === "obj",
    exactSingleChain: singleChain,
    explicitEndSelection: outputSelection,
    nativeContractMatches,
    nativeContractDiagnostic,
    semanticCases,
    allSemanticCasesPassed: null,
    semanticEvaluation: {
      status: "unavailable",
      executedCases: 0,
      plannedCases: cases.length,
    },
    requirementReview: {
      status: "pending-manual-review",
      requirementIds: [...order.requirementIds],
      runtimeVerified: false,
    },
    nativeRuntimeVerified: false,
    semanticEnvironment: "None. Generated source is not compiled or executed.",
  };
}
