import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { createLocodeWorkspaceAdapter } from '../packages/locode-bridge/src/locodeWorkspaceAdapter.js';
import {
  LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY,
  prepareLocodeDesignPlanFilePath,
} from '../packages/locode-bridge/src/designPlanFilePath.js';
import { buildLocodePrompt } from '../packages/locode-bridge/src/LocodeAgentPanel.js';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createIndexedDbStorageAdapter } from '../packages/web/src/storage.js';

describe('Locode design plan file references', () => {
  it.each([
    ['每日打卡/开发计划.md', '每日打卡/开发计划.md'],
    ['workspace/开发计划.md', 'workspace/开发计划.md'],
    ['/workspace/每日打卡/开发计划.md', '每日打卡/开发计划.md'],
    ['/workspace/workspace/开发计划.md', 'workspace/开发计划.md'],
  ])('stores %s as the actual relative file reference %s', async (targetPath, expectedPath) => {
    const db = new ClaudeWebDatabase(`plan-reference-${crypto.randomUUID()}`);
    const workspace = createLocodeWorkspaceAdapter({ projectId: 'app', vfs: {} as never });
    try {
      const metadata = {
        userCode: 'developer',
        [LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY]: targetPath,
      };
      await createIndexedDbStorageAdapter({ db }).writeTranscript('session', [], metadata);
      const record = await db.sessions.get('session');
      const updatePlanFilePath = vi.fn(async (path: string) => workspace.resolvePath(path));
      const enterPlanMode = vi.fn();
      const path = await prepareLocodeDesignPlanFilePath(
        { db, workspace, session: { id: 'session', updatePlanFilePath, enterPlanMode } } as never,
        targetPath,
        record,
      );
      expect(path).toBe(expectedPath);
      expect(await updatePlanFilePath.mock.results[0].value).toBe(`/workspace/${expectedPath}`);
      expect(enterPlanMode).toHaveBeenCalledOnce();
      expect((await db.sessions.get('session'))?.metadata).toEqual({
        ...metadata,
        [LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY]: expectedPath,
      });
      expect(
        buildLocodePrompt(
          '规划当前模块',
          { vfs: {} as never, getProjectId: () => 'app' },
          {} as never,
          undefined,
          'design',
          path,
        ),
      ).toContain(`planFilePath: ${expectedPath}`);
    } finally {
      workspace.dispose();
      await db.delete();
    }
  });
});
