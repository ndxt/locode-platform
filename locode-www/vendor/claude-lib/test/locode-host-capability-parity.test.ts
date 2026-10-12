import { describe, expect, it, vi } from 'vitest';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { admitRuntimeToolCall } from '../packages/core/src/tools/toolInputAdmission.js';
import { createLocodeRuntimeToolRegistry } from '../packages/locode-bridge/src/runtimeHost.js';
import {
  LOCODE_DB_HOST_GET_SELECTION_TOOL_NAME,
  LOCODE_DB_HOST_LIST_DESIGN_DOCUMENTS_TOOL_NAME,
} from '../packages/locode-bridge/src/locodeDatabaseMcpTools.js';
import { LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME } from '../packages/locode-bridge/src/locodeMenuMcpTools.js';
import { resolveLocodeDatabaseMcpActiveFile } from '../packages/locode-bridge/src/locodeDatabaseAutoHydrate.js';
import { createLocodeArtifactRuntimeTools } from '../packages/locode-mcp/src/runtimeTools.js';
import { LocodeDatabaseService } from '../packages/locode-mcp/src/databaseService.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';
import { getLocodeCapabilityMetadata } from '../packages/locode-mcp/src/locodeCapabilityMetadata.js';
import {
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_TOOLS,
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
  LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
  LOCODE_DB_REVERT_TABLE_TOOL_NAME,
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
  resolveLegacyLocodeToolName,
} from '../packages/locode-mcp/src/toolDefinitions.js';
import { createTestContainer, runTool } from './helpers.js';

const hostContext = { planMode: { enabled: false } } as never;
const columns = [{ columnName: 'ID', fieldType: 'string', maxLength: 22, primaryKey: true }];

function fixture() {
  const request = vi.fn(async (endpoint: string, options?: { method?: string }) => {
    if (options?.method && options.method !== 'GET')
      throw new Error(`Unexpected backend mutation: ${endpoint}`);
    if (endpoint === '/app/info/resources/services/app-1')
      return [{ serviceId: 'db-1', serviceName: 'Database', serviceType: 'D' }];
    if (endpoint === '/res/service/db-1/write-state')
      return { serviceId: 'db-1', expectedGenerations: { 'app-1': '1' } };
    throw new Error(`Unexpected backend read: ${endpoint}`);
  });
  const database = new LocodeDatabaseService({
    applicationId: 'app-1',
    client: { request } as never,
    getApplicationInfo: async () => ({ applicationId: 'app-1', applicationName: 'Application' }),
    expectedGeneration: () => '1',
  });
  const headlessRun = vi.fn(async () => ({ status: 'completed', mode: 'headless' }));
  const service = Object.assign(
    new LocodeArtifactService({ applicationId: 'app-1', projectGeneration: '1' }),
    {
      createDatabaseDraftTable: database.createDraftTable.bind(database),
      saveDatabaseDraftTableColumns: database.saveDraftTableColumns.bind(database),
      runSavedTestCases: headlessRun,
    },
  );
  const executeDatabaseCommand = vi.fn(async () => ({ tableId: 'unexpected-host-write' }));
  const executeMenuCommand = vi.fn(async () => ({ menus: [] }));
  const editorRun = vi.fn(async () => ({ status: 'completed', mode: 'editor', targetResults: [] }));
  const registry = createLocodeRuntimeToolRegistry({
    locodeArtifactService: service,
    locodeDatabaseMcpTools: {
      executeCommand: executeDatabaseCommand,
      getActiveFile: () => ({ fileId: 'chosen-design-file', fileType: 'db' }),
    },
    locodeMenuMcpTools: { executeCommand: executeMenuCommand },
    runSavedTestCases: editorRun,
  });
  return {
    tools: registry.createTools(hostContext),
    canonicalTools: createLocodeArtifactRuntimeTools(service),
    request,
    executeDatabaseCommand,
    executeMenuCommand,
    editorRun,
    headlessRun,
  };
}

function toolNamed(tools: readonly RuntimeTool[], name: string): RuntimeTool {
  const tool = tools.find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`Expected available tool: ${name}`);
  return tool;
}

function admit(tool: RuntimeTool, input: unknown) {
  return admitRuntimeToolCall({ id: 'parity-call', name: tool.name, input }, [tool]);
}

describe('Locode actual host capability parity', () => {
  it('preserves canonical schemas and effects in the actual host pool with every bridge enabled', () => {
    const { tools, canonicalTools } = fixture();
    expect(new Set(tools.map((tool) => tool.name)).size).toBe(tools.length);
    for (const canonical of canonicalTools) {
      const actual = toolNamed(tools, canonical.name);
      expect(actual.inputSchema, canonical.name).toEqual(canonical.inputSchema);
      expect(actual.effects?.workspace, canonical.name).toBe(canonical.effects?.workspace);
      expect(actual.effects?.external, canonical.name).toBe(canonical.effects?.external);
      const metadata = getLocodeCapabilityMetadata(actual.name);
      expect(metadata, canonical.name).toBeDefined();
      expect(metadata?.scope, canonical.name).toBe(
        Object.hasOwn(actual.inputSchema.properties ?? {}, 'applicationId')
          ? 'application'
          : 'application-independent',
      );
      for (const input of [{}, { confirmPublish: true }, { fileId: 'flow-1', fileType: 'flow' }])
        expect(actual.effects?.observationOnly?.(input), canonical.name).toBe(
          canonical.effects?.observationOnly?.(input),
        );
    }
  });

  it('previews draft creation without invoking a mutating editor command', async () => {
    const { tools, request, executeDatabaseCommand } = fixture();
    const tool = toolNamed(tools, LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME);
    const input = { resourceId: 'db-1', tableName: 'ORDERS', tableLabelName: 'Orders', columns };
    admit(tool, input);
    const { result } = await runTool(tool, input, createTestContainer({ cwd: process.cwd() }));
    expect(executeDatabaseCommand).not.toHaveBeenCalled();
    expect(
      request.mock.calls.every(([, options]) => !options?.method || options.method === 'GET'),
    ).toBe(true);
    expect(result.isError).toBeUndefined();
    expect(result.data).toMatchObject({ confirmed: false, requiresConfirmation: true });
  });

  it('rejects a complete column replacement without a baseline before any command runs', () => {
    const { tools, executeDatabaseCommand } = fixture();
    const tool = toolNamed(tools, LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME);
    expect(() => admit(tool, { resourceId: 'db-1', tableName: 'ORDERS', columns })).toThrow(
      /expectedFingerprint/,
    );
    expect(executeDatabaseCommand).not.toHaveBeenCalled();
  });

  it.each([
    LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
    LOCODE_DB_REVERT_TABLE_TOOL_NAME,
    LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  ])('classifies possible database writes conservatively for %s', (name) => {
    const { tools } = fixture();
    const effects = toolNamed(tools, name).effects;
    expect(effects).toMatchObject({ workspace: 'none', external: 'write' });
    // A false confirmation cannot establish a safe preview for malformed input.
    // The service validates parameters and guarantees no write for a valid preview.
    expect(effects?.observationOnly?.({ confirmWrite: false }) ?? false).toBe(false);
    expect(getLocodeCapabilityMetadata(name)?.effects).toMatchObject({
      external: 'write',
      observationMode: 'never',
    });
  });

  it('keeps explicit application selection and rejects cross-application database execution', async () => {
    const { tools, request, executeDatabaseCommand } = fixture();
    const tool = toolNamed(tools, LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME);
    const input = {
      applicationId: 'other-app',
      resourceId: 'db-1',
      tableName: 'ORDERS',
      tableLabelName: 'Orders',
      columns,
    };
    admit(tool, input);
    const { result } = await runTool(tool, input, createTestContainer({ cwd: process.cwd() }));
    expect(result.isError).toBe(true);
    expect(result.content).toContain('does not match service application');
    expect(request).not.toHaveBeenCalled();
    expect(executeDatabaseCommand).not.toHaveBeenCalled();
  });

  it('runs saved page cases through the editor adapter while preserving canonical scope and effects', async () => {
    const { tools, editorRun, headlessRun } = fixture();
    const tool = toolNamed(tools, LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME);
    const input = { applicationId: 'app-1', fileId: ' page-1 ', targetIds: ['page-1', ' page-2 '] };
    admit(tool, input);
    const { result } = await runTool(tool, input, createTestContainer({ cwd: process.cwd() }));
    expect(editorRun).toHaveBeenCalledWith({
      targetIds: ['page-1', 'page-2'],
      activate: true,
      waitForCompletion: true,
      timeoutMs: 120_000,
    });
    expect(headlessRun).not.toHaveBeenCalled();
    expect(result.data).toMatchObject({ mode: 'editor' });
    expect(tool.effects).toMatchObject({ workspace: 'none', external: 'write' });
  });

  it.each([{}, { applicationId: 'other-app', fileId: 'page-1' }])(
    'does not invoke the editor test runner for missing targets or a different application: %j',
    async (input) => {
      const { tools, editorRun, headlessRun } = fixture();
      const tool = toolNamed(tools, LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME);
      admit(tool, input);
      const { result } = await runTool(tool, input, createTestContainer({ cwd: process.cwd() }));
      expect(result.isError).toBe(true);
      expect(editorRun).not.toHaveBeenCalled();
      expect(headlessRun).not.toHaveBeenCalled();
    },
  );

  it('documents the workspace-path transport projection while retaining the same logical capability', () => {
    const { tools } = fixture();
    const embedded = toolNamed(tools, LOCODE_ARTIFACT_STAGE_TOOL_NAME);
    const stdio = LOCODE_ARTIFACT_TOOLS.find(
      (tool) => resolveLegacyLocodeToolName(tool.name) === embedded.name,
    )!;
    // The editor has a VFS; stdio accepts inline artifacts or sandboxed localFiles.
    // This argument transport projection does not justify changing DB/write contracts.
    expect(embedded.inputSchema.properties).toHaveProperty('paths');
    expect(embedded.inputSchema.properties).not.toHaveProperty('artifacts');
    expect(stdio.inputSchema.properties).toHaveProperty('artifacts');
    expect(stdio.inputSchema.properties).toHaveProperty('localFiles');
    expect(getLocodeCapabilityMetadata(embedded.name)).toBe(
      getLocodeCapabilityMetadata(stdio.name),
    );
  });

  it('enumerates extra host capabilities separately from canonical business tools', () => {
    const { tools } = fixture();
    const hostOnly = tools.filter(
      (tool) => tool.name.startsWith('mcp__locode_') && !getLocodeCapabilityMetadata(tool.name),
    );
    // Managed child orchestration and current editor context are host capabilities.
    expect(hostOnly.map((tool) => tool.name).sort()).toEqual(
      [
        LOCODE_DB_HOST_GET_SELECTION_TOOL_NAME,
        LOCODE_DB_HOST_LIST_DESIGN_DOCUMENTS_TOOL_NAME,
        LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME,
        'mcp__locode_api__context',
        'mcp__locode_api__delegate',
        'mcp__locode_api__diff',
        'mcp__locode_api__read_target',
        'mcp__locode_api__submit',
        'mcp__locode_api__validate',
        'mcp__locode_page__context',
        'mcp__locode_page__delegate',
        'mcp__locode_page__diff',
        'mcp__locode_page__read_target',
        'mcp__locode_page__submit',
        'mcp__locode_page__validate',
      ].sort(),
    );
    for (const tool of hostOnly) expect(tool.effects, tool.name).toBeDefined();
    expect(toolNamed(tools, LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME).effects).toMatchObject({
      workspace: 'none',
      external: 'read',
    });
    expect(tools.some((tool) => tool.name === 'mcp__locode_menu__sync_generated_menus')).toBe(
      false,
    );
    for (const name of ['menu__stage', 'menu__commit', 'permission__stage', 'permission__commit'])
      expect(toolNamed(tools, `mcp__locode_${name}`).effects?.external).toBe('write');
  });

  it('exposes no unversioned DB or test execution fallback without a canonical service', async () => {
    const executeCommand = vi.fn();
    const runSavedTestCases = vi.fn();
    const tools = createLocodeRuntimeToolRegistry({
      locodeDatabaseMcpTools: { executeCommand },
      runSavedTestCases,
    }).createTools(hostContext);
    expect(tools.filter((tool) => getLocodeCapabilityMetadata(tool.name))).toEqual([]);
    const { result } = await runTool(
      toolNamed(tools, LOCODE_DB_HOST_GET_SELECTION_TOOL_NAME),
      {},
      createTestContainer({ cwd: process.cwd() }),
    );
    expect(result.data).toMatchObject({ canonicalWritesAvailable: false, selected: null });
    expect(result.content).toContain('unavailable');
    expect(executeCommand).not.toHaveBeenCalled();
    expect(runSavedTestCases).not.toHaveBeenCalled();
  });

  it('preserves explicitly selected resource and document identities without writing', async () => {
    const executeCommand = vi.fn(async () => ({
      documents: [{ docId: 'doc-2' }, { docId: 'doc-1' }],
    }));
    const tools = createLocodeRuntimeToolRegistry({
      locodeDatabaseMcpTools: {
        executeCommand,
        getActiveFile: () =>
          resolveLocodeDatabaseMcpActiveFile(
            { fileId: 'page-1', fileType: 'page' },
            {
              fileId: 'selected-design-file',
              fileType: 'db',
              resourceId: 'db-2',
              docId: 'doc-2',
              selectionSource: 'active-document',
            },
          ),
      },
    }).createTools(hostContext);
    const container = createTestContainer({ cwd: process.cwd() });
    const selection = await runTool(
      toolNamed(tools, LOCODE_DB_HOST_GET_SELECTION_TOOL_NAME),
      {},
      container,
    );
    expect(selection.result.data).toMatchObject({
      selected: {
        fileId: 'selected-design-file',
        resourceId: 'db-2',
        docId: 'doc-2',
        selectionSource: 'active-document',
      },
    });
    expect(executeCommand).not.toHaveBeenCalled();
    const documents = await runTool(
      toolNamed(tools, LOCODE_DB_HOST_LIST_DESIGN_DOCUMENTS_TOOL_NAME),
      {},
      container,
    );
    expect(documents.result.data).toMatchObject({
      documents: { documents: [{ docId: 'doc-2' }, { docId: 'doc-1' }] },
    });
    expect(executeCommand).toHaveBeenCalledOnce();
    expect(executeCommand).toHaveBeenCalledWith('locode.database.listTableDesignDocuments');
  });
});
