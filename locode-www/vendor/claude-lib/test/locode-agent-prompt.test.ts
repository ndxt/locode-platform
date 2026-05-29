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
    expect(prompt).toContain('activeFileDbContext: hidden DB AI context');
    expect(prompt).toContain(`dbMetadataSyncTool: use ${LOCODE_DB_SYNC_METADATA_TOOL_NAME}`);
  });
});
