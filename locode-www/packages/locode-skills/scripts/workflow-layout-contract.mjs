import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import prettier from 'prettier';

/** Portable checker is generated from the same pure source used by the editor and MCP. */
export async function workflowLayoutContract({ check = true } = {}) {
  const source = new URL('../../workflow-layout/src/geometry.ts', import.meta.url);
  const target = new URL(
    '../../../skills/locode-flow/scripts/workflow-layout.mjs',
    import.meta.url,
  );
  const bundle = await build({
    absWorkingDir: fileURLToPath(new URL('../../../', import.meta.url)),
    entryPoints: [fileURLToPath(source)],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    legalComments: 'none',
    plugins: [
      {
        name: 'pure-workflow-schema',
        setup(builder) {
          // Only workflow layout contracts are needed; never pull in schema's full barrel.
          builder.onResolve({ filter: /^@shenbi\/schema$/ }, () => ({
            path: fileURLToPath(new URL('../../schema/types/workflow-layout.ts', import.meta.url)),
          }));
        },
      },
    ],
  });
  const compiled = bundle.outputFiles[0].text;
  if (/^import\s/m.test(compiled))
    throw new Error('Portable geometry checker must not have runtime imports.');
  const output = await prettier.format(
    '// Generated from shared workflow geometry and schema layout contracts. Do not edit by hand.\n' +
      compiled,
    { parser: 'babel', singleQuote: true, printWidth: 100 },
  );
  if (check) {
    if (readFileSync(target, 'utf8').replaceAll('\r\n', '\n') !== output)
      throw new Error(
        'Workflow geometry checker drift; run pnpm --filter @locode2/skills layout:generate',
      );
  } else writeFileSync(target, output);
}
