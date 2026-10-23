import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

/** Generated runtime is portable; the shared TypeScript and JSON remain the only rule sources. */
export async function ontologyValidationContract({ check = true } = {}) {
  const target = new URL(
    '../../../skills/locode-ontology/scripts/ontology-validation.mjs',
    import.meta.url,
  );
  const result = await build({
    absWorkingDir: fileURLToPath(new URL('../../../', import.meta.url)),
    entryPoints: [
      fileURLToPath(new URL('../../schema/contracts/ontology/validation.ts', import.meta.url)),
    ],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    target: 'es2022',
    legalComments: 'none',
    minify: true,
  });
  const output =
    '// Generated from @shenbi/schema/ontology. Run ontology:generate; do not edit.\n' +
    result.outputFiles[0].text;
  if (check) {
    if (readFileSync(target, 'utf8').replaceAll('\r\n', '\n') !== output)
      throw new Error(
        'Ontology validation runtime drift; run pnpm --filter @locode2/skills ontology:generate',
      );
  } else writeFileSync(target, output);
}
