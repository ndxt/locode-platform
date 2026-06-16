import { beforeEach, describe, expect, it } from 'vitest';
import {
  LocodeCacheWorkspacePersistenceAdapter,
  LocalWorkspacePersistenceAdapter,
  readWorkbenchLayoutSnapshot,
  readWorkbenchPreferencesSnapshot,
  WORKSPACE_LAYOUT_NAMESPACE,
  type WorkspacePersistenceAdapter,
  WORKSPACE_PREFERENCES_NAMESPACE,
  WORKSPACE_WORKBENCH_KEY,
} from './workspace-persistence';

function getScopedStorageKey(workspaceId: string, namespace: string, key: string) {
  return `shenbi:workspace:${workspaceId}:${namespace}:${key}`;
}

function createMemoryWorkspacePersistenceAdapter() {
  const records = new Map<string, unknown>();
  const adapter: WorkspacePersistenceAdapter = {
    getJSON: async <T>(workspaceId: string, namespace: string, key: string) =>
      records.get(`${workspaceId}:${namespace}:${key}`) as T | undefined,
    setJSON: async <T>(workspaceId: string, namespace: string, key: string, value: T) => {
      records.set(`${workspaceId}:${namespace}:${key}`, value);
    },
    remove: async (workspaceId: string, namespace: string, key: string) => {
      records.delete(`${workspaceId}:${namespace}:${key}`);
    },
  };
  return { adapter, records };
}

describe('workspace persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('会把旧的 shenbi-locale 迁移到 workspace 偏好配置', async () => {
    const adapter = new LocalWorkspacePersistenceAdapter(window.localStorage);
    window.localStorage.setItem('shenbi-locale', 'en-US');

    const preferences = await adapter.getJSON<{ locale?: string }>(
      'workspace-a',
      WORKSPACE_PREFERENCES_NAMESPACE,
      WORKSPACE_WORKBENCH_KEY,
    );

    expect(preferences).toEqual({ locale: 'en-US' });
    expect(window.localStorage.getItem('shenbi-locale')).toBeNull();
    expect(window.localStorage.getItem('shenbi:workspace:workspace-a:preferences:workbench')).toBe(
      JSON.stringify({ locale: 'en-US' }),
    );
  });

  it('会把 workspace 配置写入 Locode 统一缓存空间', async () => {
    const adapter = new LocodeCacheWorkspacePersistenceAdapter(window.localStorage);
    window.localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'token-a' }));

    await adapter.setJSON('workspace-a', 'ai-agents', 'runtime-preferences', {
      modelSelection: { provider: 'qwen', model: 'qwen3.6-plus' },
    });

    expect(await adapter.getJSON('workspace-a', 'ai-agents', 'runtime-preferences')).toEqual({
      modelSelection: { provider: 'qwen', model: 'qwen3.6-plus' },
    });
    expect(JSON.parse(window.localStorage.getItem('locode2_store') ?? '{}')).toEqual({
      accessToken: 'token-a',
      workspacePersistence: {
        'workspace-a:ai-agents:runtime-preferences': {
          modelSelection: { provider: 'qwen', model: 'qwen3.6-plus' },
        },
      },
    });
  });

  it('会从旧 workspace key 迁移到 Locode 统一缓存空间', async () => {
    const adapter = new LocodeCacheWorkspacePersistenceAdapter(window.localStorage);
    window.localStorage.setItem(
      'shenbi:workspace:workspace-a:layout:workbench',
      JSON.stringify({ showAssistantPanel: true, assistantPanelSize: 480 }),
    );

    const layout = await adapter.getJSON('workspace-a', 'layout', 'workbench');

    expect(layout).toEqual({ showAssistantPanel: true, assistantPanelSize: 480 });
    expect(JSON.parse(window.localStorage.getItem('locode2_store') ?? '{}')).toEqual({
      workspacePersistence: {
        'workspace-a:layout:workbench': {
          showAssistantPanel: true,
          assistantPanelSize: 480,
        },
      },
    });
    expect(window.localStorage.getItem('shenbi:workspace:workspace-a:layout:workbench')).toBe(
      JSON.stringify({ showAssistantPanel: true, assistantPanelSize: 480 }),
    );
  });

  it('可同步读取 Locode 缓存中的工作台偏好快照', () => {
    window.localStorage.setItem(
      'shenbi:workspace:workspace-a:preferences:workbench',
      JSON.stringify({ locale: 'zh-CN' }),
    );
    window.localStorage.setItem(
      'locode2_store',
      JSON.stringify({
        workspacePersistence: {
          'workspace-a:preferences:workbench': {
            theme: 'light',
          },
        },
      }),
    );

    expect(
      readWorkbenchPreferencesSnapshot('workspace-a', {
        storage: window.localStorage,
        preferredSource: 'locode-cache',
      }),
    ).toEqual({
      theme: 'light',
      locale: 'zh-CN',
    });
  });

  it('可同步读取 Locode 缓存中的工作台布局快照', () => {
    window.localStorage.setItem(
      getScopedStorageKey('workspace-a', WORKSPACE_LAYOUT_NAMESPACE, WORKSPACE_WORKBENCH_KEY),
      JSON.stringify({ showSidebar: false }),
    );
    window.localStorage.setItem(
      'locode2_store',
      JSON.stringify({
        workspacePersistence: {
          'workspace-a:layout:workbench': {
            activeWorkbenchModeId: 'admin',
          },
        },
      }),
    );

    expect(
      readWorkbenchLayoutSnapshot('workspace-a', {
        storage: window.localStorage,
        preferredSource: 'locode-cache',
      }),
    ).toEqual({
      showSidebar: false,
      activeWorkbenchModeId: 'admin',
    });
  });

  it('会把 shell-session 写入 IndexedDB 适配器而不是 locode2_store', async () => {
    const indexedDBPersistence = createMemoryWorkspacePersistenceAdapter();
    const adapter = new LocodeCacheWorkspacePersistenceAdapter(
      window.localStorage,
      undefined,
      indexedDBPersistence.adapter,
    );
    const session = {
      tabs: { tabs: [{ kind: 'workbench', fileId: 'workbench:settings' }], activeTabId: undefined },
      expandedIds: ['pages'],
    };

    await adapter.setJSON('workspace-a', 'preview-debug', 'shell-session', session);

    expect(indexedDBPersistence.records.get('workspace-a:preview-debug:shell-session')).toEqual(
      session,
    );
    expect(JSON.parse(window.localStorage.getItem('locode2_store') ?? '{}')).toEqual({});
  });

  it('保存小偏好时会清理 locode2_store 中历史混入的大型 shell-session', async () => {
    const indexedDBPersistence = createMemoryWorkspacePersistenceAdapter();
    const adapter = new LocodeCacheWorkspacePersistenceAdapter(
      window.localStorage,
      undefined,
      indexedDBPersistence.adapter,
    );
    window.localStorage.setItem(
      'locode2_store',
      JSON.stringify({
        accessToken: 'token-a',
        workspacePersistence: {
          'workspace-a:preview-debug:shell-session': {
            tabs: { tabs: [{ kind: 'file', fileId: 'large' }], activeTabId: 'large' },
            dirtyContents: { large: { raw: 'x'.repeat(10_000) } },
            expandedIds: [],
          },
          'workspace-a:ai-agents:runtime-preferences': {
            modelSelection: { provider: 'qwen', model: 'qwen3.6-plus' },
          },
        },
      }),
    );

    await adapter.setJSON('workspace-a', 'layout', 'workbench', {
      showAssistantPanel: true,
    });

    expect(JSON.parse(window.localStorage.getItem('locode2_store') ?? '{}')).toEqual({
      accessToken: 'token-a',
      workspacePersistence: {
        'workspace-a:ai-agents:runtime-preferences': {
          modelSelection: { provider: 'qwen', model: 'qwen3.6-plus' },
        },
        'workspace-a:layout:workbench': {
          showAssistantPanel: true,
        },
      },
    });
  });

  it('会把旧 localStorage shell-session 迁移到 IndexedDB 并删除旧 key', async () => {
    const indexedDBPersistence = createMemoryWorkspacePersistenceAdapter();
    const adapter = new LocodeCacheWorkspacePersistenceAdapter(
      window.localStorage,
      undefined,
      indexedDBPersistence.adapter,
    );
    const session = {
      tabs: { tabs: [{ kind: 'workbench', fileId: 'workbench:settings' }], activeTabId: undefined },
      expandedIds: ['pages'],
    };
    const oldKey = getScopedStorageKey('workspace-a', 'preview-debug', 'shell-session');
    window.localStorage.setItem(oldKey, JSON.stringify(session));

    await expect(adapter.getJSON('workspace-a', 'preview-debug', 'shell-session')).resolves.toEqual(
      session,
    );

    expect(indexedDBPersistence.records.get('workspace-a:preview-debug:shell-session')).toEqual(
      session,
    );
    expect(window.localStorage.getItem(oldKey)).toBeNull();
    expect(JSON.parse(window.localStorage.getItem('locode2_store') ?? '{}')).toEqual({});
  });

  it('IndexedDB 不可用时 shell-session 失败不影响小偏好保存', async () => {
    const failingIndexedDBAdapter: WorkspacePersistenceAdapter = {
      getJSON: async () => undefined,
      setJSON: async () => {
        throw new Error('IndexedDB is not available');
      },
      remove: async () => undefined,
    };
    const adapter = new LocodeCacheWorkspacePersistenceAdapter(
      window.localStorage,
      undefined,
      failingIndexedDBAdapter,
    );

    await expect(
      adapter.setJSON('workspace-a', 'preview-debug', 'shell-session', {
        tabs: { tabs: [], activeTabId: undefined },
        expandedIds: [],
      }),
    ).rejects.toThrow('IndexedDB is not available');

    await adapter.setJSON('workspace-a', 'layout', 'workbench', {
      showAssistantPanel: true,
    });

    expect(JSON.parse(window.localStorage.getItem('locode2_store') ?? '{}')).toEqual({
      workspacePersistence: {
        'workspace-a:layout:workbench': {
          showAssistantPanel: true,
        },
      },
    });
  });

  it('locode2_store 超限时会压缩历史缓存后保存 workspace 配置', async () => {
    const entries = new Map<string, string>();
    let failedLargeWrite = false;
    const storage: Storage = {
      get length() {
        return entries.size;
      },
      clear: () => entries.clear(),
      getItem: (key) => entries.get(key) ?? null,
      key: (index) => Array.from(entries.keys())[index] ?? null,
      removeItem: (key) => entries.delete(key),
      setItem: (key, value) => {
        if (key === 'locode2_store' && value.includes('oversizedHistory')) {
          failedLargeWrite = true;
          throw new DOMException('quota exceeded', 'QuotaExceededError');
        }
        entries.set(key, value);
      },
    };
    const adapter = new LocodeCacheWorkspacePersistenceAdapter(storage);
    entries.set(
      'locode2_store',
      JSON.stringify({
        accessToken: 'token-a',
        currentApplication: {
          applicationId: 'app-a',
          appName: '应用A',
          topUnit: 'top-a',
          largePayload: 'x'.repeat(10_000),
        },
        oversizedHistory: 'x'.repeat(10_000),
      }),
    );

    await adapter.setJSON('workspace-a', 'layout', 'workbench', {
      showAssistantPanel: true,
    });

    expect(failedLargeWrite).toBe(true);
    expect(JSON.parse(storage.getItem('locode2_store') ?? '{}')).toEqual({
      accessToken: 'token-a',
      currentApplication: {
        applicationId: 'app-a',
        appName: '应用A',
        topUnit: 'top-a',
      },
      workspacePersistence: {
        'workspace-a:layout:workbench': {
          showAssistantPanel: true,
        },
      },
    });
  });
});
