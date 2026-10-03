import { readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';
import prettier from 'prettier';

for (const name of ['workflow-topology', 'workflow-flow-intent']) {
  const source = new URL('../packages/schema/types/' + name + '.ts', import.meta.url);
  const target = new URL('../skills/locode-flow/scripts/' + name + '.mjs', import.meta.url);
  const compiled = ts.transpileModule(readFileSync(source, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const output = await prettier.format(
    '// Generated from packages/schema/types/' + name + '.ts. Do not edit by hand.\n' + compiled,
    { parser: 'babel', singleQuote: true, printWidth: 100 },
  );
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8').replaceAll('\r\n', '\n') !== output)
      throw new Error(
        'Workflow shared contract drift; run node scripts/generate-workflow-topology-contract.mjs',
      );
  } else writeFileSync(target, output);
}
