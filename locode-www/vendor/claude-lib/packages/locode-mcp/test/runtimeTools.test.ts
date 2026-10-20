import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import {
  LOCODE_ID_GENERATE_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  LOCODE_SKILL_LIST_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
  LOCODE_INTERNAL_TOOLS,
} from '../src/toolDefinitions.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { workspaceCommitFailure } from '../src/workspaceCommitFailure.js';
import { LocodePartialWriteError } from '../src/partialWrite.js';

test('publication admission preserves real bounded issue totals before skills, permission or backend access', async () => {
  let publications = 0;
  let permissions = 0;
  const tool = createLocodeArtifactRuntimeTools({
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'app1',
    publishArtifact: async () => {
      publications++;
      return { ok: true };
    },
  } as never).find((tool) => tool.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME)!;
  const result = await finishRuntimeDictionaryTool(
    tool,
    {
      applicationId: 'app1',
      fileId: 7,
      fileType: 'db',
      confirmPublish: 'yes',
      expectedDraftDigest: 7,
      unknownOne: 'private-value',
      unknownTwo: 'private-value',
    },
    'allow',
    () => {
      permissions++;
    },
  );
  assert.equal(result.isError, true);
  const diagnostic = result.data as {
    issueCount: number;
    issuesTruncated: boolean;
    issues: string[];
  };
  assert.equal(diagnostic.issueCount, 6);
  assert.equal(diagnostic.issuesTruncated, true);
  assert.equal(diagnostic.issues.length, 4);
  assert.ok(!JSON.stringify(result).includes('private-value'));
  assert.equal(permissions, 0);
  assert.equal(publications, 0);
});

test('metadata verification failure retains original stage and receipt state without echoing draft bodies', async () => {
  const tools = createLocodeArtifactRuntimeTools({
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    saveApiContractMetadata: async () => {
      throw new LocodePartialWriteError(new Error('Metadata readback unavailable'), {
        completedCount: 1,
        failureTarget: 'API documentation metadata readback',
        result: {
          fileId: 'api1',
          stageId: 'original-stage',
          savedTo: 'draft',
          verified: false,
          writeAcknowledged: true,
          canonicalMetadata: { privateDraft: 'do-not-echo' },
          result: { largeDraft: 'do-not-echo' },
        },
      });
    },
  } as never);
  const tool = tools.find((tool) => tool.name === LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME)!;
  const result = await finishRuntimeDictionaryTool(
    tool,
    { fileId: 'api1', reviewedMetadata: { optDesc: 'Reviewed' } },
    'allow',
    () => {},
  );
  assert.equal(result.isError, true);
  const diagnostic = JSON.parse(result.content);
  assert.equal(diagnostic.stageId, 'original-stage');
  assert.equal(diagnostic.fileId, 'api1');
  assert.equal(diagnostic.writeAcknowledged, true);
  assert.equal(diagnostic.verified, false);
  assert.equal(diagnostic.completedCount, 1);
  assert.equal(result.content.includes('do-not-echo'), false);
});

test('artifact verification targets come only from successful stage and committed results', () => {
  const tools = createLocodeArtifactRuntimeTools({} as never);
  const stage = tools.find((tool) => tool.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!;
  const commit = tools.find((tool) => tool.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME)!;
  const input = { paths: ['/workspace/unrelated.page.json'] };
  assert.deepEqual(
    stage.taskTargets!(input, {
      content: '',
      data: {
        ok: true,
        stageId: 'stage1',
        artifacts: [{ path: '/workspace/fourth.page.json' }],
      },
    }),
    ['/workspace/fourth.page.json'],
  );
  assert.deepEqual(
    stage.taskTargets!(input, {
      content: '',
      data: {
        ok: false,
        artifacts: [{ path: '/workspace/fourth.page.json' }],
      },
    }),
    [],
  );
  assert.deepEqual(
    commit.taskTargets!(input, {
      content: '',
      data: {
        stageId: 'stage1',
        committed: [{ path: '/workspace/fourth.page.json' }, { fileId: 'unknown' }],
      },
    }),
    ['/workspace/fourth.page.json'],
  );
  assert.deepEqual(commit.taskTargets!(input, { content: '', data: { error: 'uncertain' } }), []);
});

test('embedded commit preserves the same structured recovery as the external MCP server', async () => {
  const failure = workspaceCommitFailure(new Error('receipt lost'), 'stage1', 'app1', {
    operationId: 'stage1',
    baseRevision: '4',
  });
  let refreshes = 0;
  const tools = createLocodeArtifactRuntimeTools(
    {
      withRequestSignal(signal: AbortSignal) {
        signal.throwIfAborted();
        return this;
      },
      applicationId: 'app1',
      commitStage: async () => {
        throw failure;
      },
    } as never,
    {
      refreshWorkspace: async () => {
        refreshes += 1;
      },
    },
  );
  const commit = tools.find((tool) => tool.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME)!;
  const result = await finishRuntimeDictionaryTool(
    commit,
    { stageId: 'stage1' },
    'allow',
    () => {},
  );
  assert.equal(result.isError, true);
  assert.deepEqual(result.data, { error: failure.diagnostic });
  assert.deepEqual(JSON.parse(result.content), failure.diagnostic);
  assert.equal(refreshes, 0);
});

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
      withRequestSignal(signal: AbortSignal) {
        signal.throwIfAborted();
        return this;
      },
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
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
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

  for (const name of ['locode', 'locode-page', 'locode-page-theme']) {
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
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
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
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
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
      abortSignal: new AbortController().signal,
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
        withRequestSignal(signal: AbortSignal) {
          signal.throwIfAborted();
          return this;
        },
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

test('artifact commit reconciles only file IDs from its native receipt before refreshing the workspace', async () => {
  const events: string[] = [];
  const tool = createLocodeArtifactRuntimeTools(
    {
      withRequestSignal(signal: AbortSignal) {
        signal.throwIfAborted();
        return this;
      },
      applicationId: 'app1',
      commitStage: async () => ({
        stageId: 'stage-b15',
        revision: '42',
        status: 'completed',
        committed: [
          { fileId: 'b15-requirements', path: 'requirements/B15.md' },
          { fileId: 'b15-plan', path: 'B15_plan.md' },
        ],
      }),
    } as never,
    {
      reconcileCommittedArtifacts: async (fileIds) => {
        events.push(`reconcile:${fileIds.join(',')}`);
      },
      refreshWorkspace: async () => {
        events.push('refresh');
      },
    },
  ).find((candidate) => candidate.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME)!;

  const result = await finishRuntimeDictionaryTool(
    tool,
    { stageId: 'stage-b15' },
    'allow',
    () => {},
  );

  assert.equal(result.isError, undefined);
  assert.deepEqual(events, ['reconcile:b15-requirements,b15-plan', 'refresh']);
});

test('batch verifier reads the persisted draft and validates that content instead of the local proposal', async () => {
  const intended = {
    id: 'api-1',
    name: 'API',
    type: 'api-gateway',
    nodes: [],
    edges: [],
    description: 'field is required',
  };
  const stored = { ...intended, description: '' };
  const reads: unknown[] = [];
  const validations: unknown[] = [];
  const tools = createLocodeArtifactRuntimeTools({
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    readFile: async (input: unknown) => {
      reads.push(input);
      return { ref: { fileId: 'api-1', fileType: 'api', moduleId: 'module-1' }, content: stored };
    },
    applicationId: 'app1',
    observedProjectGeneration: () => '7',
    validateArtifactsWithContext: async (artifacts: unknown[]) => {
      validations.push(artifacts);
      return { ok: true, issues: [] };
    },
  } as never);
  const verifier = tools.find(
    (tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  )!.taskVerification!;
  const services = {
    workspace: {
      cwd: () => '/workspace',
      resolvePath: async (path: string) => path,
      readTextWithMetadata: async () => ({ exists: true, content: JSON.stringify(intended) }),
    },
    currentDirectory: '/workspace',
    abortSignal: new AbortController().signal,
  } as never;
  assert.equal(verifier.supports('/workspace/api.api.json'), true);
  assert.equal(verifier.supports('/workspace/page.page.json'), true);
  assert.equal(verifier.supports('/workspace/readme.md'), true);
  assert.deepEqual(await verifier.prepare!('/workspace/api.api.json', services), intended);
  const evidence = await verifier.read('/workspace/api.api.json', services);
  assert.deepEqual(evidence.expected, intended);
  assert.deepEqual(evidence.actual, stored);
  assert.deepEqual(evidence.identity, {
    applicationId: 'app1',
    generation: '7',
    fileId: 'api-1',
    fileType: 'api',
    moduleId: 'module-1',
  });
  assert.equal(evidence.valid, true, 'Structural validity is separate from acceptance checks');
  assert.deepEqual(reads, [{ fileId: 'api-1', fileType: 'api' }]);
  assert.deepEqual((validations[0] as Array<{ content: unknown }>)[0]!.content, stored);
  assert.equal(
    tools.find((tool) => tool.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!.taskEffect,
    'prepare',
  );
  assert.equal(
    tools.find((tool) => tool.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME)!.taskEffect,
    'save',
  );
});

test('Markdown batch verification compares full local source with independently read backend source', async () => {
  const localSource = '# Plan\n\n- [ ] Check all artifacts\n';
  let remoteSource: unknown = '# Plan\n\n- [x] Check all artifacts\n';
  let exists = true;
  const reads: unknown[] = [];
  const tools = createLocodeArtifactRuntimeTools({
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    readFile: async (input: unknown) => {
      reads.push(input);
      return { ref: { fileId: 'doc-checkpoint', fileType: 'md' }, source: remoteSource };
    },
    applicationId: 'app1',
    observedProjectGeneration: () => '7',
    validateArtifactsWithContext: async () => {
      throw new Error('Markdown must not be parsed as JSON');
    },
  } as never);
  const verifier = tools.find(
    (tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  )!.taskVerification!;
  const services = {
    workspace: {
      cwd: () => '/workspace',
      resolvePath: async (path: string) => path,
      readTextWithMetadata: async () => ({ exists, content: localSource }),
    },
    currentDirectory: '/workspace',
    abortSignal: new AbortController().signal,
  } as never;
  assert.equal(await verifier.prepare!('/workspace/docs/plan.md', services), localSource);
  let evidence = await verifier.read('/workspace/docs/plan.md', services);
  assert.equal(evidence.expected, localSource);
  assert.deepEqual(evidence.identity, {
    applicationId: 'app1',
    generation: '7',
    fileId: 'doc-checkpoint',
    fileType: 'md',
  });
  assert.equal(evidence.actual, remoteSource);
  assert.notEqual(evidence.actual, evidence.expected);
  assert.deepEqual(reads, [{ path: 'docs/plan.md', fileType: 'md' }]);
  assert.match(evidence.details.join(' '), /doc-checkpoint/);
  remoteSource = localSource;
  evidence = await verifier.read('/workspace/docs/plan.md', services);
  assert.equal(evidence.actual, evidence.expected);
  remoteSource = undefined;
  await assert.rejects(verifier.read('/workspace/docs/plan.md', services), /source is unavailable/);
  exists = false;
  await assert.rejects(verifier.read('/workspace/docs/plan.md', services), /does not exist/);
  await assert.rejects(verifier.prepare!('/outside/plan.md', services), /outside the workspace/);
  assert.equal(reads.length, 3, 'Missing/outside local paths never trigger a remote read');
});

for (const [name, input] of [
  [
    'mcp__locode_db__revert_table',
    { resourceId: 'db-b', draftTableId: 'draft-b', confirmWrite: true, fingerprint: 'reviewed' },
  ],
  [
    'mcp__locode_db__publish_table',
    { resourceId: 'db-b', tableId: 'draft-b', confirmPublish: true, fingerprint: 'reviewed' },
  ],
] as const) {
  test(`${name} denied authorization performs zero service I/O and no refresh`, async () => {
    let calls = 0,
      refreshes = 0,
      permissions = 0;
    const service = new Proxy(
      {},
      {
        get() {
          calls++;
          throw new Error('service accessed before authorization');
        },
      },
    );
    const tool = createLocodeArtifactRuntimeTools(service as never, {
      refreshWorkspace: () => {
        refreshes++;
      },
    }).find((t) => t.name === name)!;
    const result = await finishRuntimeDictionaryTool(tool, input, 'deny', () => {
      permissions++;
    });
    assert.equal(result.isError, true);
    assert.equal(permissions, 1);
    assert.equal(calls, 0);
    assert.equal(refreshes, 0);
  });
}

for (const ref of [
  { fileId: '', fileType: 'api' },
  { fileId: 'wrong', fileType: 'api' },
  { fileId: 'api-1', fileType: 'page' },
]) {
  test(`batch verification rejects missing or mismatched backend identity ${JSON.stringify(ref)}`, async () => {
    let validations = 0;
    const tools = createLocodeArtifactRuntimeTools({
      withRequestSignal(signal: AbortSignal) {
        signal.throwIfAborted();
        return this;
      },
      readFile: async () => ({
        ref,
        content: { id: 'api-1', type: 'api-gateway', nodes: [], edges: [] },
      }),
      applicationId: 'app1',
      observedProjectGeneration: () => '7',
      validateArtifactsWithContext: async () => {
        validations++;
        return { ok: true, issues: [] };
      },
    } as never);
    const services = {
      workspace: {
        cwd: () => '/workspace',
        resolvePath: async (path: string) => path,
        readTextWithMetadata: async () => ({
          exists: true,
          content: JSON.stringify({ id: 'api-1', type: 'api-gateway', nodes: [], edges: [] }),
        }),
      },
      currentDirectory: '/workspace',
      abortSignal: new AbortController().signal,
    } as never;
    const verifier = tools.find(
      (tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
    )!.taskVerification!;
    await assert.rejects(verifier.read('/workspace/one.api.json', services), /identity/);
    assert.equal(validations, 0);
  });
}
