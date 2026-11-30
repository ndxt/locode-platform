import { describe, expect, it } from 'vitest';
import {
  applyIncoming,
  emptyState,
  fileHeaders,
  groupPermissions,
  mergeHistory,
  parseFile,
  resolveFileUrl,
} from './model';
import type { Message } from '@shenbi/im/types';

const message = (more: Partial<Message> = {}): Message => ({
  msgId: 'server-1',
  msgType: 'C',
  sender: 'other',
  receiver: 'me',
  content: 'hello',
  contentType: 'text',
  sendTime: 100,
  ...more,
});
describe('native inbox model', () => {
  it('counts one incoming message once and keeps private/group identities separate', () => {
    const initial = { ...emptyState(), userCode: 'me' };
    const first = applyIncoming(initial, message());
    const duplicate = applyIncoming(first, message());
    expect(duplicate.totalUnread).toBe(1);
    expect(duplicate.histories['C:other']?.items).toHaveLength(1);
    const grouped = applyIncoming(
      duplicate,
      message({ msgId: 'group-1', msgType: 'G', groupId: 'other' }),
    );
    expect(grouped.totalUnread).toBe(2);
    expect(grouped.conversations).toHaveLength(2);
  });
  it('does not notify for own echoes or the visible conversation', () => {
    const initial = { ...emptyState(), userCode: 'me' };
    expect(applyIncoming(initial, message(), 'C:other').totalUnread).toBe(0);
    expect(
      applyIncoming(initial, message({ sender: 'me', receiver: 'other' })).notification,
    ).toBeUndefined();
  });
  it('joins optimistic/server copies by client correlation while paging chronologically', () => {
    const pending = message({
      msgId: undefined,
      clientMsgId: 'client-1',
      pending: true,
      sendTime: 300,
    });
    const result = mergeHistory(
      [pending, message({ msgId: 'older', sendTime: 50 })],
      [message({ extraParams: JSON.stringify({ clientMsgId: 'client-1' }), sendTime: 305 })],
    );
    expect(result).toHaveLength(2);
    expect(result[0]?.msgId).toBe('older');
    expect(result[1]?.pending).toBe(false);
  });
  it('does not move an old replay above a newer conversation summary', () => {
    const initial = applyIncoming(
      { ...emptyState(), userCode: 'me' },
      message({ sendTime: 500, content: 'latest' }),
    );
    const replay = applyIncoming(
      initial,
      message({ msgId: 'older', sendTime: 100, content: 'old' }),
    );
    expect(replay.conversations[0]?.lastMsgContent).toBe('latest');
  });
});
describe('group actions follow backend roles', () => {
  it.each(['W', 'U'])('keeps %s membership managed by its business module', (type) => {
    const permissions = groupPermissions(
      { groupType: type, creator: 'me' },
      { roleCode: 'O' },
      'me',
    );
    expect(Object.values(permissions).every((value) => !value)).toBe(true);
  });
  it('allows ordinary members to invite and leave but not manage others', () => {
    expect(groupPermissions({ groupType: 'G', creator: 'owner' }, { roleCode: 'U' }, 'me')).toEqual(
      {
        invite: true,
        edit: false,
        remove: false,
        dissolve: false,
        leave: true,
      },
    );
  });
  it('allows managers to edit/remove and reserves disbanding for the creator', () => {
    expect(
      groupPermissions({ groupType: 'G', creator: 'owner' }, { roleCode: 'M' }, 'me').remove,
    ).toBe(true);
    expect(
      groupPermissions({ groupType: 'G', creator: 'me' }, { roleCode: 'O' }, 'me'),
    ).toMatchObject({ dissolve: true, leave: false });
  });
});
describe('attachment interoperability', () => {
  const base = 'https://backend.example/apis';
  it('resolves web proxy paths and file IDs against the configured backend', () => {
    expect(resolveFileUrl(base, '/apis/locode/file/download/file/abc')).toBe(
      base + '/file/download/file/abc',
    );
    expect(resolveFileUrl(base, 'http://10.0.2.2:8890/apis/locode/file/download/file/abc')).toBe(
      base + '/file/download/file/abc',
    );
    expect(resolveFileUrl(base, '', 'a b')).toBe(base + '/file/download/file/a%20b');
  });
  it('never forwards the login token to an external attachment origin', () => {
    expect(fileHeaders(base, 'https://external.example/image.png', 'private')).toEqual({});
    expect(fileHeaders(base, base + '/file/download/file/a', 'private')).toEqual({
      'x-auth-token': 'private',
    });
  });
  it('reads the file payload sent by existing web clients', () => {
    expect(
      parseFile(
        message({
          contentType: 'file',
          content: JSON.stringify({
            name: '设计.pdf',
            fileId: 'abc',
            url: '/apis/locode/file/download/file/abc',
            size: 1024,
            mime: 'application/pdf',
          }),
        }),
      ),
    ).toMatchObject({ name: '设计.pdf', fileId: 'abc', size: 1024 });
  });
});
