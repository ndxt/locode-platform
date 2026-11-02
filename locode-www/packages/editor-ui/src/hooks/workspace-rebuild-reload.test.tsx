import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  createEditor,
  TabManager,
  type FSNodeMetadata,
  type VirtualFileSystemAdapter,
  type WorkspaceSyncRecoveryBackup,
} from '@shenbi/editor-core';
import type { PageSchema } from '@shenbi/schema';
import { useWorkspaceHost } from './useWorkspaceHost';

afterEach(cleanup);

const emptySchema = (): PageSchema => ({ id: 'empty', name: 'Empty', body: [] });

async function fixture() {
  const node: FSNodeMetadata = {
    id: 'note',
    type: 'file',
    docType: 'requirement',
    name: 'Note',
    path: '/Note.md',
    parentId: null,
    createdAt: 1,
    updatedAt: 1,
  };
  const vfs = {
    initialize: vi.fn(async () => {}),
    listTree: vi.fn(async () => [node]),
    getNode: vi.fn(async (_project: string, id: string) => (id === node.id ? node : undefined)),
    getNodeByPath: vi.fn(async () => node),
    readFile: vi.fn(async () => 'L2'),
    writeFile: vi.fn(async () => {}),
    createFile: vi.fn(async () => node),
    deleteFile: vi.fn(async () => {}),
    createDirectory: vi.fn(async () => node),
  };
  const tabManager = new TabManager();
  const editor = createEditor({
    tabManager,
    vfs: vfs as unknown as VirtualFileSystemAdapter,
    projectId: 'isolated-rebuild',
  });
  await editor.commands.execute('tab.open', { fileId: node.id, preview: false });
  editor.sessions.updateWorkingContent(node.id, 'W3', true);
  await editor.commands.execute('tab.syncState', { fileId: node.id, isDirty: true });
  editor.sessions.ensureSession({
    fileId: 'hidden',
    docType: 'requirement',
    content: 'saved hidden',
  });
  editor.sessions.updateWorkingContent('hidden', '', true);

  const hook = renderHook(() => {
    const [snapshot, setSnapshot] = useState(() => editor.state.getSnapshot());
    useEffect(() => editor.state.subscribe(setSnapshot), []);
    return useWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'isolated-rebuild',
      activeScenarioSnapshot: {
        schema: emptySchema(),
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      fileEditor: editor,
      shellSnapshot: snapshot,
      tabManager,
      vfs,
      createEmptySchema: emptySchema,
      messages: {
        promptEnterFileName: 'Name',
        promptConfirmClose: 'Close?',
        toolbarUntitled: 'Untitled',
        generationLockReasonFallback: 'Read only',
        statusNoActiveFile: 'No file',
        statusUnsavedShort: 'Unsaved',
        statusSavingShort: 'Saving',
        statusAutoSaved: 'Autosaved',
        statusSavedShort: 'Saved',
      },
      notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
    });
  });
  await waitFor(() => expect(hook.result.current.isDirty).toBe(true));
  const backup: WorkspaceSyncRecoveryBackup = {
    id: 'committed-backup',
    createdAt: 1,
    reason: 'generation-recovery',
    resolution: 'accept-remote',
    files: [
      { fileId: node.id, node, local: 'L2', working: 'W3' },
      { fileId: 'hidden', local: 'saved hidden', working: '' },
    ],
  };
  return { ...hook, editor, tabManager, vfs, backup };
}

function unloadIsBlocked() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

it('retires only archived dirty sessions and removes the real files unload guard before reload', async () => {
  const view = await fixture();
  try {
    expect(unloadIsBlocked()).toBe(true);
    const backup = structuredClone(view.backup);
    const reload = vi.fn(() => {
      expect(view.editor.sessions.getDirtyFileIds()).toEqual([]);
      expect(unloadIsBlocked()).toBe(false);
    });
    await act(async () => {
      await view.result.current.reloadRecoveredWorkspace(view.backup, reload);
    });
    expect(reload).toHaveBeenCalledOnce();
    expect(view.backup).toEqual(backup);
    expect(view.vfs.writeFile).not.toHaveBeenCalled();
  } finally {
    view.unmount();
    view.editor.destroy();
  }
});

it.each(['missing working', 'new edit'] as const)(
  'keeps all live sessions and the unload guard when the backup has %s',
  async (reason) => {
    const view = await fixture();
    try {
      if (reason === 'missing working') delete view.backup.files[1]!.working;
      else act(() => view.editor.sessions.updateWorkingContent('hidden', 'after backup', true));
      const reload = vi.fn();
      await expect(
        view.result.current.reloadRecoveredWorkspace(view.backup, reload),
      ).rejects.toThrow();
      expect(reload).not.toHaveBeenCalled();
      expect(view.editor.sessions.getSession('note')).toMatchObject({
        dirty: true,
        workingContent: 'W3',
      });
      expect(view.editor.sessions.getSession('hidden')?.dirty).toBe(true);
      expect(unloadIsBlocked()).toBe(true);
    } finally {
      view.unmount();
      view.editor.destroy();
    }
  },
);

it('preserves independent unload protection after archived file sessions have been retired', async () => {
  const view = await fixture();
  const otherGuard = (event: Event) => event.preventDefault();
  window.addEventListener('beforeunload', otherGuard);
  try {
    const reload = vi.fn(() => expect(unloadIsBlocked()).toBe(true));
    await act(async () => {
      await view.result.current.reloadRecoveredWorkspace(view.backup, reload);
    });
    expect(reload).toHaveBeenCalledOnce();
  } finally {
    window.removeEventListener('beforeunload', otherGuard);
    view.unmount();
    view.editor.destroy();
  }
});

it('retains a working edit that races with the final core close command', async () => {
  const view = await fixture();
  const execute = view.editor.commands.execute.bind(view.editor.commands);
  vi.spyOn(view.editor.commands, 'execute').mockImplementation(async (command, args) => {
    if (command === 'tab.close' && (args as { fileId: string }).fileId === 'hidden')
      view.editor.sessions.updateWorkingContent('hidden', 'new edit during close', true);
    return execute(command, args);
  });
  try {
    const reload = vi.fn();
    await expect(
      view.result.current.reloadRecoveredWorkspace(view.backup, reload),
    ).rejects.toThrow();
    expect(reload).not.toHaveBeenCalled();
    expect(view.editor.sessions.getSession('hidden')).toMatchObject({
      workingContent: 'new edit during close',
      dirty: true,
    });
    expect(view.editor.sessions.getSession('note')?.workingContent).toBe('W3');
    expect(unloadIsBlocked()).toBe(true);
  } finally {
    view.unmount();
    view.editor.destroy();
  }
});
