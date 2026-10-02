import assert from 'node:assert/strict';
import { builtinModules } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import * as ts from 'typescript';

// Node-based tests otherwise accept imports that crash Vite's browser entry.
test('browser entry local dependency graph does not import Node builtins', async () => {
  const visited = new Set<string>();
  const builtins = new Set(builtinModules.map((name) => name.replace(/^node:/, '')));
  async function visit(url: URL, chain: string[]): Promise<void> {
    if (visited.has(url.href)) return;
    visited.add(url.href);
    const source = ts.createSourceFile(
      fileURLToPath(url),
      await readFile(url, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const imports: string[] = [];
    function collect(node: ts.Node): void {
      if (
        ts.isImportDeclaration(node) &&
        !node.importClause?.isTypeOnly &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const bindings = node.importClause?.namedBindings;
        if (
          !node.importClause?.name &&
          bindings &&
          ts.isNamedImports(bindings) &&
          bindings.elements.length > 0 &&
          bindings.elements.every((item) => item.isTypeOnly)
        )
          return;
        imports.push(node.moduleSpecifier.text);
      } else if (
        ts.isExportDeclaration(node) &&
        !node.isTypeOnly &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        if (
          node.exportClause &&
          ts.isNamedExports(node.exportClause) &&
          node.exportClause.elements.length > 0 &&
          node.exportClause.elements.every((item) => item.isTypeOnly)
        )
          return;
        imports.push(node.moduleSpecifier.text);
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        imports.push(node.arguments[0].text);
      }
      ts.forEachChild(node, collect);
    }
    collect(source);
    for (const specifier of imports) {
      assert.ok(
        !specifier.startsWith('node:') && !builtins.has(specifier),
        `${chain.join(' -> ')} -> ${specifier}`,
      );
      if (specifier.startsWith('.')) {
        const dependency = new URL(specifier.replace(/\.js$/, '.ts'), url);
        await visit(dependency, [...chain, specifier]);
      }
    }
  }
  await visit(new URL('../src/browser.ts', import.meta.url), ['browser.ts']);
});
