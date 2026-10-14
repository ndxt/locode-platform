import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = new URL('../../../../../../', import.meta.url);
test('offline canonical validation agrees on valid, missing and incompatible numeric scale', () => {
  const source = JSON.parse(
    readFileSync(
      new URL(
        'locode-platform-core/src/test/resources/ontology/acceptance/oil-outbound-candidate.ontology.json',
        root,
      ),
      'utf8',
    ),
  );
  const temp = mkdtempSync(join(tmpdir(), 'ontology-numeric-'));
  try {
    for (const [type, scale, expected] of [
      ['number', 2, 0],
      ['number', undefined, 0],
      ['integer', 0, 0],
      ['integer', 2, 1],
      ['string', 2, 1],
      ['number', -1, 1],
      ['number', 19, 1],
      ['number', 1.5, 1],
    ] as const) {
      const model = structuredClone(source);
      model.objects[1].properties[4].type = type;
      model.objects[1].properties[4].scale = scale;
      const path = join(temp, 'case.ontology.json');
      writeFileSync(path, JSON.stringify(model));
      const result = spawnSync(
        process.execPath,
        [
          fileURLToPath(
            new URL('locode-www/skills/locode-ontology/scripts/validate-ontology-json.mjs', root),
          ),
          path,
          '--schema',
          fileURLToPath(
            new URL(
              'locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json',
              root,
            ),
          ),
        ],
        { encoding: 'utf8' },
      );
      assert.equal(result.status, expected, `${type}/${scale}: ${result.stderr}`);
    }
  } finally {
    rmSync(join(temp, 'case.ontology.json'), { force: true });
    rmdirSync(temp);
  }
});
