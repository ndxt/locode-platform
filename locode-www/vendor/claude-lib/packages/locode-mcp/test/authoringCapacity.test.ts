import test from 'node:test';
import assert from 'node:assert/strict';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { LOCODE_ID_GENERATE_TOOL_NAME } from '../src/toolDefinitions.js';
import { validateLocodeToolInput } from '../src/toolInputValidation.js';

test('identifier generation preserves the requested count and the actual SHA-256 capacity', async () => {
  const result = (await executeLocodeArtifactTool({} as never, LOCODE_ID_GENERATE_TOOL_NAME, {
    value: 'isolated-capacity-fixture',
    count: 101,
    length: 64,
  })) as { ids: string[] };
  assert.equal(result.ids.length, 101);
  assert.equal(new Set(result.ids).size, 101);
  assert.ok(result.ids.every((id) => /^[a-f0-9]{64}$/.test(id)));
  assert.throws(() =>
    validateLocodeToolInput(LOCODE_ID_GENERATE_TOOL_NAME, {
      value: 'isolated-capacity-fixture',
      length: 65,
    }),
  );
});
