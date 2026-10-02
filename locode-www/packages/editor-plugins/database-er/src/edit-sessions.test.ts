import { describe, it, expect, vi } from 'vitest';
import { createEmptyDatabaseDocument } from './document';
import { DatabaseEditSessions } from './edit-sessions';
import { EDITOR_UNSAVED_TAB_REASON, readWorkspaceProtection } from '@shenbi/editor-core';

describe('workspace database edit sessions', () => {
  it('retains inactive buffers and protects the exact database/table, then releases on close', async () => {
    const open = new Set(['one', 'two']);
    let changed = () => {};
    const store = new DatabaseEditSessions(() => open, vi.fn());
    const dispose = store.connect((fn) => {
      changed = fn;
      return () => {};
    });
    const first = store.acquire('one', 'db-a', 'USERS', 'session-test');
    const second = store.acquire('two', 'db-b', 'USERS', 'session-test');
    first.set('columns', ['UNSAVED']);
    first.report('structure', { dirty: true, saving: false });
    changed();
    expect(store.acquire('one', 'db-a', 'USERS', 'session-test').get('columns')).toEqual([
      'UNSAVED',
    ]);
    expect(second.get('columns')).toBeUndefined();
    expect(await readWorkspaceProtection('session-test')).toMatchObject({
      one: expect.any(String),
      'dbtable:["db-a","USERS"]': expect.any(String),
    });
    open.delete('one');
    changed();
    first.set('columns', ['LATE']);
    expect(first.get('columns')).toBeUndefined();
    expect(await readWorkspaceProtection('session-test')).toEqual({});
    dispose();
  });
  it('protects new unsaved resource membership in inactive designs', async () => {
    const open = new Set(['file']);
    let notify = () => {};
    const store = new DatabaseEditSessions(
      () => open,
      vi.fn(),
      () => true,
    );
    const dispose = store.connect((fn) => {
      notify = fn;
      return () => {};
    });
    const document = createEmptyDatabaseDocument('file', 'design');
    document.protectionScope = 'unsaved-resource-test';
    document.resources = [{ resourceId: 'new-db', resourceName: 'New' }];
    store.trackDesign('file', document);
    notify();
    expect(await readWorkspaceProtection('unsaved-resource-test')).toMatchObject({
      file: EDITOR_UNSAVED_TAB_REASON,
      'dbresource:new-db': EDITOR_UNSAVED_TAB_REASON,
    });
    open.clear();
    notify();
    expect(await readWorkspaceProtection('unsaved-resource-test')).toEqual({});
    dispose();
  });
  it('discards all buffers on workspace disposal and ignores late writes', () => {
    const store = new DatabaseEditSessions(() => new Set(['file']), vi.fn());
    const dispose = store.connect(() => () => {});
    const buffer = store.acquire('file', 'db', 'T');
    buffer.set('x', 'unsaved');
    dispose();
    buffer.set('x', 'late');
    expect(buffer.get('x')).toBeUndefined();
  });
});
