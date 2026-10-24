import { describe, it, expect, vi } from 'vitest';
import { createEmptyDatabaseDocument } from './document';
import { DatabaseEditSessions } from './edit-sessions';
import { tableIdentityKey } from './table-identity';
import { EDITOR_UNSAVED_TAB_REASON, readWorkspaceProtection } from '@shenbi/editor-core';

describe('workspace database edit sessions', () => {
  it('publishes current dirty or saving structure buffers without including other edit domains', () => {
    const store = new DatabaseEditSessions(() => new Set(['one', 'two']), vi.fn());
    const disconnect = store.connect(() => () => {});
    const changed = vi.fn();
    const unsubscribe = store.subscribe(changed);
    const first = store.acquire('one', 'db-a', 'users');
    const otherResource = store.acquire('one', 'db-b', 'USERS');
    const otherFile = store.acquire('two', 'db-a', 'USERS');
    const rows = [{ name: '', type: '', __editStatus: 'added' }];
    const removedRows = [{ name: 'OLD', type: 'string', __editStatus: 'deleted' }];
    first.set('structureRows', rows);
    otherResource.set('structureRows', removedRows);
    otherFile.set('structureRows', [{ name: 'IN_OTHER_FILE' }]);
    first.report('properties', { dirty: true, saving: false });
    expect(store.getDraftEdits('one').size).toBe(0);
    const beforeDirty = store.getRevision();
    first.report('structure', { dirty: true, saving: false });
    otherResource.report('structure', { dirty: false, saving: true });
    otherFile.report('structure', { dirty: true, saving: false });
    expect(store.getRevision()).toBeGreaterThan(beforeDirty);
    expect(store.getDraftEdits('one')).toEqual(
      new Map([
        [tableIdentityKey('db-a', 'USERS'), rows],
        [tableIdentityKey('db-b', 'USERS'), removedRows],
      ]),
    );
    expect(store.getDraftEdits('one').get(tableIdentityKey('db-a', 'USERS'))).toBe(rows);
    const stableRevision = store.getRevision();
    first.report('structure', { dirty: true, saving: false });
    expect(store.getRevision()).toBe(stableRevision);
    const updatedRows = [{ name: 'ID', type: 'long', __editStatus: 'modified' }];
    first.set('structureRows', updatedRows);
    expect(store.getRevision()).toBeGreaterThan(stableRevision);
    expect(store.getDraftEdits('one').get(tableIdentityKey('db-a', 'USERS'))).toBe(updatedRows);
    first.report('structure', { dirty: false, saving: false });
    expect(store.getDraftEdits('one').has(tableIdentityKey('db-a', 'USERS'))).toBe(false);
    expect(changed).toHaveBeenCalled();
    unsubscribe();
    disconnect();
  });

  it('notifies report consumers when a file closes and ignores disposed session updates', () => {
    const open = new Set(['file']);
    let collect = () => {};
    const store = new DatabaseEditSessions(() => open, vi.fn());
    const disconnect = store.connect((listener) => {
      collect = listener;
      return () => {};
    });
    const session = store.acquire('file', 'db', 'T');
    session.set('structureRows', []);
    session.report('structure', { dirty: true, saving: false });
    const beforeClose = store.getRevision();
    open.clear();
    collect();
    expect(store.getRevision()).toBeGreaterThan(beforeClose);
    expect(store.getDraftEdits('file').size).toBe(0);
    const afterClose = store.getRevision();
    session.set('structureRows', [{ name: 'LATE' }]);
    session.report('structure', { dirty: true, saving: false });
    expect(store.getRevision()).toBe(afterClose);
    disconnect();
  });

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
