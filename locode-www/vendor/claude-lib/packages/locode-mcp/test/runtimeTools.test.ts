import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import {
  LOCODE_ID_GENERATE_TOOL_NAME,
  LOCODE_SKILL_LIST_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
} from '../src/toolDefinitions.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';

test('browser runtime excludes filesystem-backed skill tools', () => {
  const tools = createLocodeArtifactRuntimeTools({} as never);
  const names = tools.map((tool) => tool.name);

  assert.equal(names.includes(LOCODE_SKILL_LIST_TOOL_NAME), false);
  assert.equal(names.includes(LOCODE_SKILL_READ_TOOL_NAME), false);
  assert.equal(names.includes(LOCODE_ID_GENERATE_TOOL_NAME), true);
});

test('browser-safe id generation preserves the SHA-256 wire result', async () => {
  const result = (await executeLocodeArtifactTool({} as never, LOCODE_ID_GENERATE_TOOL_NAME, {
    value: 'abc',
  })) as { id?: string; ids?: string[] };

  assert.equal(result.id, 'ba7816bf8f01cfea414140');
  assert.deepEqual(result.ids, ['ba7816bf8f01cfea414140']);
});
