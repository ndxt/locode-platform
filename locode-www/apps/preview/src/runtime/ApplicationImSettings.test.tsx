import '@testing-library/jest-dom/vitest';
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('IM settings form', () => {
  it('hides placement while disabled but retains it through save and readback', async () => {
    let detail = {
      applicationId: 'im-placement-form',
      appName: 'IM 设置回归',
      topUnit: 'tenant',
      appSetUp: { pageCode: 'home', im: { enabled: true, placement: 'header', futureOption: 2 } },
      gitConfig: { futureScriptOption: 'keep' },
    };
    const execute = vi.fn(async (command: string, payload?: Record<string, unknown>) => {
      if (command === 'locode.admin.application.detail') return detail;
      if (command === 'locode.admin.application.set') {
        detail = { ...detail, ...payload } as typeof detail;
        return {};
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
    fireEvent.click(enabled);
    await waitFor(() =>
      expect(
        screen
          .getByRole('combobox', { name: '即时通讯入口位置', hidden: true })
          .closest('.ant-form-item'),
      ).toHaveClass('ant-form-item-hidden'),
    );
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        'locode.admin.application.set',
        expect.objectContaining({
          appSetUp: expect.objectContaining({
            pageCode: 'home',
            im: { enabled: false, placement: 'header', futureOption: 2 },
          }),
          gitConfig: expect.objectContaining({ futureScriptOption: 'keep' }),
        }),
      ),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /保\s*存/ })).toBeEnabled());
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
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() =>
      expect(detail.appSetUp.im).toEqual({
        enabled: true,
        placement: 'left-bottom',
        futureOption: 2,
      }),
    );
  });
});
