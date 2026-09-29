import { readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';
import prettier from 'prettier';

/** Portable checker is generated from the same pure source used by the editor and MCP. */
export async function workflowLayoutContract({ check = true } = {}) {
  const source = new URL('../../workflow-layout/src/geometry.ts', import.meta.url);
  const target = new URL(
    '../../../skills/locode-flow/scripts/workflow-layout.mjs',
    import.meta.url,
  );
  const compiled = ts.transpileModule(readFileSync(source, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  if (/^import\s/m.test(compiled))
    throw new Error('Portable geometry checker must not have runtime imports.');
  const output = await prettier.format(
    '// Generated from packages/workflow-layout/src/geometry.ts. Do not edit by hand.\n' + compiled,
    { parser: 'babel', singleQuote: true, printWidth: 100 },
  );
  if (check) {
    if (readFileSync(target, 'utf8').replaceAll('\r\n', '\n') !== output)
      throw new Error(
        'Workflow geometry checker drift; run pnpm --filter @locode2/skills layout:generate',
      );
  } else writeFileSync(target, output);
}
