import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import {
  LOCODE_ID_GENERATE_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  LOCODE_SKILL_LIST_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_APPLY_PATCH_TOOL_NAME,
  LOCODE_INTERNAL_TOOLS,
} from '../src/toolDefinitions.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';

test('browser runtime excludes filesystem-backed skill tools', () => {
  const tools = createLocodeArtifactRuntimeTools({} as never);
  const names = tools.map((tool) => tool.name);

  assert.equal(names.includes(LOCODE_SKILL_LIST_TOOL_NAME), false);
  assert.equal(names.includes(LOCODE_SKILL_READ_TOOL_NAME), false);
  assert.equal(names.includes(LOCODE_ID_GENERATE_TOOL_NAME), true);
});

test('file operation commit refreshes the host before a copied target is read', async () => {
  let visibleCopy = false;
  let failCommit = false;
  let refreshes = 0;
  const result = { status: 'completed', revision: '12', committed: [{ createdNodeIds: ['copy'] }] };
  const tools = createLocodeArtifactRuntimeTools(
    {
      applicationId: 'app1',
      commitFileOperationStage: async () => {
        if (failCommit) throw new Error('stale stage');
        return result;
      },
    } as never,
    {
      refreshWorkspace: async () => {
        await Promise.resolve();
        visibleCopy = true;
        refreshes += 1;
      },
    },
  );
  const commit = tools.find((tool) => tool.name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME)!;
  const committed = await finishRuntimeDictionaryTool(
    commit,
    { stageId: 'copy-stage' },
    'allow',
    () => {},
  );
  assert.equal(committed.isError, undefined);
  assert.equal(visibleCopy, true, 'The next edit delegation must see the copied target');
  assert.deepEqual(JSON.parse(committed.content), result);
  assert.equal(refreshes, 1);
  failCommit = true;
  const failed = await finishRuntimeDictionaryTool(
    commit,
    { stageId: 'stale-stage' },
    'allow',
    () => {},
  );
  assert.equal(failed.isError, true);
  assert.equal(refreshes, 1, 'Failed commits must not masquerade as successful workspace changes');
});

test('all tool enum schemas declare an explicit type for strict providers', () => {
  const invalidPaths: string[] = [];

  const visit = (value: unknown, path: string): void => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    const schema = value as Record<string, unknown>;
    if (Array.isArray(schema.enum) && schema.type === undefined) {
      invalidPaths.push(path);
    }
    Object.entries(schema).forEach(([key, item]) => visit(item, `${path}.${key}`));
  };

  for (const tool of LOCODE_INTERNAL_TOOLS) {
    visit(tool.inputSchema, tool.name);
  }

  assert.deepEqual(invalidPaths, []);
});

test('application-map planning exposes the complete surface and menu-tree patch contract to models', () => {
  const tool = LOCODE_INTERNAL_TOOLS.find(
    (candidate) => candidate.name === LOCODE_APPLICATION_MAP_PLAN_APPLY_PATCH_TOOL_NAME,
  );
  assert.ok(tool);
  const patch = tool.inputSchema.properties?.patch as {
    required?: string[];
    additionalProperties?: boolean;
    properties?: Record<string, unknown>;
  };
  assert.deepEqual(patch.required, ['patchId', 'expectedProposalRevision', 'node']);
  assert.equal(patch.additionalProperties, false);
  assert.ok(patch.properties?.node);
  assert.ok(patch.properties?.edges);
  assert.ok(patch.properties?.implementationResources);

  const node = patch.properties?.node as {
    properties?: Record<string, unknown>;
  };
  const edges = patch.properties?.edges as {
    items?: { properties?: Record<string, unknown> };
  };
  assert.ok(node.properties?.kind);
  assert.ok(node.properties?.surfaceKind);
  assert.ok(node.properties?.features);
  assert.ok(node.properties?.items);
  assert.ok(edges.items?.properties?.sourceFeatureId);
  assert.ok(edges.items?.properties?.sourceMenuItemId);
  assert.equal(edges.items?.properties?.presentation, undefined);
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
    'locode-application-map',
    'locode-page',
    'locode-page-theme',
  ]);
  assert.equal(
    blocked.issues?.[0]?.installCommand,
    'npx --yes @locode2/skills@1.0.4 install --client <codex|opencode|claude-code>',
  );
  assert.match(blocked.issues?.[0]?.message ?? '', /@locode2\/skills@1\.0\.4/);

  for (const name of ['locode', 'locode-application-map', 'locode-page', 'locode-page-theme']) {
    provider.readSkills.add(name);
  }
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

test('confirmed metadata writes fail closed until locode and locode-db are read', async () => {
  let called = false;
  const service = {
    applicationId: 'app1',
    updateDatabaseMetadataColumns: async () => {
      called = true;
      return { operation: 'update_metadata_columns', confirmed: true };
    },
  };
  const blocked = (await executeLocodeArtifactTool(
    service as never,
    LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
    {
      tableId: 'table1',
      updates: [{ columnName: 'ID', autoCreateRule: 'U' }],
      confirmWrite: true,
    },
  )) as { ok?: boolean; issues?: Array<{ requiredSkills?: string[] }> };

  assert.equal(called, false);
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.issues?.[0]?.requiredSkills, ['locode', 'locode-db']);

  const provider = {
    list: () => [],
    read: () => '',
    readSkills: new Set(['locode', 'locode-db']),
  };
  const result = (await executeLocodeArtifactTool(
    service as never,
    LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
    {
      tableId: 'table1',
      updates: [{ columnName: 'ID', autoCreateRule: 'U' }],
      confirmWrite: true,
    },
    provider,
  )) as { confirmed?: boolean };

  assert.equal(called, true);
  assert.equal(result.confirmed, true);
});

test('dictionary runtime writes require permission and refresh only after confirmed success', async () => {
  let serviceCalls = 0;
  let permissionRequests = 0;
  let refreshes = 0;
  const successes: Array<{ toolName: string; input: unknown; result: unknown }> = [];
  let failWrite = false;
  const service = {
    applicationId: 'app1',
    createDictionary: async (input: { confirmWrite?: boolean }) => {
      serviceCalls += 1;
      if (failWrite) throw new Error('write failed');
      return {
        operation: 'create',
        confirmed: input.confirmWrite === true,
        requiresConfirmation: input.confirmWrite !== true,
        catalogCode: 'ATT_TYPE',
      };
    },
    updateDictionary: async (input: { confirmWrite?: boolean }) => ({
      operation: 'update',
      confirmed: input.confirmWrite === true,
      requiresConfirmation: input.confirmWrite !== true,
      catalogCode: 'ATT_TYPE',
    }),
  };
  const tools = createLocodeArtifactRuntimeTools(service as never, {
    skillProvider: {
      list: () => [],
      read: () => '',
      readSkills: new Set(['locode']),
    },
    refreshWorkspace: () => {
      refreshes += 1;
    },
    onConfirmedWriteSuccess: (event) => {
      successes.push(event);
    },
  });
  const createTool = tools.find((tool) => tool.name === LOCODE_DICTIONARY_CREATE_TOOL_NAME);
  const updateTool = tools.find((tool) => tool.name === LOCODE_DICTIONARY_UPDATE_TOOL_NAME);
  assert.ok(createTool);
  assert.ok(updateTool);
  assert.equal(createTool.effects?.external, 'write');
  assert.equal(updateTool.effects?.external, 'write');

  const input = {
    applicationId: 'app1',
    catalogCode: 'ATT_TYPE',
    catalogName: '申请类别',
    catalogType: 'L',
  };
  const preview = await finishRuntimeDictionaryTool(createTool, input, 'allow', () => {
    permissionRequests += 1;
  });
  assert.equal(preview.isError, undefined);
  assert.equal(permissionRequests, 0);
  assert.equal(serviceCalls, 1);
  assert.equal(refreshes, 0);
  assert.equal(successes.length, 0);

  const denied = await finishRuntimeDictionaryTool(
    createTool,
    { ...input, confirmWrite: true },
    'deny',
    () => {
      permissionRequests += 1;
    },
  );
  assert.equal(denied.isError, true);
  assert.equal(permissionRequests, 1);
  assert.equal(serviceCalls, 1);
  assert.equal(refreshes, 0);

  const confirmed = await finishRuntimeDictionaryTool(
    createTool,
    { ...input, confirmWrite: true },
    'allow',
    () => {
      permissionRequests += 1;
    },
  );
  assert.equal(confirmed.isError, undefined);
  assert.equal(serviceCalls, 2);
  assert.equal(refreshes, 1);
  assert.equal(successes.length, 1);
  assert.equal(successes[0]?.toolName, LOCODE_DICTIONARY_CREATE_TOOL_NAME);

  failWrite = true;
  const failed = await finishRuntimeDictionaryTool(
    createTool,
    { ...input, confirmWrite: true },
    'allow',
    () => {
      permissionRequests += 1;
    },
  );
  assert.equal(failed.isError, true);
  assert.equal(refreshes, 1);
  assert.equal(successes.length, 1);
});

async function finishRuntimeDictionaryTool(
  tool: ReturnType<typeof createLocodeArtifactRuntimeTools>[number],
  input: unknown,
  behavior: 'allow' | 'deny',
  onPermission: () => void,
) {
  const iterator = tool.execute(input, {
    toolUseId: 'tool-use-dictionary',
    agentId: 'agent-dictionary',
    services: {
      sessionId: 'session-dictionary',
      currentDirectory: '',
      permissionChannel: {
        async *request() {
          onPermission();
          yield* [];
          return { behavior, ...(behavior === 'deny' ? { message: 'denied' } : {}) };
        },
      },
    },
  } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  return step.value;
}

for (const [toolName, method] of [
  [LOCODE_ARTIFACT_COMMIT_TOOL_NAME, 'commitStage'],
  [LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME, 'commitFileOperationStage'],
  [LOCODE_MENU_COMMIT_TOOL_NAME, 'commitMenuStage'],
] as const) {
  test(`${toolName} rejects without IO and preserves successful receipts when refresh fails`, async () => {
    let commits = 0;
    let refreshes = 0;
    let permissions = 0;
    let commitFailure = false;
    const receipt = {
      stageId: 'stage',
      revision: '42',
      status: 'completed',
      committed: ['saved'],
      warnings: ['original'],
    };
    const tool = createLocodeArtifactRuntimeTools(
      {
        applicationId: 'app1',
        [method]: async () => {
          if (commitFailure) throw new Error('backend rejected');
          commits += 1;
          return receipt;
        },
      } as never,
      {
        refreshWorkspace: async () => {
          refreshes += 1;
          throw new Error('offline');
        },
      },
    ).find((candidate) => candidate.name === toolName)!;
    const denied = await finishRuntimeDictionaryTool(tool, { stageId: 'stage' }, 'deny', () => {
      permissions += 1;
    });
    assert.equal(denied.isError, true);
    assert.equal(permissions, 1);
    assert.equal(commits, 0);
    assert.equal(refreshes, 0);
    const allowed = await finishRuntimeDictionaryTool(tool, { stageId: 'stage' }, 'allow', () => {
      permissions += 1;
    });
    assert.equal(allowed.isError, undefined);
    assert.equal(commits, 1);
    const output = JSON.parse(allowed.content);
    assert.equal(output.revision, receipt.revision);
    assert.deepEqual(output.committed, receipt.committed);
    if (toolName !== LOCODE_MENU_COMMIT_TOOL_NAME) {
      assert.equal(refreshes, 1);
      assert.equal(output.warnings[0], 'original');
      assert.match(output.warnings[1], /不要重复提交/);
    }
    commitFailure = true;
    const failed = await finishRuntimeDictionaryTool(tool, { stageId: 'stage' }, 'allow', () => {});
    assert.equal(failed.isError, true);
    assert.equal(commits, 1);
    assert.equal(refreshes, toolName !== LOCODE_MENU_COMMIT_TOOL_NAME ? 1 : 0);
  });
}
