import { describe, expect, it, vi } from 'vitest';
import {
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_REVERT_TABLE_TOOL_NAME,
  LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
  LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
  LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
  LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME,
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  createLocodeDatabaseMcpTools,
} from '../packages/locode-bridge/src/locodeDatabaseMcpTools.js';
import {
  LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME,
  LOCODE_MENU_SYNC_GENERATED_MENUS_TOOL_NAME,
  createLocodeMenuMcpTools,
} from '../packages/locode-bridge/src/locodeMenuMcpTools.js';
import { resolveLocodeDatabaseMcpActiveFile } from '../packages/locode-bridge/src/locodeDatabaseAutoHydrate.js';
import { autoPermission, createTempWorkspace, createTestContainer, runTool } from './helpers.js';
import {
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_LIST_TOOL_NAME,
  LOCODE_DICTIONARY_READ_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
} from '../packages/locode-mcp/src/toolDefinitions.js';

describe('locode database MCP metadata sync tool', () => {
  it('keeps Locode runtime tool names unique when bridge and artifact tools are both enabled', async () => {
    const { dedupeRuntimeToolsByName } =
      await import('../packages/locode-bridge/src/runtimeHost.js');
    const bridgeTool = {
      name: LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
      description: 'Bridge draft column save tool through the editor host.',
      inputSchema: { type: 'object' },
    };
    const artifactDuplicateTool = {
      name: LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
      description: 'Artifact service duplicate draft column save tool.',
      inputSchema: { type: 'object' },
    };
    const artifactOnlyTool = {
      name: 'mcp__locode_artifact__mock_only',
      description: 'Artifact-only mock tool.',
      inputSchema: { type: 'object' },
    };

    expect(typeof dedupeRuntimeToolsByName).toBe('function');
    const tools = dedupeRuntimeToolsByName([
      bridgeTool,
      artifactDuplicateTool,
      artifactOnlyTool,
    ] as never);
    const names = tools.map((tool) => tool.name);

    expect(names).toEqual([
      LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
      'mcp__locode_artifact__mock_only',
    ]);
    expect(tools[0]).toBe(bridgeTool);
  });

  it('gates embedded metadata writes on successful Skill loads in the same session', async () => {
    const { createLocodeRuntimeToolRegistry, createLocodeSessionSkillReadiness } =
      await import('../packages/locode-bridge/src/runtimeHost.js');
    const readiness = createLocodeSessionSkillReadiness();
    const clearCache = vi.fn();
    const trackedSkills = readiness.trackSkillProvider({
      clearCache,
      async listSkills() {
        return [];
      },
      async loadSkill(name: string) {
        return { name, content: `# ${name}` };
      },
    } as never);
    const updateDatabaseMetadataColumns = vi.fn(async () => ({
      operation: 'update_metadata_columns',
      confirmed: true,
    }));
    const tools = createLocodeRuntimeToolRegistry({
      locodeArtifactService: {
        applicationId: 'app-1',
        updateDatabaseMetadataColumns,
      } as never,
      skillProviderForSession: readiness.providerForSession,
    }).createTools({ planMode: { enabled: false } } as never);
    const tool = tools.find(
      (candidate) => candidate.name === 'mcp__locode_db__update_metadata_columns',
    );
    if (!tool) throw new Error('metadata update tool not found');
    const workspace = await createTempWorkspace();
    try {
      const container = createTestContainer({ cwd: workspace.cwd });
      const input = {
        tableId: 'table-1',
        updates: [{ columnName: 'ID', autoCreateRule: 'U' }],
        confirmWrite: true,
      };
      const blocked = await runTool(tool, input, container);
      expect(blocked.result.data).toMatchObject({
        ok: false,
        issues: [{ requiredSkills: ['locode', 'locode-db'] }],
      });
      expect(updateDatabaseMetadataColumns).not.toHaveBeenCalled();

      const skillContext = {
        cwd: workspace.cwd,
        workspace: container.adapters.workspace,
        sessionId: container.sessionId,
      };
      await trackedSkills.loadSkill('locode', skillContext);
      await trackedSkills.loadSkill('locode-db', skillContext);

      trackedSkills.clearCache!();
      expect(clearCache).toHaveBeenCalledOnce();
      expect(readiness.providerForSession('another-session').readSkills.size).toBe(0);

      const allowed = await runTool(tool, input, container);
      expect(allowed.result.isError).toBeUndefined();
      expect(allowed.result.data).toMatchObject({ confirmed: true });
      expect(updateDatabaseMetadataColumns).toHaveBeenCalledTimes(1);
    } finally {
      await workspace.cleanup();
    }
  });

  it('registers the MCP-style metadata sync tool with the locode runtime tool registry', async () => {
    const { createLocodeRuntimeToolRegistry } =
      await import('../packages/locode-bridge/src/runtimeHost.js');
    const tools = createLocodeRuntimeToolRegistry({
      executeCommand: vi.fn(),
    }).createTools({
      planMode: { enabled: false },
    } as never);

    expect(tools.map((tool) => tool.name)).toContain(LOCODE_DB_SYNC_METADATA_TOOL_NAME);
    expect(tools.map((tool) => tool.name)).toContain(LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME);
    expect(tools.map((tool) => tool.name)).toContain(LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME);
    expect(tools.map((tool) => tool.name)).toContain(LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME);
    expect(tools.map((tool) => tool.name)).toContain(LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME);
    expect(tools.map((tool) => tool.name)).toContain(LOCODE_DB_PUBLISH_TABLE_TOOL_NAME);
    expect(
      tools.find((tool) => tool.name === LOCODE_DB_PUBLISH_TABLE_TOOL_NAME)?.deferLoading,
    ).toBe(true);
    expect(tools.find((tool) => tool.name === 'Skill')?.deferLoading).not.toBe(true);
    expect(tools.find((tool) => tool.name === 'TodoWrite')?.deferLoading).not.toBe(true);
  });

  it('exposes dictionary writes to normal agents but keeps design mode read-only', async () => {
    const { createLocodeRuntimeToolRegistry } =
      await import('../packages/locode-bridge/src/runtimeHost.js');
    const service = { applicationId: 'app-1' } as never;
    const normalNames = createLocodeRuntimeToolRegistry({
      locodeArtifactService: service,
      chatMode: 'assistant',
    })
      .createTools({ planMode: { enabled: false } } as never)
      .map((tool) => tool.name);
    const designNames = createLocodeRuntimeToolRegistry({
      locodeArtifactService: service,
      chatMode: 'design',
    })
      .createTools({ planMode: { enabled: true } } as never)
      .map((tool) => tool.name);

    expect(normalNames).toEqual(
      expect.arrayContaining([
        LOCODE_DICTIONARY_LIST_TOOL_NAME,
        LOCODE_DICTIONARY_READ_TOOL_NAME,
        LOCODE_DICTIONARY_CREATE_TOOL_NAME,
        LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
      ]),
    );
    expect(designNames).toEqual(
      expect.arrayContaining([LOCODE_DICTIONARY_LIST_TOOL_NAME, LOCODE_DICTIONARY_READ_TOOL_NAME]),
    );
    expect(designNames).not.toContain(LOCODE_DICTIONARY_CREATE_TOOL_NAME);
    expect(designNames).not.toContain(LOCODE_DICTIONARY_UPDATE_TOOL_NAME);
  });

  it('registers Locode menu MCP tools with the runtime tool registry', async () => {
    const { createLocodeRuntimeToolRegistry } =
      await import('../packages/locode-bridge/src/runtimeHost.js');
    const tools = createLocodeRuntimeToolRegistry({
      locodeDatabaseMcpTools: { executeCommand: vi.fn() },
      locodeMenuMcpTools: { executeCommand: vi.fn() },
    }).createTools({
      planMode: { enabled: false },
    } as never);

    expect(tools.map((tool) => tool.name)).toContain(LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME);
    expect(tools.map((tool) => tool.name)).toContain(LOCODE_MENU_SYNC_GENERATED_MENUS_TOOL_NAME);
  });

  it('registers the saved test-case runner tool when the editor runner bridge is available', async () => {
    const { createLocodeRuntimeToolRegistry } =
      await import('../packages/locode-bridge/src/runtimeHost.js');
    const tools = createLocodeRuntimeToolRegistry({
      runSavedTestCases: vi.fn(),
    }).createTools({
      planMode: { enabled: false },
    } as never);

    expect(tools.map((tool) => tool.name)).toContain('mcp__locode_test__run_saved_test_cases');
  });

  it('runs saved test cases after saving API test cases and returns the run summary', async () => {
    const { createLocodeArtifactRuntimeTools } =
      await import('../packages/locode-mcp/src/runtimeTools.js');
    const service = {
      saveApiTestCases: vi.fn(async () => ({
        fileId: 'api-1',
        savedCount: 1,
        replacedCount: 0,
        total: 1,
        stats: { total: 1, enabled: 1, passed: 0, failed: 0, skipped: 0, notRun: 1 },
        cases: [],
      })),
    };
    const refreshWorkspace = vi.fn(async () => undefined);
    const runSavedTestCases = vi.fn(async () => ({
      status: 'completed',
      totals: { total: 1, enabled: 1, passed: 1, failed: 0, skipped: 0, notRun: 0 },
      failures: [],
      targetResults: [],
    }));
    const tools = createLocodeArtifactRuntimeTools(
      service as never,
      {
        refreshWorkspace,
        runSavedTestCases,
      } as never,
    );
    const tool = tools.find((item) => item.name === 'mcp__locode_test__save_api_test_cases');
    if (!tool) throw new Error('save api test cases tool not found');
    const workspace = await createTempWorkspace();
    try {
      const { result } = await runTool(
        tool,
        {
          fileId: 'api-1',
          cases: [{ name: '接口静态检查', content: { kind: 'api-static', checks: ['graph'] } }],
        },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(refreshWorkspace).toHaveBeenCalledTimes(1);
      expect(runSavedTestCases).toHaveBeenCalledWith(
        expect.objectContaining({
          targetIds: ['api-1'],
          activate: true,
          waitForCompletion: true,
        }),
      );
      expect(refreshWorkspace.mock.invocationCallOrder[0]).toBeLessThan(
        runSavedTestCases.mock.invocationCallOrder[0] ?? 0,
      );
      expect(result.isError).toBeUndefined();
      expect(result.data).toMatchObject({
        fileId: 'api-1',
        testRun: { status: 'completed' },
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('calls the menu sync context host command', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => ({
        applicationId: 'app-1',
        menus: [],
        roles: [],
      }));
      const tool = getMenuTool(LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME, { executeCommand });

      const { result } = await runTool(
        tool,
        { resourceId: 'db1' },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('permission.menu.getSyncContext');
      expect(result.isError).toBeUndefined();
      expect(result.data).toMatchObject({ applicationId: 'app-1' });
    } finally {
      await workspace.cleanup();
    }
  });

  it('calls the generated menu sync host command', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => ({
        syncedMenuIds: ['menu-1'],
        createdMenuIds: ['menu-1'],
        updatedMenuIds: [],
        grantedMenuIds: [],
      }));
      const refreshWorkspace = vi.fn();
      const tool = getMenuTool(LOCODE_MENU_SYNC_GENERATED_MENUS_TOOL_NAME, {
        executeCommand,
        refreshWorkspace,
      });
      const payload = {
        menus: [{ id: 'menu-1', name: '菜单一', component: 'page-1' }],
        menuRoleGrants: [],
        openAfterSync: true,
      };

      const { result } = await runTool(tool, payload, createTestContainer({ cwd: workspace.cwd }));

      expect(executeCommand).toHaveBeenCalledWith('permission.menu.syncGeneratedMenus', payload);
      expect(refreshWorkspace).toHaveBeenCalledTimes(1);
      expect(result.isError).toBeUndefined();
      expect(result.data).toMatchObject({ syncedMenuIds: ['menu-1'] });
    } finally {
      await workspace.cleanup();
    }
  });

  it('uses the active DB file id when fileId is omitted', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => undefined);
      const tool = getSyncTool({
        executeCommand,
        getActiveFile: () => ({ fileId: '__db_resource__svc__context' }),
      });

      await runTool(
        tool,
        { resourceId: 'db1', tableNames: ['users'] },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.syncSingleTableMetadata', {
        resourceId: 'db1',
        fileId: '__db_resource__svc__context',
        tableName: 'users',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('uses the auto-hydrated DB context when the active editor file is not DB', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => undefined);
      const tool = getSyncTool({
        executeCommand,
        getActiveFile: () =>
          resolveLocodeDatabaseMcpActiveFile(
            { fileId: 'home-page', fileType: 'page' },
            { fileId: '__db_resource__svc-default__context', fileType: 'db' },
          ),
      });

      await runTool(
        tool,
        { resourceId: 'db1', tableNames: ['users'] },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.syncSingleTableMetadata', {
        resourceId: 'db1',
        fileId: '__db_resource__svc-default__context',
        tableName: 'users',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('calls the single-table sync host command and returns the metadata table id', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => ({
        metadata: {
          tables: [
            { id: 'meta-users', tableName: 'users' },
            { id: 'meta-orders', tableName: 'orders' },
          ],
        },
      }));
      const refreshWorkspace = vi.fn();
      const tool = getSyncTool({ executeCommand, refreshWorkspace });

      const { result } = await runTool(
        tool,
        { resourceId: 'db1', fileId: 'db-file-1', tableNames: ['users'] },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.syncSingleTableMetadata', {
        resourceId: 'db1',
        fileId: 'db-file-1',
        tableName: 'users',
      });
      expect(refreshWorkspace).toHaveBeenCalledWith({
        fileId: 'db-file-1',
        tableNames: ['users'],
        syncResult: expect.objectContaining({
          metadata: expect.objectContaining({
            tables: expect.any(Array),
          }),
        }),
      });
      expect(result.isError).toBeUndefined();
      expect(result.content).toContain('users: metadataTableId=meta-users');
      expect(result.data).toMatchObject({
        fileId: 'db-file-1',
        tableNames: ['users'],
        metadataTableIds: { users: 'meta-users' },
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('uses refreshed ER draft data to report metadata ids when the sync command returns no bundle', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => undefined);
      const refreshWorkspace = vi.fn(async () => ({
        fileId: '__db_resource__svc__context',
        document: { id: 'doc', nodes: [], edges: [], groups: [] },
        schemaBundle: {
          metadata: {
            tables: [{ id: 'meta-users-refreshed', tableName: 'users' }],
          },
        },
      }));
      const tool = getSyncTool({ executeCommand, refreshWorkspace });

      const { result } = await runTool(
        tool,
        { resourceId: 'db1', fileId: 'db-file-1', tableNames: ['users'] },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(result.content).toContain('Refreshed ER canvas file: __db_resource__svc__context.');
      expect(result.data).toMatchObject({
        refreshedFileId: '__db_resource__svc__context',
        metadataTableIds: { users: 'meta-users-refreshed' },
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('calls the batch sync host command for multiple tables', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => undefined);
      const tool = getSyncTool({ executeCommand });

      const { result } = await runTool(
        tool,
        { resourceId: 'db1', fileId: 'db-file-1', tableNames: ['users', 'orders'] },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.syncTables', {
        resourceId: 'db1',
        fileId: 'db-file-1',
        tableNames: ['users', 'orders'],
      });
      expect(result.isError).toBeUndefined();
      expect(result.content).toContain('Synchronized database metadata for users, orders.');
    } finally {
      await workspace.cleanup();
    }
  });

  it('does not call the host command when permission is denied', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn();
      const tool = getSyncTool({ executeCommand });

      const { result } = await runTool(
        tool,
        { resourceId: 'db1', fileId: 'db-file-1', tableNames: ['users'] },
        createTestContainer({
          cwd: workspace.cwd,
          permissions: autoPermission({ behavior: 'deny', message: 'no sync' }),
        }),
      );

      expect(executeCommand).not.toHaveBeenCalled();
      expect(result.isError).toBe(true);
      expect(result.content).toContain('no sync');
    } finally {
      await workspace.cleanup();
    }
  });

  it('returns a clear error for missing tableNames', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn();
      const tool = getSyncTool({ executeCommand });

      const { result } = await runTool(
        tool,
        { resourceId: 'db1', fileId: 'db-file-1', tableNames: [] },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).not.toHaveBeenCalled();
      expect(result.isError).toBe(true);
      expect(result.content).toContain('tableNames must be a non-empty string array');
    } finally {
      await workspace.cleanup();
    }
  });

  it('returns a clear error when the host command fails', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => {
        throw new Error('backend rejected sync');
      });
      const tool = getSyncTool({ executeCommand });

      const { result } = await runTool(
        tool,
        { resourceId: 'db1', fileId: 'db-file-1', tableNames: ['users'] },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(result.isError).toBe(true);
      expect(result.content).toContain('backend rejected sync');
    } finally {
      await workspace.cleanup();
    }
  });
});

describe('locode database MCP metadata relation tool', () => {
  it('saves metadata relations through the host command and refreshes DB context', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => ({
        relation: {
          relationId: 'metadata-relation-users-orders',
          relationName: 'users_orders',
          parentTableName: 'users',
          childTableName: 'orders',
          relationDetail: { id: 'user_id' },
        },
      }));
      const refreshWorkspace = vi.fn(async () => ({
        fileId: '__db_resource__svc__context',
      }));
      const tool = getDatabaseTool(
        { executeCommand, refreshWorkspace },
        LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME,
      );

      const { result } = await runTool(
        tool,
        {
          resourceId: 'db1',
          fileId: 'db-file-1',
          relationName: 'users_orders',
          relationComment: '用户订单',
          parentTableName: 'users',
          childTableName: 'orders',
          referenceColumns: [{ parentColumn: 'id', childColumn: 'user_id' }],
        },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.saveMetadataRelation', {
        resourceId: 'db1',
        fileId: 'db-file-1',
        relationName: 'users_orders',
        relationComment: '用户订单',
        parentTableName: 'users',
        childTableName: 'orders',
        relationDetail: { id: 'user_id' },
      });
      expect(refreshWorkspace).toHaveBeenCalledWith({
        fileId: 'db-file-1',
        tableNames: ['users', 'orders'],
        operation: 'save_metadata_relation',
        result: expect.any(Object),
      });
      expect(result.isError).toBeUndefined();
      expect(result.content).toContain('Saved metadata relation users_orders.');
      expect(result.content).toContain('Re-read database-er-ai-context');
      expect(result.data).toMatchObject({
        fileId: 'db-file-1',
        relationId: 'metadata-relation-users-orders',
        relationName: 'users_orders',
        parentTableName: 'users',
        childTableName: 'orders',
        refreshedFileId: '__db_resource__svc__context',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('does not save metadata relation when permission is denied', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn();
      const tool = getDatabaseTool({ executeCommand }, LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME);

      const { result } = await runTool(
        tool,
        {
          resourceId: 'db1',
          fileId: 'db-file-1',
          relationName: 'users_orders',
          parentTableName: 'users',
          childTableName: 'orders',
          referenceColumns: [{ parentColumn: 'id', childColumn: 'user_id' }],
        },
        createTestContainer({
          cwd: workspace.cwd,
          permissions: autoPermission({ behavior: 'deny', message: 'no relation' }),
        }),
      );

      expect(executeCommand).not.toHaveBeenCalled();
      expect(result.isError).toBe(true);
      expect(result.content).toContain('no relation');
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects missing relation field mappings before requesting permission', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn();
      const tool = getDatabaseTool({ executeCommand }, LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME);

      const { result } = await runTool(
        tool,
        {
          resourceId: 'db1',
          fileId: 'db-file-1',
          relationName: 'users_orders',
          parentTableName: 'users',
          childTableName: 'orders',
          referenceColumns: [],
        },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).not.toHaveBeenCalled();
      expect(result.isError).toBe(true);
      expect(result.content).toContain('referenceColumns');
    } finally {
      await workspace.cleanup();
    }
  });
});

describe('locode database MCP draft table tools', () => {
  it.each([LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME, LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME])(
    'does not report %s success when the host cannot resolve the target file',
    async (toolName) => {
      const workspace = await createTempWorkspace();
      try {
        const executeCommand = vi.fn(async () => undefined);
        const refreshWorkspace = vi.fn(async () => undefined);
        const tool = getDatabaseTool({ executeCommand, refreshWorkspace }, toolName);
        const { result } = await runTool(
          tool,
          {
            resourceId: 'db1',
            fileId: 'resource-id-is-not-a-file',
            tableName: 'users',
            tableLabelName: 'Users',
            columns: [{ columnName: 'id', fieldType: 'string', primaryKey: true }],
          },
          createTestContainer({ cwd: workspace.cwd }),
        );
        expect(result.isError).toBe(true);
        expect(result.content).toContain('fileId');
        expect(refreshWorkspace).not.toHaveBeenCalled();
      } finally {
        await workspace.cleanup();
      }
    },
  );

  it('creates a draft table through the host command and refreshes the DB context', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => ({
        draft: {
          tables: [{ id: 'draft-users', tableName: 'users', publishStatus: 'N' }],
        },
      }));
      const refreshWorkspace = vi.fn(async () => ({
        fileId: '__db_resource__svc__context',
      }));
      const tool = getDatabaseTool(
        { executeCommand, refreshWorkspace },
        LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
      );

      const { result } = await runTool(
        tool,
        {
          resourceId: 'db1',
          fileId: 'db-file-1',
          tableName: 'users',
          tableLabelName: '用户表',
          columns: [
            {
              columnName: 'id',
              fieldLabelName: 'ID',
              fieldType: 'long',
              maxLength: 18,
              primaryKey: true,
              mandatory: true,
              index: 1,
            },
          ],
        },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.createDraftTable', {
        resourceId: 'db1',
        fileId: 'db-file-1',
        tableName: 'users',
        tableLabelName: '用户表',
        columns: [
          {
            name: 'id',
            type: 'long',
            fieldType: 'long',
            label: 'ID',
            length: 18,
            isPrimaryKey: true,
            notNull: true,
            index: 1,
          },
        ],
      });
      expect(executeCommand).not.toHaveBeenCalledWith('locode.database.createDraftTable', {
        resourceId: 'db1',
        fileId: 'db-file-1',
        tableName: 'users',
        tableLabelName: '用户表',
        columns: [
          {
            columnName: 'id',
            fieldLabelName: 'ID',
            fieldType: 'long',
            primaryKey: true,
            mandatory: true,
            maxLength: 18,
            index: 1,
          },
        ],
      });
      expect(refreshWorkspace).toHaveBeenCalledWith({
        fileId: 'db-file-1',
        tableName: 'users',
        tableNames: ['users'],
        operation: 'create_draft_table',
        result: expect.any(Object),
      });
      expect(result.isError).toBeUndefined();
      expect(result.content).toContain('Draft table id: draft-users.');
      expect(result.data).toMatchObject({
        fileId: 'db-file-1',
        tableName: 'users',
        draftTableId: 'draft-users',
        publishStatus: 'N',
        refreshedFileId: '__db_resource__svc__context',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('saves draft table columns without publishing the physical table', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => ({
        schemaBundle: {
          draft: {
            tables: [{ id: 'draft-users', tableName: 'users', publishStatus: 'W' }],
          },
        },
      }));
      const refreshWorkspace = vi.fn();
      const tool = getDatabaseTool(
        { executeCommand, refreshWorkspace },
        LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
      );

      const columns = [
        {
          columnName: 'user_code',
          fieldLabelName: '用户编码',
          fieldType: 'string',
          maxLength: 32,
          primaryKey: true,
          mandatory: true,
          index: 1,
        },
      ];
      const indexes = [
        { indexName: 'uq_user_code', indexType: 'UNIQUE', indexFields: ['user_code'] },
      ];
      const { result } = await runTool(
        tool,
        { resourceId: 'db1', fileId: 'db-file-1', tableName: 'users', columns, indexes },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.saveDraftTableColumns', {
        resourceId: 'db1',
        indexes,
        fileId: 'db-file-1',
        tableName: 'users',
        columns: [
          {
            name: 'user_code',
            type: 'string',
            fieldType: 'string',
            label: '用户编码',
            length: 32,
            isPrimaryKey: true,
            notNull: true,
            index: 1,
          },
        ],
      });
      expect(refreshWorkspace).toHaveBeenCalledWith({
        fileId: 'db-file-1',
        tableName: 'users',
        tableNames: ['users'],
        operation: 'save_draft_table_columns',
        result: expect.any(Object),
      });
      expect(result.content).toContain('Saved draft columns for users.');
      expect(result.data).toMatchObject({
        draftTableId: 'draft-users',
        publishStatus: 'W',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('previews publish SQL by resolving tableName from the cached schema bundle', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async (commandId: string) => {
        if (commandId === 'locode.database.readCachedSchemaBundle') {
          return {
            draft: {
              tables: [{ id: 'draft-users', tableName: 'users' }],
            },
          };
        }
        if (commandId === 'locode.database.previewPublishTableSql') {
          return { fingerprint: 'review', sql: ['create table users (id bigint);'] };
        }
        return undefined;
      });
      const tool = getDatabaseTool(
        { executeCommand },
        LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
      );

      const { result } = await runTool(
        tool,
        { resourceId: 'db1', fileId: 'db-file-1', tableName: 'users' },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.readCachedSchemaBundle', {
        resourceId: 'db1',
        fileId: 'db-file-1',
      });
      expect(executeCommand).toHaveBeenCalledWith('locode.database.previewPublishTableSql', {
        resourceId: 'db1',
        fileId: 'db-file-1',
        tableId: 'draft-users',
        tableName: 'users',
      });
      expect(result.isError).toBeUndefined();
      expect(result.data).toMatchObject({
        fileId: 'db-file-1',
        tableId: 'draft-users',
        tableName: 'users',
        sql: 'create table users (id bigint);',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('publishes only after SQL preview and permission approval', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async (commandId: string) => {
        if (commandId === 'locode.database.readCachedSchemaBundle') {
          return {
            draft: {
              tables: [{ id: 'draft-users', tableName: 'users' }],
            },
          };
        }
        if (commandId === 'locode.database.previewPublishTableSql') {
          return { fingerprint: 'review', sql: ['alter table users add work_age double;'] };
        }
        if (commandId === 'locode.database.publishTable') {
          return {
            metadata: {
              tables: [{ id: 'meta-users', tableName: 'users' }],
            },
          };
        }
        return undefined;
      });
      const refreshWorkspace = vi.fn(async () => ({
        fileId: '__db_resource__svc__context',
      }));
      const tool = getDatabaseTool(
        { executeCommand, refreshWorkspace },
        LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
      );

      const { result } = await runTool(
        tool,
        { resourceId: 'db1', fileId: 'db-file-1', tableName: 'users' },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.previewPublishTableSql', {
        resourceId: 'db1',
        fileId: 'db-file-1',
        tableId: 'draft-users',
        tableName: 'users',
      });
      expect(executeCommand).toHaveBeenCalledWith('locode.database.publishTable', {
        resourceId: 'db1',
        fingerprint: 'review',
        fileId: 'db-file-1',
        tableId: 'draft-users',
        tableName: 'users',
      });
      expect(refreshWorkspace).toHaveBeenCalledWith({
        fileId: 'db-file-1',
        tableId: 'draft-users',
        tableName: 'users',
        tableNames: ['users'],
        operation: 'publish_table',
        result: expect.any(Object),
      });
      expect(result.content).toContain('Published table users.');
      expect(result.data).toMatchObject({
        fileId: 'db-file-1',
        tableId: 'draft-users',
        tableName: 'users',
        refreshedFileId: '__db_resource__svc__context',
        metadataTableIds: { users: 'meta-users' },
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('does not publish when permission is denied after SQL preview', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async (commandId: string) => {
        if (commandId === 'locode.database.previewPublishTableSql') {
          return { fingerprint: 'review', sql: ['drop table users;'] };
        }
        return undefined;
      });
      const tool = getDatabaseTool({ executeCommand }, LOCODE_DB_PUBLISH_TABLE_TOOL_NAME);

      const { result } = await runTool(
        tool,
        { resourceId: 'db1', fileId: 'db-file-1', tableId: 'draft-users', tableName: 'users' },
        createTestContainer({
          cwd: workspace.cwd,
          permissions: autoPermission({ behavior: 'deny', message: 'no publish' }),
        }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.previewPublishTableSql', {
        resourceId: 'db1',
        fileId: 'db-file-1',
        tableId: 'draft-users',
        tableName: 'users',
      });
      expect(executeCommand).not.toHaveBeenCalledWith(
        'locode.database.publishTable',
        expect.anything(),
      );
      expect(result.isError).toBe(true);
      expect(result.content).toContain('no publish');
    } finally {
      await workspace.cleanup();
    }
  });
});

function getSyncTool(bridge: Parameters<typeof createLocodeDatabaseMcpTools>[0]) {
  const tool = getDatabaseTool(bridge, LOCODE_DB_SYNC_METADATA_TOOL_NAME);
  if (!tool) throw new Error('missing sync metadata tool');
  return tool;
}

function getDatabaseTool(bridge: Parameters<typeof createLocodeDatabaseMcpTools>[0], name: string) {
  const tool = createLocodeDatabaseMcpTools(bridge).find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`missing database MCP tool ${name}`);
  return tool;
}

function getMenuTool(name: string, bridge: Parameters<typeof createLocodeMenuMcpTools>[0]) {
  const tool = createLocodeMenuMcpTools(bridge).find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`missing menu MCP tool ${name}`);
  return tool;
}

describe('database revert authorization and committed refresh failures', () => {
  it('keeps denied revert read-only and never refreshes', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => ({ fingerprint: 'reviewed' }));
      const refreshWorkspace = vi.fn();
      const tool = createLocodeDatabaseMcpTools({ executeCommand, refreshWorkspace }).find(
        (t) => t.name === LOCODE_DB_REVERT_TABLE_TOOL_NAME,
      )!;
      const { result } = await runTool(
        tool,
        { resourceId: 'db-b', fileId: 'node-design', tableName: 'USERS', draftTableId: 'draft-b' },
        createTestContainer({
          cwd: workspace.cwd,
          permissions: autoPermission({ behavior: 'deny' }),
        }),
      );
      expect(result.isError).toBe(true);
      expect(executeCommand).toHaveBeenCalledTimes(1);
      expect(executeCommand).toHaveBeenCalledWith(
        'locode.database.previewRevert',
        expect.objectContaining({ resourceId: 'db-b', draftTableId: 'draft-b' }),
      );
      expect(refreshWorkspace).not.toHaveBeenCalled();
    } finally {
      await workspace.cleanup();
    }
  });
  it('preserves a successful revert when the host refresh fails without replaying it', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async (command: string) =>
        command.endsWith('previewRevert') ? { fingerprint: 'reviewed' } : { status: 'reverted' },
      );
      const tool = createLocodeDatabaseMcpTools({
        executeCommand,
        refreshWorkspace: async () => {
          throw new Error('offline');
        },
      }).find((t) => t.name === LOCODE_DB_REVERT_TABLE_TOOL_NAME)!;
      const { result } = await runTool(
        tool,
        { resourceId: 'db-b', fileId: 'node-design', tableName: 'USERS', draftTableId: 'draft-b' },
        createTestContainer({ cwd: workspace.cwd }),
      );
      expect(result.isError).not.toBe(true);
      expect(result.content).toContain('refresh failed');
      expect(
        executeCommand.mock.calls.filter(([command]) => command === 'locode.database.revertTable'),
      ).toHaveLength(1);
    } finally {
      await workspace.cleanup();
    }
  });
});
