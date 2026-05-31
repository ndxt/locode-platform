import { describe, expect, it, vi } from 'vitest';
import {
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  createLocodeDatabaseMcpTools,
} from '../packages/locode-bridge/src/locodeDatabaseMcpTools.js';
import { resolveLocodeDatabaseMcpActiveFile } from '../packages/locode-bridge/src/locodeDatabaseAutoHydrate.js';
import { createLocodeRuntimeToolRegistry } from '../packages/locode-bridge/src/runtimeHost.js';
import { autoPermission, createTempWorkspace, createTestContainer, runTool } from './helpers.js';

describe('locode database MCP metadata sync tool', () => {
  it('registers the MCP-style metadata sync tool with the locode runtime tool registry', () => {
    const tools = createLocodeRuntimeToolRegistry({
      executeCommand: vi.fn(),
    }).createTools({
      planMode: { enabled: false },
    } as never);

    expect(tools.map((tool) => tool.name)).toContain(LOCODE_DB_SYNC_METADATA_TOOL_NAME);
  });

  it('uses the active DB file id when fileId is omitted', async () => {
    const workspace = await createTempWorkspace();
    try {
      const executeCommand = vi.fn(async () => undefined);
      const tool = getSyncTool({
        executeCommand,
        getActiveFile: () => ({ fileId: '__db_resource__svc__context' }),
      });

      await runTool(tool, { tableNames: ['users'] }, createTestContainer({ cwd: workspace.cwd }));

      expect(executeCommand).toHaveBeenCalledWith('locode.database.syncSingleTableMetadata', {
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

      await runTool(tool, { tableNames: ['users'] }, createTestContainer({ cwd: workspace.cwd }));

      expect(executeCommand).toHaveBeenCalledWith('locode.database.syncSingleTableMetadata', {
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
        { fileId: 'db-file-1', tableNames: ['users'] },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.syncSingleTableMetadata', {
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
        { fileId: 'db-file-1', tableNames: ['users'] },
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
        { fileId: 'db-file-1', tableNames: ['users', 'orders'] },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(executeCommand).toHaveBeenCalledWith('locode.database.syncTables', {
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
        { fileId: 'db-file-1', tableNames: ['users'] },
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
        { fileId: 'db-file-1', tableNames: [] },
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
        { fileId: 'db-file-1', tableNames: ['users'] },
        createTestContainer({ cwd: workspace.cwd }),
      );

      expect(result.isError).toBe(true);
      expect(result.content).toContain('backend rejected sync');
    } finally {
      await workspace.cleanup();
    }
  });
});

function getSyncTool(bridge: Parameters<typeof createLocodeDatabaseMcpTools>[0]) {
  const tool = createLocodeDatabaseMcpTools(bridge).find(
    (candidate) => candidate.name === LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  );
  if (!tool) throw new Error('missing sync metadata tool');
  return tool;
}
