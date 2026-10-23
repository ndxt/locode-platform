import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { projectWriteHeaders, type PluginBackendService } from '@shenbi/editor-plugin-api';
import { usePluginContext } from './use-plugin-context';

function createSchema(name: string): PageSchema {
  return {
    id: name,
    name,
    body: [],
  };
}

function renderBackendContext(backend: PluginBackendService) {
  return renderHook(
    (props: { backend: PluginBackendService }) =>
      usePluginContext({
        schema: createSchema('initial'),
        selectedNode: undefined,
        selectedNodeId: undefined,
        replaceSchema: vi.fn(),
        patchSelectedNode: {},
        executeCommand: vi.fn(),
        backend: props.backend,
      }),
    { initialProps: { backend } },
  );
}

describe('usePluginContext', () => {
  it('rejects old backend callbacks after switching project even if its generation is equal', () => {
    const request = vi.fn();
    const backend: PluginBackendService = {
      applicationId: 'old',
      topUnit: 'tenant',
      captureProjectGeneration: () => '1',
      request,
    };
    const { result, rerender } = renderBackendContext(backend);
    const old = result.current.backend!;
    rerender({ backend: { ...backend, applicationId: 'new' } });
    expect(() => old.captureProjectGeneration!()).toThrow('Workspace context changed');
    expect(() => old.request('/app/module', { method: 'POST' })).toThrow(
      'Workspace context changed',
    );
    expect(request).not.toHaveBeenCalled();
    expect(result.current.backend!.captureProjectGeneration!()).toBe('1');
    rerender({ backend });
    expect(() => old.captureProjectGeneration!()).toThrow('Workspace context changed');
    expect(result.current.backend!.captureProjectGeneration!()).toBe('1');
  });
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

  it('backend 项目代数可用于插件受保护请求且保留 BIGINT 字符串', () => {
    const generation = '9007199254740993';
    const captureProjectGeneration = vi.fn(() => generation);
    const request = vi.fn();
    const { result } = renderBackendContext({
      applicationId: 'app-1',
      captureProjectGeneration,
      request,
    });

    expect(projectWriteHeaders(result.current.backend?.captureProjectGeneration?.())).toEqual({
      'X-Project-Generation': generation,
    });
    expect(captureProjectGeneration).toHaveBeenCalledOnce();
    expect(request).not.toHaveBeenCalled();
  });

  it('backend 同作用域回调更新后已有插件桥接使用最新项目代数实现', () => {
    const firstCapture = vi.fn(() => '7');
    const nextCapture = vi.fn(() => '8');
    const backend: PluginBackendService = {
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      userCode: 'user-1',
      captureProjectGeneration: firstCapture,
      request: vi.fn(),
    };
    const { result, rerender } = renderBackendContext(backend);
    const bridgedBackend = result.current.backend;
    expect(bridgedBackend?.captureProjectGeneration?.()).toBe('7');

    rerender({ backend: { ...backend, captureProjectGeneration: nextCapture } });

    expect(result.current.backend).toBe(bridgedBackend);
    expect(bridgedBackend?.captureProjectGeneration?.()).toBe('8');
    expect(firstCapture).toHaveBeenCalledOnce();
    expect(nextCapture).toHaveBeenCalledOnce();
  });

  it('backend 未提供项目代数能力时保持缺失并响应能力增减', () => {
    const backend: PluginBackendService = { applicationId: 'app-1', request: vi.fn() };
    const { result, rerender } = renderBackendContext(backend);

    expect(result.current.backend?.captureProjectGeneration).toBeUndefined();
    expect(() => projectWriteHeaders(result.current.backend?.captureProjectGeneration?.())).toThrow(
      '项目版本上下文尚未加载',
    );

    rerender({ backend: { ...backend, captureProjectGeneration: () => '7' } });
    expect(result.current.backend?.captureProjectGeneration?.()).toBe('7');

    rerender({ backend });
    expect(result.current.backend?.captureProjectGeneration).toBeUndefined();
  });

  it.each([
    'PROJECT_GENERATION_REQUIRED',
    'PROJECT_GENERATION_CHANGED',
    'PROJECT_GENERATION_NOT_READY',
  ])('backend 项目代数守卫异常 %s 原样透传', (code) => {
    const error = Object.assign(new Error('项目版本不可操作'), { code });
    const { result } = renderBackendContext({
      applicationId: 'app-1',
      captureProjectGeneration: () => {
        throw error;
      },
      request: vi.fn(),
    });

    let caught: unknown;
    try {
      result.current.backend?.captureProjectGeneration?.();
    } catch (thrown) {
      caught = thrown;
    }
    expect(caught).toBe(error);
  });

  it('exposes native reload only when the host provides it and forwards the exact target', async () => {
    const filesystem = {
      createFile: vi.fn(async () => 'file-1'),
      readFile: vi.fn(async () => ({})),
      writeFile: vi.fn(async () => undefined),
      deleteFile: vi.fn(async () => undefined),
    };
    const options = {
      schema: createSchema('initial'),
      selectedNode: undefined,
      selectedNodeId: undefined,
      replaceSchema: vi.fn(),
      patchSelectedNode: {},
      executeCommand: vi.fn(),
    };
    const { result, rerender } = renderHook(
      ({ fs }) => usePluginContext({ ...options, filesystem: fs }),
      {
        initialProps: {
          fs: filesystem as typeof filesystem & {
            reloadFile?: (id: string) => Promise<Record<string, unknown>>;
          },
        },
      },
    );
    expect(result.current.filesystem?.reloadFile).toBeUndefined();
    const body = { id: 'native-file', notes: [{ id: 'one' }] };
    const reloadFile = vi.fn(async () => body);
    rerender({ fs: { ...filesystem, reloadFile } });
    await expect(result.current.filesystem!.reloadFile!('node-id')).resolves.toBe(body);
    expect(reloadFile).toHaveBeenCalledExactlyOnceWith('node-id');
    expect(filesystem.readFile).not.toHaveBeenCalled();
    expect(filesystem.writeFile).not.toHaveBeenCalled();
  });

  it('forwards existing workspace change subscriptions without creating another file cache', () => {
    const listener = vi.fn();
    const dispose = vi.fn();
    const subscribe = vi.fn((handler: () => void) => {
      handler();
      return dispose;
    });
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
          readFile: vi.fn(),
          writeFile: vi.fn(),
          deleteFile: vi.fn(),
          subscribe,
        },
      }),
    );
    const unsubscribe = result.current.filesystem!.subscribe!(listener);
    expect(subscribe).toHaveBeenCalledExactlyOnceWith(listener);
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
    expect(dispose).toHaveBeenCalledOnce();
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
