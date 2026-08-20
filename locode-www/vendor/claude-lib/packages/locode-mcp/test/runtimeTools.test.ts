import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import {
  LOCODE_ID_GENERATE_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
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

test('artifact validation requires the matching Locode Skills before staging', async () => {
  const provider = {
    list: () => [],
    read: (name: string) => `# ${name}`,
    readSkills: new Set<string>(),
    nativeSkillsReady: () => false,
    bundleVersion: () => '1.0.4',
  };
  const service = {
    validateArtifacts: () => ({ ok: true, issues: [] }),
    stageArtifacts: async () => ({
      ok: true,
      issues: [],
      stageId: 'stage-should-not-be-used',
      artifacts: [],
    }),
  };
  const input = {
    artifacts: [
      {
        fileType: 'page',
        fileId: 'page-1',
        name: '页面',
        content: {
          id: 'page-1',
          name: '页面',
          body: { id: 'root', component: 'Container', children: [] },
        },
      },
    ],
  };
  const blocked = (await executeLocodeArtifactTool(
    service as never,
    LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
    input,
    provider,
  )) as {
    ok?: boolean;
    issues?: Array<{
      code?: string;
      requiredSkills?: string[];
      installCommand?: string;
      message?: string;
    }>;
  };
  assert.equal(blocked.ok, false);
  assert.equal(blocked.issues?.[0]?.code, 'LOCODE_SKILL_REQUIRED');
  assert.deepEqual(blocked.issues?.[0]?.requiredSkills, [
    'locode',
    'locode-page',
    'locode-page-theme',
  ]);
  assert.equal(
    blocked.issues?.[0]?.installCommand,
    'npx --yes @locode2/skills@1.0.4 install --client <codex|opencode|claude-code>',
  );
  assert.match(blocked.issues?.[0]?.message ?? '', /@locode2\/skills@1\.0\.4/);

  for (const name of ['locode', 'locode-page', 'locode-page-theme']) provider.readSkills.add(name);
  const allowed = (await executeLocodeArtifactTool(
    service as never,
    LOCODE_ARTIFACT_STAGE_TOOL_NAME,
    input,
    provider,
  )) as {
    stageId?: string;
  };
  assert.equal(allowed.stageId, 'stage-should-not-be-used');
});
