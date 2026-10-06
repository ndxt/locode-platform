import { act, fireEvent, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFileWorkspace, type FileCommandExecutor } from './use-file-workspace';
import { i18n } from '@shenbi/i18n';
import { createEditorCoreDisplayError } from '../../../editor-core/src/i18n';

vi.unmock('@shenbi/i18n');

interface MockCommandsContext {
  listResult?: unknown;
  saveAsResult?: unknown;
}

function createCommands(
  context: MockCommandsContext = {},
): FileCommandExecutor & { execute: ReturnType<typeof vi.fn> } {
  const execute = vi.fn(async (commandId: string, args?: unknown) => {
    if (commandId === 'file.listSchemas') {
      return context.listResult ?? [];
    }
    if (commandId === 'file.saveAs') {
      return context.saveAsResult ?? (args as { name?: string } | undefined)?.name ?? 'saved-file';
    }
    if (commandId === 'file.saveSchema') {
      return undefined;
    }
    if (commandId === 'tab.save') {
      return undefined;
    }
    if (
      commandId === 'editor.undo' ||
      commandId === 'editor.redo' ||
      commandId === 'file.openSchema'
    ) {
      return undefined;
    }
    throw new Error(`Unexpected command: ${commandId}`);
  });
  return { execute };
}

describe('useFileWorkspace', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('zh-CN');
  });

  it('updates a retained local save error and default labels without reloading or replaying save', async () => {
    const commands = createCommands();
    const failure = createEditorCoreDisplayError(
      'Cannot move a directory into its own descendant',
      'fs.moveIntoDescendant',
    );
    const save = vi.fn(async () => {
      throw failure;
    });
    const onError = vi.fn();
    const { result } = renderHook(() =>
      useFileWorkspace({
        mode: 'shell',
        snapshot: {
          currentFileId: 'user-file',
          schemaName: '用户内容',
          isDirty: true,
          canUndo: true,
          canRedo: false,
        },
        commands,
        onError,
        documentActions: { save, undo: vi.fn(), redo: vi.fn() },
      }),
    );
    await waitFor(() => expect(commands.execute).toHaveBeenCalledTimes(1));
    await act(async () => {
      await result.current.handleSave();
    });
    expect(result.current.fileStatus).toContain('移动');
    const sidebar = result.current.filesSidebarTab;
    const primary = result.current.filesPrimaryPanel;
    const refresh = result.current.refreshFiles;
    expect(result.current.filesSidebarTabOptions).not.toHaveProperty('label');
    expect(sidebar?.label).toBe('文件');
    expect(primary?.label).toBe('文件');
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(result.current.fileStatus).toContain('Failed to save file: A directory cannot be moved');
    expect(sidebar?.label).toBe('Files');
    expect(primary?.label).toBe('Files');
    expect(result.current.refreshFiles).toBe(refresh);
    expect(commands.execute).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(failure.message).toBe('Cannot move a directory into its own descendant');
    expect(result.current.isDirty).toBe(true);
    await act(async () => {
      await i18n.changeLanguage('zh-CN');
    });
  });

  it('shell 模式会加载文件并生成 Files tab', async () => {
    const commands = createCommands({
      listResult: [
        { id: 'file-1', name: 'A Page', updatedAt: 1 },
        { id: 'file-2', name: 'B Page', updatedAt: 2 },
      ],
    });
    const { result } = renderHook(() =>
      useFileWorkspace({
        mode: 'shell',
        snapshot: {
          currentFileId: 'file-2',
          schemaName: 'Shell Page',
          isDirty: false,
          canUndo: false,
          canRedo: false,
        },
        commands,
      }),
    );

    await waitFor(() => {
      expect(result.current.activeFileName).toBe('B Page');
    });
    expect(result.current.filesSidebarTab?.id).toBe('files');
    expect(result.current.filesPrimaryPanel?.id).toBe('files');
    expect(commands.execute).toHaveBeenCalledWith('file.listSchemas');
  });

  it('legacy 模式下无 activeFileId 时保存会走另存为', async () => {
    const commands = createCommands({ saveAsResult: 'new-file-id' });
    const { result } = renderHook(() =>
      useFileWorkspace({
        mode: 'scenarios',
        snapshot: {
          currentFileId: undefined,
          schemaName: 'Draft',
          isDirty: true,
          canUndo: false,
          canRedo: false,
        },
        commands,
        promptFileName: () => 'My Draft',
      }),
    );

    act(() => {
      result.current.handleSave();
    });

    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('file.saveAs', { name: 'My Draft' });
    });
    await waitFor(() => {
      expect(result.current.fileStatus).toContain('已保存');
    });
  });

  it('Ctrl+S 会触发保存', async () => {
    const commands = createCommands();
    renderHook(() =>
      useFileWorkspace({
        mode: 'shell',
        snapshot: {
          currentFileId: 'file-1',
          schemaName: 'Demo',
          isDirty: true,
          canUndo: true,
          canRedo: true,
        },
        commands,
      }),
    );

    fireEvent.keyDown(window, { key: 's', ctrlKey: true });

    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('tab.save');
    });
  });

  it('shell 模式无活动文件时保存会给出提示且不触发 saveAs', async () => {
    const onError = vi.fn();
    const commands = createCommands();
    const { result } = renderHook(() =>
      useFileWorkspace({
        mode: 'shell',
        snapshot: {
          currentFileId: undefined,
          schemaName: 'Draft',
          isDirty: true,
          canUndo: false,
          canRedo: false,
        },
        commands,
        onError,
        promptFileName: () => 'ignored',
      }),
    );

    act(() => {
      result.current.handleSave();
    });

    await waitFor(() => {
      expect(result.current.fileStatus).toBe('请先从文件树创建或打开文件');
      expect(onError).toHaveBeenCalledWith('请先从文件树创建或打开文件');
    });
    expect(commands.execute).not.toHaveBeenCalledWith('file.saveAs', expect.anything());
  });

  it('Ctrl+Z / Ctrl+Shift+Z 会触发撤销与重做', async () => {
    const commands = createCommands();
    renderHook(() =>
      useFileWorkspace({
        mode: 'shell',
        snapshot: {
          currentFileId: 'file-1',
          schemaName: 'Demo',
          isDirty: true,
          canUndo: true,
          canRedo: true,
        },
        commands,
      }),
    );

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });

    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('editor.undo');
      expect(commands.execute).toHaveBeenCalledWith('editor.redo');
    });
  });

  it('提供活动文档动作时会优先走统一文档入口', async () => {
    const commands = createCommands();
    const save = vi.fn();
    const undo = vi.fn();
    const redo = vi.fn();

    const { result } = renderHook(() =>
      useFileWorkspace({
        mode: 'shell',
        snapshot: {
          currentFileId: 'file-1',
          schemaName: 'Demo',
          isDirty: false,
          canUndo: false,
          canRedo: false,
        },
        commands,
        documentState: {
          isDirty: true,
          canUndo: true,
          canRedo: true,
        },
        documentActions: {
          save,
          undo,
          redo,
        },
      }),
    );

    act(() => {
      result.current.handleSave();
      result.current.handleUndo();
      result.current.handleRedo();
    });

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
      expect(undo).toHaveBeenCalledTimes(1);
      expect(redo).toHaveBeenCalledTimes(1);
    });
    expect(commands.execute).not.toHaveBeenCalledWith('tab.save');
    expect(commands.execute).not.toHaveBeenCalledWith('editor.undo');
    expect(commands.execute).not.toHaveBeenCalledWith('editor.redo');
  });

  it('提供活动文档动作时不会重复注册全局 Ctrl+S 快捷键', async () => {
    const commands = createCommands();
    const addEventListenerSpy = vi.spyOn(window, 'addEventListener');

    renderHook(() =>
      useFileWorkspace({
        mode: 'shell',
        snapshot: {
          currentFileId: 'file-1',
          schemaName: 'Demo',
          isDirty: true,
          canUndo: true,
          canRedo: true,
        },
        commands,
        documentState: {
          isDirty: true,
          canUndo: true,
          canRedo: true,
        },
        documentActions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      }),
    );

    await waitFor(() => {
      expect(addEventListenerSpy).not.toHaveBeenCalledWith('keydown', expect.any(Function));
    });
  });

  it('输入框聚焦时不劫持 Ctrl+Z', async () => {
    const commands = createCommands();
    renderHook(() =>
      useFileWorkspace({
        mode: 'shell',
        snapshot: {
          currentFileId: 'file-1',
          schemaName: 'Demo',
          isDirty: true,
          canUndo: true,
          canRedo: true,
        },
        commands,
      }),
    );

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    fireEvent.keyDown(input, { key: 'z', ctrlKey: true });

    await waitFor(() => {
      expect(commands.execute).not.toHaveBeenCalledWith('editor.undo');
    });

    document.body.removeChild(input);
  });

  it('脏状态下 beforeunload 会被拦截', async () => {
    const commands = createCommands();
    renderHook(() =>
      useFileWorkspace({
        mode: 'shell',
        snapshot: {
          currentFileId: 'file-1',
          schemaName: 'Demo',
          isDirty: true,
          canUndo: false,
          canRedo: false,
        },
        commands,
      }),
    );

    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('file.listSchemas');
    });

    const beforeUnloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(beforeUnloadEvent);
    expect(beforeUnloadEvent.defaultPrevented).toBe(true);
  });

  it('从脏变干净后 beforeunload 不再拦截', async () => {
    const commands = createCommands();
    const { rerender } = renderHook(
      (props: { isDirty: boolean }) =>
        useFileWorkspace({
          mode: 'shell',
          snapshot: {
            currentFileId: 'file-1',
            schemaName: 'Demo',
            isDirty: props.isDirty,
            canUndo: false,
            canRedo: false,
          },
          commands,
        }),
      {
        initialProps: { isDirty: true },
      },
    );

    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('file.listSchemas');
    });

    const dirtyEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirtyEvent);
    expect(dirtyEvent.defaultPrevented).toBe(true);

    act(() => {
      rerender({ isDirty: false });
    });

    const cleanEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(cleanEvent);
    expect(cleanEvent.defaultPrevented).toBe(false);
  });
});
