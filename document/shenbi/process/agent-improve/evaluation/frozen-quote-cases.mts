import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const workspaceRequire = createRequire(
  new URL("../../../../../locode-www/package.json", import.meta.url),
);
const ts = workspaceRequire("typescript");
export type FrozenQuoteCase = {
  id: string;
  body: unknown;
  expected?: Record<string, number>;
};

// Read the frozen assessor's literal test plan with TypeScript's parser. This is NOT an
// interpreter for generated source; it accepts only this bounded data expression grammar.
// Unsupported plan expressions fail closed instead of executing them or replacing the gold.
export function extractFrozenQuoteCases(
  source: string,
  expectedSha256: string,
): FrozenQuoteCase[] {
  const digest = createHash("sha256").update(source).digest("hex");
  if (digest !== expectedSha256)
    throw new Error("Frozen assessor source digest changed.");
  const file = ts.createSourceFile(
    "frozen-assessor.mts",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const declarations = new Map<string, any>();
  function visit(node: any) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name))
      declarations.set(node.name.text, node.initializer);
    ts.forEachChild(node, visit);
  }
  visit(file);
  const quote = declarations.get("quote");
  if (!quote || !ts.isArrowFunction(quote))
    throw new Error("Frozen quote helper is unsupported.");
  const parameterNames = quote.parameters.map((param: any) => param.name.text);
  if (parameterNames.join(",") !== "quantity,unitPrice,productId")
    throw new Error("Frozen quote parameter mapping changed.");
  const unwrap = (node: any) =>
    ts.isParenthesizedExpression(node) ? node.expression : node;
  const quoteBody = unwrap(quote.body);
  if (
    !ts.isObjectLiteralExpression(quoteBody) ||
    quoteBody.properties.length !== 3 ||
    quoteBody.properties.some(
      (prop: any) => !ts.isShorthandPropertyAssignment(prop),
    ) ||
    quoteBody.properties.map((prop: any) => prop.name.text).join(",") !==
      "productId,quantity,unitPrice"
  ) {
    throw new Error("Frozen quote body mapping changed.");
  }
  let valuesRead = 0;
  function read(node: any, depth = 0): any {
    if (!node || depth > 15 || ++valuesRead > 1000)
      throw new Error("Frozen test plan exceeded bounded literal grammar.");
    if (ts.isStringLiteral(node)) return node.text;
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (
      ts.isPrefixUnaryExpression(node) &&
      node.operator === ts.SyntaxKind.MinusToken &&
      ts.isNumericLiteral(node.operand)
    ) {
      return -Number(node.operand.text);
    }
    if (ts.isArrayLiteralExpression(node))
      return node.elements.map((item: any) => read(item, depth + 1));
    if (ts.isObjectLiteralExpression(node)) {
      const object: Record<string, unknown> = Object.create(null);
      for (const prop of node.properties) {
        if (
          !ts.isPropertyAssignment(prop) ||
          (!ts.isIdentifier(prop.name) &&
            !ts.isStringLiteral(prop.name) &&
            !ts.isNumericLiteral(prop.name))
        ) {
          throw new Error(
            "Frozen test plan object must have literal keys/values.",
          );
        }
        object[prop.name.text] = read(prop.initializer, depth + 1);
      }
      return object;
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "quote" &&
      node.arguments.length <= 3
    ) {
      const values = quote.parameters.map((param: any, index: number) =>
        read(node.arguments[index] ?? param.initializer, depth + 1),
      );
      return {
        productId: values[2],
        quantity: values[0],
        unitPrice: values[1],
      };
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "Array" &&
      node.expression.name.text === "from" &&
      node.arguments.length === 2
    ) {
      const length = read(node.arguments[0], depth + 1).length;
      const callback = node.arguments[1];
      if (
        !Number.isInteger(length) ||
        length < 0 ||
        length > 50 ||
        !ts.isArrowFunction(callback) ||
        callback.parameters.length !== 0
      ) {
        throw new Error("Frozen Array.from expression is unsupported.");
      }
      return Array.from({ length }, () => read(callback.body, depth + 1));
    }
    throw new Error("Frozen test plan has an unsupported expression.");
  }
  const result = read(declarations.get("cases"));
  if (
    !Array.isArray(result) ||
    result.length !== 18 ||
    new Set(result.map((item) => item.id)).size !== 18
  ) {
    throw new Error(
      "Frozen test plan must contain the original 18 distinct cases.",
    );
  }
  return result;
}
