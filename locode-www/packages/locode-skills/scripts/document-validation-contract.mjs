import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

/** Portable distribution of the editor/MCP rule source, never a separately maintained checker. */
export async function documentValidationContract({ check = true } = {}) {
  const target = new URL('../../../skills/locode/scripts/document-validation.mjs', import.meta.url);
  const result = await build({
    absWorkingDir: fileURLToPath(new URL('../../../', import.meta.url)),
    entryPoints: [fileURLToPath(new URL('../../schema/validation/index.ts', import.meta.url))],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    legalComments: 'none',
    minify: true,
  });
  const compiled = result.outputFiles[0].text;
  if (/^import\s/m.test(compiled))
    throw new Error('Portable document validation has runtime imports.');
  const output =
    '// Generated from packages/schema/validation. Run validation:generate; do not edit.\n' +
    compiled;
  if (check) {
    if (readFileSync(target, 'utf8').replaceAll('\r\n', '\n') !== output) {
      throw new Error(
        'Document validation runtime drift; run pnpm --filter @locode2/skills validation:generate',
      );
    }
  } else writeFileSync(target, output);
}
