import { describe, expect, it, vi } from 'vitest';
import {
  LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME,
  createLocodeMenuMcpTools,
} from '../packages/locode-bridge/src/locodeMenuMcpTools.js';
import { createTempWorkspace, createTestContainer, runTool } from './helpers.js';
import {
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_LIST_TOOL_NAME,
  LOCODE_DICTIONARY_READ_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
} from '../packages/locode-mcp/src/toolDefinitions.js';

describe('Locode canonical runtime writes and editor menu context', () => {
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
        withRequestSignal(signal: AbortSignal) {
          signal.throwIfAborted();
          return this;
        },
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

      const { result } = await runTool(tool, {}, createTestContainer({ cwd: workspace.cwd }));

      expect(executeCommand).toHaveBeenCalledWith('permission.menu.getSyncContext');
      expect(result.isError).toBeUndefined();
      expect(result.data).toMatchObject({ applicationId: 'app-1' });
    } finally {
      await workspace.cleanup();
    }
  });
});

function getMenuTool(name: string, bridge: Parameters<typeof createLocodeMenuMcpTools>[0]) {
  const tool = createLocodeMenuMcpTools(bridge).find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`missing menu MCP tool ${name}`);
  return tool;
}
