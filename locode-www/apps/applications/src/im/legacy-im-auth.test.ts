import { describe, it, expect } from 'vitest';
import { useImStore } from '../../../im/src/store/imStore';
import { fetchConversations } from '../../../im/src/api/imApi';

describe('Legacy IM login isolation', () => {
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
