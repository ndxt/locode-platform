import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage, i18n } from '@shenbi/i18n';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { AppShell } from '../../../packages/editor-ui/src/ui/AppShell';
import {
  WORKSPACE_PREFERENCES_NAMESPACE,
  WORKSPACE_WORKBENCH_KEY,
  type WorkspacePersistenceAdapter,
} from '../../../packages/editor-ui/src/persistence/workspace-persistence';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await changeLanguage('zh-CN');
});

describe('shared title bar language switcher', () => {
  it('uses one locale and preference across admin and IDE modes, and restores the choice', async () => {
    await changeLanguage('zh-CN');
    const preferences = new Map<string, unknown>();
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi
        .fn()
        .mockImplementation((_workspaceId, namespace, key) =>
          Promise.resolve(preferences.get(`${namespace}:${key}`)),
        ),
      setJSON: vi.fn().mockImplementation((_workspaceId, namespace, key, value) => {
        preferences.set(`${namespace}:${key}`, value);
        return Promise.resolve();
      }),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const plugins = [
      defineEditorPlugin({
        id: 'test.language-modes',
        name: 'Language mode fixture',
        contributes: {
          workbenchViews: [
            {
              id: 'test.admin',
              modeId: 'admin',
              label: 'Admin fixture',
              render: () => <div>Admin fixture</div>,
            },
            {
              id: 'test.ide',
              modeId: 'ide',
              label: 'IDE fixture',
              render: () => <div>IDE fixture</div>,
            },
          ],
        },
      }),
    ];
    const tabs = [
      {
        kind: 'workbench' as const,
        fileId: 'test:admin',
        viewId: 'test.admin',
        fileName: '我的管理页',
        isDirty: false,
      },
      {
        kind: 'workbench' as const,
        fileId: 'test:ide',
        viewId: 'test.ide',
        fileName: '我的编辑页',
        isDirty: true,
      },
    ];
    const props = {
      workspaceId: 'language-modes',
      persistenceAdapter: adapter,
      plugins,
      tabs,
      onOpenDocuments: vi.fn(),
    };
    const view = render(
      <AppShell {...props} activeTabId="test:admin">
        <div />
      </AppShell>,
    );
    await waitFor(() =>
      expect(adapter.setJSON).toHaveBeenCalledWith(
        'language-modes',
        WORKSPACE_PREFERENCES_NAMESPACE,
        WORKSPACE_WORKBENCH_KEY,
        expect.objectContaining({ locale: 'zh-CN' }),
      ),
    );

    const documents = screen.getByRole('button', { name: '文档中心' });
    const language = screen.getByRole('button', { name: '语言' });
    const theme = screen.getByRole('button', { name: '切换主题' });
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    fireEvent.click(documents);
    expect(openSpy).toHaveBeenCalledWith('/documents/', '_blank', 'noopener,noreferrer');
    expect(props.onOpenDocuments).not.toHaveBeenCalled();
    openSpy.mockRestore();
    expect(
      documents.compareDocumentPosition(language) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(language.compareDocumentPosition(theme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: '最大化中心区域' })).not.toBeInTheDocument();
    fireEvent.click(language);
    expect(screen.getByRole('button', { name: '简体中文' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'English' }));

    await waitFor(() => expect(i18n.language).toBe('en-US'));
    expect(screen.getByRole('button', { name: 'Documentation Center' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change Theme' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Language' })).toBe(language);
    await waitFor(() =>
      expect(
        preferences.get(`${WORKSPACE_PREFERENCES_NAMESPACE}:${WORKSPACE_WORKBENCH_KEY}`),
      ).toEqual(expect.objectContaining({ locale: 'en-US' })),
    );

    view.rerender(
      <AppShell {...props} activeTabId="test:ide">
        <div />
      </AppShell>,
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Maximize Center Area' })).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Project Documents' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Language' })).toBe(language);
    fireEvent.click(language);
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '简体中文' }));
    await waitFor(() => expect(i18n.language).toBe('zh-CN'));
    view.rerender(
      <AppShell {...props} activeTabId="test:admin">
        <div />
      </AppShell>,
    );
    expect(screen.getByRole('button', { name: '语言' })).toBe(language);
    expect(tabs[1]).toMatchObject({ fileName: '我的编辑页', isDirty: true });

    fireEvent.click(language);
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    await waitFor(() =>
      expect(
        preferences.get(`${WORKSPACE_PREFERENCES_NAMESPACE}:${WORKSPACE_WORKBENCH_KEY}`),
      ).toEqual(expect.objectContaining({ locale: 'en-US' })),
    );
    view.unmount();
    await act(async () => changeLanguage('zh-CN'));
    render(
      <AppShell {...props} activeTabId="test:admin">
        <div />
      </AppShell>,
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Language' })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Language' }));
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
  });
});

it('retains a new admin language choice when the current workspace preference read finishes late', async () => {
  await changeLanguage('zh-CN');
  let resolvePreferences!: (value: { locale: string }) => void;
  const pendingPreferences = new Promise<{ locale: string }>((resolve) => {
    resolvePreferences = resolve;
  });
  const adapter: WorkspacePersistenceAdapter = {
    getJSON: vi
      .fn()
      .mockImplementation((_workspaceId, namespace) =>
        namespace === WORKSPACE_PREFERENCES_NAMESPACE
          ? pendingPreferences
          : Promise.resolve(undefined),
      ),
    setJSON: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  };
  const businessRequest = vi.fn(async () => undefined);
  const dispose = vi.fn();
  const activate = vi.fn(() => {
    void businessRequest();
    return dispose;
  });
  const plugins = [
    defineEditorPlugin({
      id: 'test.pending-admin-locale',
      name: 'Locale hydration fixture',
      activate,
      contributes: {
        workbenchViews: [
          {
            id: 'test.pending-admin',
            modeId: 'admin',
            label: 'Admin fixture',
            render: () => <div>Admin fixture</div>,
          },
        ],
      },
    }),
  ];
  render(
    <AppShell
      workspaceId="pending-admin-locale"
      persistenceAdapter={adapter}
      plugins={plugins}
      tabs={[
        {
          kind: 'workbench',
          fileId: 'pending-admin',
          viewId: 'test.pending-admin',
          fileName: '用户管理页',
          isDirty: true,
        },
      ]}
      activeTabId="pending-admin"
      onOpenDocuments={vi.fn()}
    >
      <div />
    </AppShell>,
  );
  await waitFor(() =>
    expect(adapter.getJSON).toHaveBeenCalledWith(
      'pending-admin-locale',
      WORKSPACE_PREFERENCES_NAMESPACE,
      WORKSPACE_WORKBENCH_KEY,
    ),
  );
  expect(adapter.setJSON).not.toHaveBeenCalled();
  expect(activate).toHaveBeenCalledTimes(1);
  const requestCount = businessRequest.mock.calls.length;
  const readCount = vi.mocked(adapter.getJSON).mock.calls.length;
  const language = screen.getByRole('button', { name: '语言' });
  fireEvent.click(language);
  fireEvent.click(screen.getByRole('button', { name: 'English' }));
  await waitFor(() => expect(i18n.language).toBe('en-US'));
  expect(screen.getByRole('button', { name: 'Language' })).toBe(language);
  await act(async () => {
    resolvePreferences({ locale: 'zh-CN' });
    await pendingPreferences;
  });
  await waitFor(() =>
    expect(adapter.setJSON).toHaveBeenCalledWith(
      'pending-admin-locale',
      WORKSPACE_PREFERENCES_NAMESPACE,
      WORKSPACE_WORKBENCH_KEY,
      expect.objectContaining({ locale: 'en-US' }),
    ),
  );
  expect(i18n.language).toBe('en-US');
  expect(screen.getByRole('button', { name: 'Documentation Center' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Language' })).toBe(language);
  expect(businessRequest).toHaveBeenCalledTimes(requestCount);
  expect(adapter.getJSON).toHaveBeenCalledTimes(readCount);
  expect(activate).toHaveBeenCalledTimes(1);
  expect(dispose).not.toHaveBeenCalled();
  expect(screen.getByText('用户管理页')).toBeInTheDocument();
});
