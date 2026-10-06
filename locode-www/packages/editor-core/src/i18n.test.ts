import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { i18n } from '@shenbi/i18n/core';
import { IndexedDBFileSystemAdapter } from './adapters/indexeddb-fs';
import {
  copyEditorCoreDisplayMessage,
  createEditorCoreDisplayError,
  getEditorCoreDisplayMessage,
} from './i18n';

describe('editor-core local error display', () => {
  beforeEach(async () => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
    await i18n.changeLanguage('zh-CN');
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await i18n.changeLanguage('zh-CN');
  });

  it('preserves canonical messages, error identity, cause and serialized recovery values', async () => {
    const cause = new Error('backend raw reason');
    const failure = Object.assign(
      createEditorCoreDisplayError(
        'Node not found: 用户文件',
        'fs.nodeNotFound',
        { nodeId: '用户文件' },
        { cause },
      ),
      { code: 'NODE_MISSING', sessionStale: true },
    );
    const serialized = JSON.stringify({ lastError: failure.message, code: failure.code });
    const copied = copyEditorCoreDisplayMessage(
      { message: failure.message, code: failure.code },
      failure,
    );
    expect(getEditorCoreDisplayMessage(failure)).toBe('文件或目录不存在：用户文件');
    await i18n.changeLanguage('en-US');
    expect(getEditorCoreDisplayMessage(failure)).toBe('File or directory not found: 用户文件');
    expect(getEditorCoreDisplayMessage(copied)).toBe(getEditorCoreDisplayMessage(failure));
    expect(failure.message).toBe('Node not found: 用户文件');
    expect(failure.name).toBe('Error');
    expect(failure.cause).toBe(cause);
    expect(failure.sessionStale).toBe(true);
    expect(Object.keys(failure)).toEqual(['code', 'sessionStale']);
    expect(Object.keys(copied)).toEqual(['message', 'code']);
    expect(JSON.stringify({ lastError: failure.message, code: failure.code })).toBe(serialized);
    expect(JSON.stringify(copied)).toBe(
      '{"message":"Node not found: 用户文件","code":"NODE_MISSING"}',
    );
    expect(getEditorCoreDisplayMessage({ displayMessage: 'raw user content' })).toBeUndefined();
    expect(getEditorCoreDisplayMessage(cause)).toBeUndefined();
  });

  it('updates retained directory move/copy errors on the same VFS without replaying operations', async () => {
    const vfs = new IndexedDBFileSystemAdapter();
    const parent = await vfs.createDirectory('locale-dir', null, '用户目录');
    const child = await vfs.createDirectory('locale-dir', parent.id, 'Child');
    const tree = await vfs.listTree('locale-dir');
    const move = vi.spyOn(vfs, 'move');
    const copy = vi.spyOn(vfs, 'copy');
    const moveError = await vfs
      .move('locale-dir', parent.id, child.id)
      .catch((error: Error) => error);
    const copyError = await vfs
      .copy('locale-dir', parent.id, child.id)
      .catch((error: Error) => error);
    expect((moveError as Error).message).toBe('Cannot move a directory into its own descendant');
    expect((copyError as Error).message).toBe('Cannot copy a directory into its own descendant');
    expect(getEditorCoreDisplayMessage(moveError)).toContain('移动');
    expect(getEditorCoreDisplayMessage(copyError)).toContain('复制');
    await i18n.changeLanguage('en-US');
    expect(getEditorCoreDisplayMessage(moveError)).toBe(
      'A directory cannot be moved into itself or one of its descendants.',
    );
    expect(getEditorCoreDisplayMessage(copyError)).toBe(
      'A directory cannot be copied into itself or one of its descendants.',
    );
    await i18n.changeLanguage('zh-CN');
    expect(getEditorCoreDisplayMessage(moveError)).toContain('移动');
    expect(getEditorCoreDisplayMessage(copyError)).toContain('复制');
    expect(move).toHaveBeenCalledTimes(1);
    expect(copy).toHaveBeenCalledTimes(1);
    expect(await vfs.listTree('locale-dir')).toEqual(tree);
  });
});
