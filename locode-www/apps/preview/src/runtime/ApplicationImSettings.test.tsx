import '@testing-library/jest-dom/vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { changeLanguage } from '@shenbi/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from 'antd';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { SettingsWorkbenchView } from '../../../../packages/editor-plugins/app-settings/src/SettingsWorkbenchView';

vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@shenbi/monaco-tools', () => ({ MonacoDialog: () => null }));
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const originalStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => originalStyle(element));
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    })),
  );
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await changeLanguage('zh-CN');
});

describe('IM settings form', () => {
  it('ignores a late response from the previous project and saves the active project revision', async () => {
    let resolvePrevious!: (value: unknown) => void;
    const previousDetail = new Promise<unknown>((resolve) => {
      resolvePrevious = resolve;
    });
    const nextDetail = {
      applicationId: 'settings-switch-b',
      appName: '当前项目 B',
      topUnit: 'tenant',
      generation: '7',
      projectRevision: '9007199254740993',
      appSetUp: { im: { enabled: false } },
    };
    const execute = vi.fn(async (command: string, payload?: Record<string, unknown>) => {
      if (command === 'locode.admin.application.detail') {
        return payload?.applicationId === 'settings-switch-a' ? previousDetail : nextDetail;
      }
      if (command === 'locode.admin.application.git.readConfig') {
        return {
          configVersion: 2,
          authType: 'TOKEN',
          configRevision: '0',
          hasCredential: false,
          enabled: false,
          projectIdentity: payload?.applicationId,
          repositoryUrl: '',
          developmentBranch: 'development',
          releaseBranch: 'release',
          tagPrefix: 'v',
          authorName: 'Locode',
          authorEmail: 'locode@localhost',
        };
      }
      return [];
    });
    const context = (applicationId: string) =>
      ({
        backend: { applicationId, topUnit: 'tenant' },
        commands: { execute },
      }) as unknown as PluginContext;
    const view = render(
      <App>
        <SettingsWorkbenchView pluginContext={context('settings-switch-a')} />
      </App>,
    );
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.admin.application.detail', {
        applicationId: 'settings-switch-a',
      }),
    );
    view.rerender(
      <App>
        <SettingsWorkbenchView pluginContext={context('settings-switch-b')} />
      </App>,
    );
    await screen.findByDisplayValue('当前项目 B');
    resolvePrevious({
      applicationId: 'settings-switch-a',
      appName: '旧项目 A',
      generation: '7',
      projectRevision: '2',
    });
    await waitFor(() => expect(screen.getByRole('button', { name: '保存应用设置' })).toBeEnabled());
    expect(screen.queryByDisplayValue('旧项目 A')).not.toBeInTheDocument();
    expect(view.container.querySelector('form form')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '保存应用设置' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        'locode.admin.application.set',
        expect.objectContaining({
          applicationId: 'settings-switch-b',
          appName: '当前项目 B',
          generation: '7',
          projectRevision: '9007199254740993',
        }),
      ),
    );
  });

  it('hides placement while disabled but retains it through save and readback', async () => {
    let detail = {
      applicationId: 'im-placement-form',
      appName: 'IM 设置回归',
      topUnit: 'tenant',
      generation: '7',
      projectRevision: '5',
      appSetUp: {
        pageCode: 'home',
        futureScriptOption: 'keep',
        logLevel: '1',
        cssCode: 'runtime-css',
        im: { enabled: true, placement: 'header', futureOption: 2 },
      },
      gitConfig: { logLevel: '7', cssCode: 'wrong-source-css' },
    };
    const execute = vi.fn(async (command: string, payload?: Record<string, unknown>) => {
      if (command === 'locode.admin.application.detail') return detail;
      if (command === 'locode.admin.application.set') {
        detail = {
          ...detail,
          ...payload,
          generation: '7',
          projectRevision: String(BigInt(detail.projectRevision) + 1n),
        } as typeof detail;
        return {};
      }
      if (command === 'locode.admin.application.git.readConfig') {
        return {
          configVersion: 2,
          authType: 'TOKEN',
          configRevision: '0',
          hasCredential: false,
          enabled: false,
          projectIdentity: 'im-project',
          repositoryUrl: '',
          developmentBranch: 'locode/im-project/development',
          releaseBranch: 'locode/im-project/release',
          tagPrefix: 'locode/im-project/v',
          authorName: 'Locode',
          authorEmail: 'locode@localhost',
        };
      }
      return [];
    });
    const context = {
      backend: { applicationId: detail.applicationId, topUnit: 'tenant' },
      commands: { execute },
    } as unknown as PluginContext;
    const view = render(
      <App>
        <SettingsWorkbenchView pluginContext={context} />
      </App>,
    );
    const enabled = await screen.findByRole('switch', { name: '启用即时通讯' });
    await waitFor(() => expect(enabled).toBeChecked());
    expect(screen.getByRole('combobox', { name: '即时通讯入口位置' })).toBeVisible();
    expect(screen.getByText('顶部栏')).toBeVisible();
    const applicationName = screen.getByDisplayValue('IM 设置回归');
    fireEvent.change(applicationName, { target: { value: '我的应用草稿' } });
    const readsBeforeLocale = execute.mock.calls.filter(
      ([command]) => command === 'locode.admin.application.detail',
    ).length;
    await act(async () => changeLanguage('en-US'));
    expect(screen.getByDisplayValue('我的应用草稿')).toBe(applicationName);
    expect(screen.getByRole('switch', { name: 'Enable instant messaging' })).toBe(enabled);
    expect(enabled).toBeChecked();
    expect(screen.getByText('Header')).toBeVisible();
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.admin.application.detail'),
    ).toHaveLength(readsBeforeLocale);
    expect(execute.mock.calls.some(([command]) => command === 'locode.admin.application.set')).toBe(
      false,
    );
    await act(async () => changeLanguage('zh-CN'));
    expect(applicationName).toHaveValue('我的应用草稿');
    fireEvent.change(applicationName, { target: { value: 'IM 设置回归' } });
    fireEvent.click(enabled);
    await waitFor(() =>
      expect(
        screen
          .getByRole('combobox', { name: '即时通讯入口位置', hidden: true })
          .closest('.ant-form-item'),
      ).toHaveClass('ant-form-item-hidden'),
    );
    fireEvent.click(screen.getByRole('button', { name: '保存应用设置' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        'locode.admin.application.set',
        expect.objectContaining({
          appSetUp: expect.objectContaining({
            pageCode: 'home',
            futureScriptOption: 'keep',
            logLevel: '1',
            cssCode: 'runtime-css',
            im: { enabled: false, placement: 'header', futureOption: 2 },
          }),
          generation: '7',
          projectRevision: '5',
        }),
      ),
    );
    expect(
      execute.mock.calls.find(([command]) => command === 'locode.admin.application.set')?.[1],
    ).not.toHaveProperty('gitConfig');
    await waitFor(() => expect(screen.getByRole('button', { name: '保存应用设置' })).toBeEnabled());
    view.unmount();
    render(
      <App>
        <SettingsWorkbenchView pluginContext={context} />
      </App>,
    );
    await screen.findByDisplayValue('IM 设置回归');
    await waitFor(() => expect(screen.getByRole('switch', { name: '启用即时通讯' })).toBeEnabled());
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: '启用即时通讯' })).not.toBeChecked(),
    );
    fireEvent.click(screen.getByRole('switch', { name: '启用即时通讯' }));
    await waitFor(() => expect(screen.getByText('顶部栏')).toBeVisible());
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '即时通讯入口位置' }));
    fireEvent.click(await screen.findByText('左下角'));
    fireEvent.click(screen.getByRole('button', { name: '保存应用设置' }));
    await waitFor(() =>
      expect(detail.appSetUp.im).toEqual({
        enabled: true,
        placement: 'left-bottom',
        futureOption: 2,
      }),
    );
  }, 15_000);
});
