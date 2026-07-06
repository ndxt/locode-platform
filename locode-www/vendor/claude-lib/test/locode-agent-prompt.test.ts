import { describe, expect, it } from 'vitest';
import { buildLocodePrompt } from '../packages/locode-bridge/src/LocodeAgentPanel.js';
import { LOCODE_DB_SYNC_METADATA_TOOL_NAME } from '../packages/locode-bridge/src/locodeDatabaseMcpTools.js';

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
});
