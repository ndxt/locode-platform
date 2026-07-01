import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { usePluginContext } from './use-plugin-context';

function createSchema(name: string): PageSchema {
  return {
    id: name,
    name,
    body: [],
  };
}

describe('usePluginContext', () => {
  it('document/selection subscribe 会同步最新状态', () => {
    const replaceSchema = vi.fn();
    const executeCommand = vi.fn();
    const patchSelectedNode = {
      props: vi.fn(),
    };
    const { result, rerender } = renderHook(
      (props: { name: string; selectedNodeId?: string }) =>
        usePluginContext({
          schema: createSchema(props.name),
          selectedNode: props.selectedNodeId
            ? { id: props.selectedNodeId, component: 'Button' }
            : undefined,
          selectedNodeId: props.selectedNodeId,
          replaceSchema,
          patchSelectedNode,
          executeCommand,
        }),
      {
        initialProps: { name: 'initial', selectedNodeId: 'body.0' },
      },
    );

    const documentListener = vi.fn();
    const selectionListener = vi.fn();
    const unsubscribeDocument = result.current.document?.subscribe?.(documentListener);
    const unsubscribeSelection = result.current.selection?.subscribe?.(selectionListener);

    expect(documentListener).toHaveBeenLastCalledWith(createSchema('initial'));
    expect(selectionListener).toHaveBeenLastCalledWith('body.0');

    rerender({ name: 'next', selectedNodeId: 'body.1' });

    expect(result.current.document?.getSchema?.().name).toBe('next');
    expect(result.current.selection?.getSelectedNodeId?.()).toBe('body.1');
    expect(documentListener).toHaveBeenLastCalledWith(createSchema('next'));
    expect(selectionListener).toHaveBeenLastCalledWith('body.1');

    unsubscribeDocument?.();
    unsubscribeSelection?.();
  });

  it('commands 和 replaceSchema 会透传到宿主实现', async () => {
    const replaceSchema = vi.fn();
    const executeCommand = vi.fn(async () => 'ok');
    const confirm = vi.fn(async () => true);
    const { result } = renderHook(() =>
      usePluginContext({
        schema: createSchema('initial'),
        selectedNode: undefined,
        selectedNodeId: undefined,
        replaceSchema,
        patchSelectedNode: {},
        executeCommand,
        notifications: { success: vi.fn() },
        dialogs: { confirm },
      }),
    );

    act(() => {
      result.current.document?.replaceSchema?.(createSchema('next'));
    });
    expect(replaceSchema).toHaveBeenCalledWith(createSchema('next'));

    await expect(result.current.commands?.execute?.('file.saveSchema')).resolves.toBe('ok');
    expect(executeCommand).toHaveBeenCalledWith('file.saveSchema');
    await expect(result.current.dialogs?.confirm?.('确认吗？')).resolves.toBe(true);
    expect(confirm).toHaveBeenCalledWith('确认吗？');
  });

  it('backend request 会透传到宿主并跟随应用上下文更新', async () => {
    const request = vi.fn(async () => ({ ok: true }));
    const { result, rerender } = renderHook(
      (props: { applicationId: string }) =>
        usePluginContext({
          schema: createSchema('initial'),
          selectedNode: undefined,
          selectedNodeId: undefined,
          replaceSchema: vi.fn(),
          patchSelectedNode: {},
          executeCommand: vi.fn(),
          backend: {
            applicationId: props.applicationId,
            topUnit: 'tenant-1',
            request,
          },
        }),
      {
        initialProps: { applicationId: 'app-1' },
      },
    );

    expect(result.current.backend?.applicationId).toBe('app-1');
    await expect(result.current.backend?.request('/app/module/list/app-1/true')).resolves.toEqual({
      ok: true,
    });
    expect(request).toHaveBeenCalledWith('/app/module/list/app-1/true', undefined);

    rerender({ applicationId: 'app-2' });

    expect(result.current.backend?.applicationId).toBe('app-2');
  });

  it('filesystem create/delete options 会透传到宿主实现', async () => {
    const createFile = vi.fn(async () => 'file-1');
    const deleteFile = vi.fn(async () => undefined);
    const { result } = renderHook(() =>
      usePluginContext({
        schema: createSchema('initial'),
        selectedNode: undefined,
        selectedNodeId: undefined,
        replaceSchema: vi.fn(),
        patchSelectedNode: {},
        executeCommand: vi.fn(),
        filesystem: {
          createFile,
          readFile: vi.fn(async () => ({})),
          writeFile: vi.fn(async () => undefined),
          deleteFile,
        },
      }),
    );

    await expect(
      result.current.filesystem?.createFile?.('__hidden', 'db', {}, undefined, {
        id: 'hidden-id',
        suppressFileTreeRefresh: true,
      }),
    ).resolves.toBe('file-1');
    await result.current.filesystem?.deleteFile?.('hidden-id', {
      suppressFileTreeRefresh: true,
    });

    expect(createFile).toHaveBeenCalledWith('__hidden', 'db', {}, undefined, {
      id: 'hidden-id',
      suppressFileTreeRefresh: true,
    });
    expect(deleteFile).toHaveBeenCalledWith('hidden-id', {
      suppressFileTreeRefresh: true,
    });
  });

  it('filesystem debug session methods 会透传到宿主实现', async () => {
    const startDebugSession = vi.fn(async () => ({ sessionId: 'debug-1', status: 'paused' }));
    const sendDebugCommand = vi.fn(async () => ({ sessionId: 'debug-1', status: 'completed' }));
    const stopDebugSession = vi.fn(async () => ({ sessionId: 'debug-1', status: 'stopped' }));
    const { result } = renderHook(() =>
      usePluginContext({
        schema: createSchema('initial'),
        selectedNode: undefined,
        selectedNodeId: undefined,
        replaceSchema: vi.fn(),
        patchSelectedNode: {},
        executeCommand: vi.fn(),
        filesystem: {
          createFile: vi.fn(),
          readFile: vi.fn(async () => ({})),
          writeFile: vi.fn(async () => undefined),
          deleteFile: vi.fn(async () => undefined),
          startDebugSession,
          sendDebugCommand,
          stopDebugSession,
        },
      }),
    );

    await expect(
      result.current.filesystem?.startDebugSession?.(
        'api-1',
        { query: { pageNo: 1 } },
        { method: 'POST', runTargetNodeId: 'data2' },
      ),
    ).resolves.toEqual({ sessionId: 'debug-1', status: 'paused' });
    await expect(
      result.current.filesystem?.sendDebugCommand?.('debug-1', { command: 'continue' }),
    ).resolves.toEqual({ sessionId: 'debug-1', status: 'completed' });
    await expect(result.current.filesystem?.stopDebugSession?.('debug-1')).resolves.toEqual({
      sessionId: 'debug-1',
      status: 'stopped',
    });

    expect(startDebugSession).toHaveBeenCalledWith(
      'api-1',
      { query: { pageNo: 1 } },
      { method: 'POST', runTargetNodeId: 'data2' },
    );
    expect(sendDebugCommand).toHaveBeenCalledWith('debug-1', { command: 'continue' });
    expect(stopDebugSession).toHaveBeenCalledWith('debug-1');
  });
});
