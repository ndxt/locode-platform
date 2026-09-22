import { describe, it, expect } from 'vitest';
import { loadAssistantApplications } from '../../../../im/src/assistant/assistant-entry';
import { useImStore } from '../../../../im/src/store/imStore';
import { fetchConversations } from '../../../../im/src/api/imApi';

describe('IM private business assistant host', () => {
  it('loads accessible applications from each current-user tenant without depending on application menus', async () => {
    const paths: string[] = [];
    const fetcher: typeof fetch = async (input) => {
      const path = String(input);
      paths.push(path);
      const data = path.endsWith('currentUser')
        ? { userCode: 'user' }
        : path.includes('userDetails')
          ? {
              tenantList: [
                { topUnit: 'tenant-a', tenantName: 'A' },
                { topUnit: 'tenant-b', tenantName: 'B' },
              ],
            }
          : path.endsWith('tenant-a')
            ? [{ applicationId: 'app-a', applicationName: 'Application A' }]
            : [{ applicationId: 'app-b', applicationName: 'Application B' }];
      return Response.json({ code: 0, data });
    };
    const result = await loadAssistantApplications(fetcher);
    expect(result.applications).toEqual([
      { applicationId: 'app-a', topUnit: 'tenant-a', title: 'Application A · A' },
      { applicationId: 'app-b', topUnit: 'tenant-b', title: 'Application B · B' },
    ]);
    expect(paths.some((p) => /modules|page\/|userPower|app\/info/.test(p))).toBe(false);
    expect(
      paths.filter((p) => p.includes('/dde/meta/mcp-tools/applications?topUnit=')).length,
    ).toBe(2);
    expect(result.userCode).toBe('user');
  });

  it('does not turn authorization failure into an empty successful directory', async () => {
    await expect(
      loadAssistantApplications(async () => Response.json({ code: 403 }, { status: 403 })),
    ).rejects.toThrow();
  });

  it('clears personal and group caches on a new login and discards the old HTTP response', async () => {
    useImStore.getState().setAuth('old-token', 'user-a');
    useImStore.getState().receiveMessage({
      sender: 'user-b',
      groupId: 'group',
      msgType: 'G',
      content: 'private',
      contentType: 'text',
    });
    let complete!: (value: Response) => void;
    const original = globalThis.fetch;
    globalThis.fetch = () =>
      new Promise((resolve) => {
        complete = resolve;
      });
    try {
      const pending = fetchConversations();
      useImStore.getState().setAuth('new-token', 'user-b');
      complete(Response.json({ code: 0, data: { objList: [{ targetId: 'old-private' }] } }));
      await expect(pending).rejects.toThrow('登录身份已变化');
      expect(useImStore.getState().messages).toEqual({});
      expect(useImStore.getState().conversations).toEqual([]);
    } finally {
      globalThis.fetch = original;
    }
  });
});
