import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { usePreviewPersistence } from './usePreviewPersistence';
import type { RenderMode, ScenarioKey } from '../preview-types';

describe('usePreviewPersistence', () => {
  it('会恢复场景和 render mode，并继续持久化后续变更', async () => {
    const setJSON = vi.fn(async () => undefined);
    const workspacePersistence = {
      getJSON: vi.fn(async <T,>(_: string, key: string) => {
        if (key === 'active-scenario') {
          return 'tree-management' as T;
        }
        if (key === 'canvas-render-mode') {
          return 'direct' as T;
        }
        return null;
      }),
      setJSON,
    } as const;

    const { result } = renderHook(() => {
      const [activeScenario, setActiveScenario] = useState<ScenarioKey>('user-management');
      const [renderMode, setRenderMode] = useState<RenderMode>('iframe');

      usePreviewPersistence({
        appMode: 'shell',
        activeProjectId: 'local-1',
        localPreview: true,
        activeScenario,
        setActiveScenario,
        renderMode,
        setRenderMode,
        fileEditor: {
          commands: {
            execute: vi.fn(async () => undefined),
          },
        },
        fileExplorerExpandedIds: [],
        fileExplorerFocusedId: undefined,
        setFileExplorerExpandedIds: vi.fn(),
        setFileExplorerFocusedId: vi.fn(),
        scenarioValues: ['user-management', 'tree-management'],
        tabManager: {
          restoreSnapshot: vi.fn(),
        },
        tabSnapshot: {
          tabs: [],
          activeTabId: undefined,
        },
        vfs: {
          listTree: vi.fn(async () => []),
          readFile: vi.fn(async () => ({})),
        },
        vfsInitialized: false,
        vfsInitializationFailed: true,
        workspacePersistence: workspacePersistence as any,
        sessions: {
          snapshotAll: vi.fn(() => ({})),
          restoreAll: vi.fn(),
        } as any,
      });

      return {
        activeScenario,
        setActiveScenario,
        renderMode,
        setRenderMode,
      };
    });

    await waitFor(() => {
      expect(result.current.activeScenario).toBe('tree-management');
      expect(result.current.renderMode).toBe('direct');
    });

    await act(async () => {
      result.current.setActiveScenario('user-management');
      result.current.setRenderMode('iframe');
    });

    await waitFor(() => {
      expect(setJSON).toHaveBeenCalledWith('preview-debug', 'active-scenario', 'user-management');
      expect(setJSON).toHaveBeenCalledWith('preview-debug', 'canvas-render-mode', 'iframe');
    });
  });

  it.each([
    { localPreview: true, userCode: undefined, key: 'shell-session:project-b' },
    {
      localPreview: false,
      userCode: 'owner',
      key: 'owned-shell-session:v1:["env","owner","tenant","project-b"]',
    },
    {
      localPreview: false,
      userCode: 'another',
      key: 'owned-shell-session:v1:["env","another","tenant","project-b"]',
    },
    { localPreview: false, userCode: undefined, key: undefined },
  ])(
    'uses the correct snapshot for localPreview=$localPreview and account=$userCode',
    async ({ localPreview, userCode, key: expectedKey }) => {
      const restoreSnapshot = vi.fn();
      const execute = vi.fn(async () => undefined);
      const workspacePersistence = {
        getJSON: vi.fn(async <T,>(_: string, key: string) => {
          if (key === expectedKey) {
            return {
              ownerKey: expectedKey,
              tabs: {
                tabs: [],
                activeTabId: undefined,
              },
              expandedIds: [],
            } as T;
          }
          return null;
        }),
        setJSON: vi.fn(async () => undefined),
      } as const;

      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        writable: true,
        value: {},
      });

      renderHook(() => {
        const [activeScenario, setActiveScenario] = useState<ScenarioKey>('user-management');
        const [renderMode, setRenderMode] = useState<RenderMode>('iframe');

        usePreviewPersistence({
          appMode: 'shell',
          activeProjectId: 'project-b',
          localPreview,
          ideApplicationScope: userCode
            ? {
                userCode,
                environment: 'env',
                topUnit: 'tenant',
                applicationId: 'project-b',
                isCurrent: () => true,
              }
            : undefined,
          activeScenario,
          setActiveScenario,
          renderMode,
          setRenderMode,
          fileEditor: {
            commands: {
              execute,
            },
          },
          fileExplorerExpandedIds: [],
          fileExplorerFocusedId: undefined,
          setFileExplorerExpandedIds: vi.fn(),
          setFileExplorerFocusedId: vi.fn(),
          scenarioValues: ['user-management', 'tree-management'],
          tabManager: {
            restoreSnapshot,
          },
          tabSnapshot: {
            tabs: [],
            activeTabId: undefined,
          },
          vfs: {
            listTree: vi.fn(async () => []),
            readFile: vi.fn(async () => ({})),
          },
          vfsInitialized: true,
          vfsInitializationFailed: false,
          workspacePersistence: workspacePersistence as any,
          sessions: {
            ensureSession: vi.fn(),
            getSession: vi.fn(),
          } as any,
        });
      });

      await waitFor(() => {
        expect(workspacePersistence.getJSON).toHaveBeenCalledWith(
          'preview-debug',
          'active-scenario',
        );
        const snapshotKeys = workspacePersistence.getJSON.mock.calls
          .map(([, key]) => key)
          .filter((key) => key.includes('shell-session'));
        expect(snapshotKeys).toEqual(expectedKey ? [expectedKey] : []);
      });
    },
  );

  it.each([false, true])(
    '按调用方过滤规则丢弃不识别的工作台标签，保留测试标签：%s',
    async (keepTestTab) => {
      const restoreSnapshot = vi.fn();
      const execute = vi.fn(async () => undefined);
      const testTab = {
        fileId: 'workbench:resource-details:api-1',
        fileName: '查询 · 详情',
        kind: 'workbench',
        viewId: 'resource-details',
        instanceId: 'api-1',
        isDirty: false,
      };
      const workspacePersistence = {
        getJSON: vi.fn(async <T,>(_: string, key: string) => {
          if (key === 'shell-session:project-empty') {
            return {
              tabs: {
                tabs: [
                  {
                    fileId: 'workbench:admin.myApplications',
                    fileName: '我的应用',
                    kind: 'workbench',
                    viewId: 'admin.myApplications',
                    isDirty: false,
                  },
                  {
                    fileId: 'workbench:application-map.workspace',
                    fileName: '网站地图',
                    kind: 'workbench',
                    viewId: 'application-map.workspace',
                    isDirty: false,
                  },
                  ...(keepTestTab ? [testTab] : []),
                ],
                activeTabId: 'workbench:application-map.workspace',
              },
              expandedIds: [],
            } as T;
          }
          return null;
        }),
        setJSON: vi.fn(async () => undefined),
      } as const;

      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        writable: true,
        value: {},
      });

      renderHook(() => {
        const [activeScenario, setActiveScenario] = useState<ScenarioKey>('user-management');
        const [renderMode, setRenderMode] = useState<RenderMode>('iframe');

        usePreviewPersistence({
          appMode: 'shell',
          activeProjectId: 'project-empty',
          localPreview: true,
          activeScenario,
          setActiveScenario,
          renderMode,
          setRenderMode,
          fileEditor: {
            commands: {
              execute,
            },
          },
          fileExplorerExpandedIds: [],
          fileExplorerFocusedId: undefined,
          setFileExplorerExpandedIds: vi.fn(),
          setFileExplorerFocusedId: vi.fn(),
          scenarioValues: ['user-management', 'tree-management'],
          tabManager: {
            restoreSnapshot,
          },
          tabSnapshot: {
            tabs: [],
            activeTabId: undefined,
          },
          vfs: {
            listTree: vi.fn(async () => []),
            readFile: vi.fn(async () => ({})),
          },
          vfsInitialized: true,
          vfsInitializationFailed: false,
          workspacePersistence: workspacePersistence as any,
          sessions: {
            ensureSession: vi.fn(),
            getSession: vi.fn(),
          } as any,
          shouldRestoreShellTab: (tab) =>
            tab.kind !== 'workbench' ||
            (!tab.viewId.startsWith('admin.') && tab.viewId !== 'application-map.workspace'),
        });
      });

      await waitFor(() => {
        expect(restoreSnapshot).toHaveBeenCalledWith({
          tabs: keepTestTab ? [expect.objectContaining(testTab)] : [],
          activeTabId: keepTestTab ? testTab.fileId : undefined,
        });
        expect(execute).toHaveBeenCalledWith('editor.restoreSnapshot', {
          snapshot: {
            schema: expect.objectContaining({ id: expect.any(String) }),
            isDirty: false,
          },
        });
      });
    },
  );

  it('admin entry does not restore or persist shell session tabs', async () => {
    const workspacePersistence = {
      getJSON: vi.fn(async () => null),
      setJSON: vi.fn(async () => undefined),
    } as const;

    renderHook(() => {
      const [activeScenario, setActiveScenario] = useState<ScenarioKey>('user-management');
      const [renderMode, setRenderMode] = useState<RenderMode>('iframe');

      usePreviewPersistence({
        appMode: 'shell',
        activeProjectId: 'locode-admin-workspace',
        localPreview: false,
        shellSessionPersistenceEnabled: false,
        activeScenario,
        setActiveScenario,
        renderMode,
        setRenderMode,
        fileEditor: {
          commands: {
            execute: vi.fn(async () => undefined),
          },
        },
        fileExplorerExpandedIds: [],
        fileExplorerFocusedId: undefined,
        setFileExplorerExpandedIds: vi.fn(),
        setFileExplorerFocusedId: vi.fn(),
        scenarioValues: ['user-management', 'tree-management'],
        tabManager: {
          restoreSnapshot: vi.fn(),
        },
        tabSnapshot: {
          tabs: [],
          activeTabId: undefined,
        },
        vfs: {
          listTree: vi.fn(async () => []),
          readFile: vi.fn(async () => ({})),
        },
        vfsInitialized: true,
        vfsInitializationFailed: false,
        workspacePersistence: workspacePersistence as any,
        sessions: {
          ensureSession: vi.fn(),
          getSession: vi.fn(),
        } as any,
      });
    });

    await waitFor(() => {
      expect(workspacePersistence.getJSON).not.toHaveBeenCalledWith(
        'preview-debug',
        'shell-session:locode-admin-workspace',
      );
      expect(workspacePersistence.setJSON).not.toHaveBeenCalledWith(
        'preview-debug',
        'shell-session:locode-admin-workspace',
        expect.anything(),
      );
    });
  });
});
