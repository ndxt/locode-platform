import { describe, expect, it, vi } from 'vitest';
import { buildLocodePrompt } from '../packages/locode-bridge/src/LocodeAgentPanel.js';
import {
  buildConfirmedDictionaryRefreshPayload,
  isConfirmedDictionaryWrite,
  publishConfirmedDictionaryWriteRefresh,
  resolveConfirmedDictionaryCatalogCode,
} from '../packages/locode-bridge/src/dictionaryWriteRefresh.js';
import { LOCODE_DB_SYNC_METADATA_TOOL_NAME } from '../packages/locode-bridge/src/locodeDatabaseMcpTools.js';
import {
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_LIST_TOOL_NAME,
  LOCODE_DICTIONARY_READ_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
} from '../packages/locode-mcp/src/toolDefinitions.js';

describe('locode agent prompt context', () => {
  it('marks hidden DB AI context active files as precise readable context', () => {
    const prompt = buildLocodePrompt(
      '现在连了哪些库？',
      {
        vfs: {} as never,
        getProjectId: () => 'app-1',
        getLocodeContext: () => ({ applicationId: 'app-1' }),
        getActiveFile: () => ({
          fileId: '__db_resource__svc__context',
          fileName: 'AI测试库',
          filePath: '/__db_resource__svc__context.db.json',
          fileType: 'db',
        }),
      },
      { commands: { execute: async () => undefined } } as never,
    );

    expect(prompt).toContain('activeFileId: __db_resource__svc__context');
    expect(prompt).toContain('activeFilePath: /__db_resource__svc__context.db.json');
    expect(prompt).toContain('activeFileDbContext: DB resource or hidden DB AI context');
    expect(prompt).toContain(LOCODE_DB_SYNC_METADATA_TOOL_NAME);
    expect(prompt).toContain('mcp__locode_test__run_saved_test_cases');
    expect(prompt).toContain('最多 3 轮');
    expect(prompt).toContain('negative parameter validation');
    expect(prompt).toContain('Gateway payload');
    expect(prompt).toContain('AI_TEST cleanup');
  });

  it('adds the default DB context when the active editor file is not DB', () => {
    const prompt = buildLocodePrompt(
      '生成用户表 CRUD',
      {
        vfs: {} as never,
        getProjectId: () => 'app-1',
        getActiveFile: () => ({
          fileId: 'home-page',
          fileName: 'home',
          filePath: '/home.page.json',
          fileType: 'page',
        }),
      },
      { commands: { execute: async () => undefined } } as never,
      {
        fileId: '__db_resource__svc_default__context',
        fileName: '默认库',
        filePath: '/__db_resource__svc_default__context.db.json',
        fileType: 'db',
      },
    );

    expect(prompt).toContain('activeFileId: home-page');
    expect(prompt).toContain('defaultDatabaseContextFileId: __db_resource__svc_default__context');
    expect(prompt).toContain(
      'defaultDatabaseContextFilePath: /__db_resource__svc_default__context.db.json',
    );
    expect(prompt).toContain('defaultDatabaseContext: hidden DB AI context');
    expect(prompt).toContain(LOCODE_DB_SYNC_METADATA_TOOL_NAME);
  });

  it('prompts normal agents to preview dictionary writes and keeps design mode read-only', () => {
    const options = {
      vfs: {} as never,
      getProjectId: () => 'app-1',
      getLocodeContext: () => ({ applicationId: 'app-1' }),
    };
    const context = { commands: { execute: async () => undefined } } as never;

    const assistantPrompt = buildLocodePrompt(
      '配置请假字典',
      options,
      context,
      undefined,
      'assistant',
    );
    expect(assistantPrompt).toContain(LOCODE_DICTIONARY_LIST_TOOL_NAME);
    expect(assistantPrompt).toContain(LOCODE_DICTIONARY_READ_TOOL_NAME);
    expect(assistantPrompt).toContain(LOCODE_DICTIONARY_CREATE_TOOL_NAME);
    expect(assistantPrompt).toContain(LOCODE_DICTIONARY_UPDATE_TOOL_NAME);
    expect(assistantPrompt).toContain('preview changes first');

    const designPrompt = buildLocodePrompt(
      '规划请假字典',
      options,
      context,
      undefined,
      'design',
      '/plans/dictionary.md',
    );
    expect(designPrompt).toContain(LOCODE_DICTIONARY_LIST_TOOL_NAME);
    expect(designPrompt).toContain(LOCODE_DICTIONARY_READ_TOOL_NAME);
    expect(designPrompt).not.toContain(LOCODE_DICTIONARY_CREATE_TOOL_NAME);
    expect(designPrompt).not.toContain(LOCODE_DICTIONARY_UPDATE_TOOL_NAME);
    expect(designPrompt).toContain('do not create or update dictionaries');
  });

  it('publishes one target-free activity and one background dictionary refresh after a write', async () => {
    const event = {
      toolName: LOCODE_DICTIONARY_CREATE_TOOL_NAME,
      input: { catalogCode: ' ATT_APPLY_TYPE ', confirmWrite: true },
      result: { confirmed: true, requiresConfirmation: false },
    };
    expect(isConfirmedDictionaryWrite(event)).toBe(true);
    expect(resolveConfirmedDictionaryCatalogCode(event)).toBe('ATT_APPLY_TYPE');
    expect(buildConfirmedDictionaryRefreshPayload(event, 4)).toEqual({
      viewId: 'dictionary.dict',
      label: '数据字典',
      preview: false,
      activate: false,
      params: { refreshKey: 4, catalogCode: 'ATT_APPLY_TYPE' },
    });
    const execute = vi.fn(async () => undefined);

    await publishConfirmedDictionaryWriteRefresh(event, execute, 4);

    expect(execute.mock.calls.filter(([commandId]) => commandId === 'workbench.openView')).toEqual([
      [
        'workbench.openView',
        {
          viewId: 'dictionary.dict',
          label: '数据字典',
          preview: false,
          activate: false,
          params: { refreshKey: 4, catalogCode: 'ATT_APPLY_TYPE' },
        },
      ],
    ]);
    expect(
      execute.mock.calls.filter(([commandId]) => commandId === 'mcpActivity.recordLocalActivity'),
    ).toHaveLength(1);
  });
});
