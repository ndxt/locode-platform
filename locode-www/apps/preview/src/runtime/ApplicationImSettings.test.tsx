import '@testing-library/jest-dom/vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { changeLanguage } from '@shenbi/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from 'antd';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { SettingsWorkbenchView } from '../../../../packages/editor-plugins/app-settings/src/SettingsWorkbenchView';

vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@shenbi/monaco-tools', () => ({
  MonacoDialog: ({
    title,
    value,
    disabled,
    onConfirm,
  }: {
    title: string;
    value: string;
    disabled: boolean;
    onConfirm: (value: string) => void;
  }) => (
    <input
      aria-label={title}
      value={value}
      disabled={disabled}
      onChange={(event) => onConfirm(event.target.value)}
    />
  ),
}));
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
  it('saves each section independently, preserves other drafts and advances the server revision', async () => {
    let detail = {
      applicationId: 'section-save-isolation',
      appName: '服务器名称',
      applicationDesc: '服务器描述',
      logoFileId: 'server-logo',
      topUnit: 'tenant',
      generation: '7',
      projectRevision: '10',
      appSetUp: {
        i18n: 'zh_CN',
        useCss: false,
        cssCode: 'server-css',
        unknownOption: 'keep',
        im: { enabled: false, placement: 'header', unknownOption: 2 },
      },
    };
    let resolveSave: (() => void) | undefined;
    const execute = vi.fn(async (command: string, payload?: Record<string, unknown>) => {
      if (command === 'locode.admin.application.detail') return detail;
      if (command === 'locode.admin.application.uploadLogo')
        return { fileId: 'uploaded-logo', previewUrl: '/uploaded-logo.png' };
      if (command === 'locode.admin.application.set') {
        if (!resolveSave)
          await new Promise<void>((resolve) => {
            resolveSave = resolve;
          });
        detail = {
          ...detail,
          ...payload,
          projectRevision: String(BigInt(detail.projectRevision) + 1n),
          appSetUp: { ...detail.appSetUp, ...(payload?.appSetUp as Record<string, unknown>) },
        } as typeof detail;
        return {};
      }
      return [];
    });
    const { container } = render(
      <App>
        <SettingsWorkbenchView
          pluginContext={
            {
              backend: { applicationId: detail.applicationId, topUnit: 'tenant' },
              commands: { execute },
            } as unknown as PluginContext
          }
        />
      </App>,
    );
    const name = await screen.findByDisplayValue('服务器名称');
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['logo'], 'logo.png', { type: 'image/png' })] },
    });
    await waitFor(() =>
      expect(screen.getByRole('img', { name: '应用 Logo' })).toHaveAttribute(
        'src',
        '/uploaded-logo.png',
      ),
    );
    fireEvent.change(name, { target: { value: '' } });
    const scripts = screen.getByRole('region', { name: '扩展脚本' });
    fireEvent.click(within(scripts).getAllByRole('switch')[0]!);
    fireEvent.change(screen.getByRole('textbox', { name: '编辑样式脚本' }), {
      target: { value: 'unsaved-css' },
    });
    fireEvent.click(screen.getByRole('switch', { name: '启用即时通讯' }));
    fireEvent.click(screen.getByRole('button', { name: '保存访问与运行' }));
    await waitFor(() => expect(resolveSave).toBeDefined());
    expect(screen.getByRole('button', { name: '保存基本信息' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '保存扩展脚本' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '保存扩展脚本' }));
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.admin.application.set'),
    ).toHaveLength(1);
    await act(async () => resolveSave!());
    await waitFor(() => expect(screen.getByRole('button', { name: '保存扩展脚本' })).toBeEnabled());
    expect(name).toHaveValue('');
    expect(screen.getByRole('textbox', { name: '编辑样式脚本' })).toHaveValue('unsaved-css');
    expect(within(scripts).getAllByRole('switch')[0]).toBeChecked();
    const runtimePayload = execute.mock.calls.find(
      ([command]) => command === 'locode.admin.application.set',
    )![1]!;
    expect(runtimePayload).not.toHaveProperty('appName');
    expect(runtimePayload).not.toHaveProperty('logoFileId');
    expect(runtimePayload.appSetUp).not.toHaveProperty('i18n');
    expect(runtimePayload.appSetUp).not.toHaveProperty('cssCode');
    expect(runtimePayload.appSetUp).toMatchObject({
      im: { enabled: true, placement: 'header', unknownOption: 2 },
    });
    expect(screen.getByRole('img', { name: '应用 Logo' })).toHaveAttribute(
      'src',
      '/uploaded-logo.png',
    );
    fireEvent.change(name, { target: { value: '尚未保存的名称' } });
    fireEvent.click(screen.getByRole('button', { name: '保存扩展脚本' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        'locode.admin.application.set',
        expect.objectContaining({
          generation: '7',
          projectRevision: '11',
          appSetUp: {
            useCss: true,
            cssCode: 'unsaved-css',
            useJs: false,
            jsCode: '',
            useRoute: false,
            routeCode: '',
          },
        }),
      ),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: '保存基本信息' })).toBeEnabled());
    expect(name).toHaveValue('尚未保存的名称');
    fireEvent.click(screen.getByRole('button', { name: '保存基本信息' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        'locode.admin.application.set',
        expect.objectContaining({
          generation: '7',
          projectRevision: '12',
          appName: '尚未保存的名称',
          logoFileId: 'uploaded-logo',
          appSetUp: { i18n: 'zh_CN' },
        }),
      ),
    );
    expect(detail.appSetUp.unknownOption).toBe('keep');
    expect(detail.appSetUp.im).toEqual({ enabled: true, placement: 'header', unknownOption: 2 });
    expect(
      container.querySelectorAll('[data-settings-section] .settings-section-actions'),
    ).toHaveLength(3);
    expect(screen.queryByRole('button', { name: '删除应用' })).not.toBeInTheDocument();
  }, 15_000);

  it.each([
    ['missing', undefined],
    ['null', null],
    ['empty', ''],
  ])(
    'shows defaults for %s page references without automatically writing settings',
    async (name, value) => {
      const detail = {
        applicationId: `unconfigured-pages-${name}`,
        appName: `未配置页面-${name}`,
        topUnit: 'tenant',
        generation: '7',
        projectRevision: '3',
        appSetUp: value === undefined ? {} : { loginPage: value, frameworkPage: value },
      };
      const execute = vi.fn(async (command: string) => {
        if (command === 'locode.admin.application.detail') return detail;
        return [];
      });
      render(
        <App>
          <SettingsWorkbenchView
            pluginContext={
              {
                backend: { applicationId: detail.applicationId, topUnit: 'tenant' },
                commands: { execute },
              } as unknown as PluginContext
            }
          />
        </App>,
      );
      await screen.findByDisplayValue(detail.appName);
      expect(screen.getByText('默认登录页')).toBeVisible();
      expect(screen.getByText('默认框架页')).toBeVisible();
      expect(
        execute.mock.calls.some(([command]) => command === 'locode.admin.application.set'),
      ).toBe(false);
    },
  );

  it('groups runtime pages by source, saves real resource references and orders the seven fields', async () => {
    let detail = {
      applicationId: 'runtime-pages-form',
      appName: '运行页面设置',
      topUnit: 'tenant',
      generation: '7',
      projectRevision: '9',
      appSetUp: {
        loginPage: { source: 'builtin', id: 'login-default' },
        frameworkPage: { source: 'builtin', id: 'framework-default' },
        pageCode: '',
        powerLimit: true,
        heartbeat: true,
        futureOption: 'preserve',
      },
    };
    const pages = [
      {
        id: 'editor-login',
        remoteId: 'real-login',
        label: '企业登录',
        filePath: '/认证/企业登录.page.json',
      },
      {
        id: 'editor-framework',
        remoteId: 'real-framework',
        label: '门户框架',
        filePath: '/门户/框架.page.json',
      },
      {
        id: 'editor-entry',
        remoteId: 'real-entry',
        label: '业务工作台',
        filePath: '/业务/工作台.page.json',
      },
      { id: 'unsynced-page', label: '未同步页面', filePath: '/未同步.page.json' },
    ];
    const queryFileOptions = vi.fn((type: string) =>
      type === 'page'
        ? pages
        : type === 'mobile'
          ? [
              {
                id: 'editor-mobile',
                remoteId: 'real-mobile-entry',
                label: '移动工作台',
                filePath: '/移动/工作台.mobile.json',
              },
            ]
          : [],
    );
    const execute = vi.fn(async (command: string, payload?: Record<string, unknown>) => {
      if (command === 'locode.admin.application.detail') return detail;
      if (command === 'locode.admin.application.set') {
        detail = {
          ...detail,
          ...payload,
          appSetUp: { ...detail.appSetUp, ...(payload?.appSetUp as Record<string, unknown>) },
        } as typeof detail;
        return {};
      }
      if (command === 'locode.admin.application.git.readConfig')
        return {
          configVersion: 2,
          authType: 'TOKEN',
          configRevision: '0',
          hasCredential: false,
          enabled: false,
          projectIdentity: detail.applicationId,
          repositoryUrl: '',
          developmentBranch: 'development',
          releaseBranch: 'release',
          tagPrefix: 'v',
          authorName: 'Locode',
          authorEmail: 'locode@localhost',
        };
      return [];
    });
    const { container } = render(
      <App>
        <SettingsWorkbenchView
          pluginContext={
            {
              backend: { applicationId: detail.applicationId, topUnit: 'tenant' },
              commands: { execute },
              filesystem: { queryFileOptions },
            } as unknown as PluginContext
          }
        />
      </App>,
    );
    await screen.findByDisplayValue('运行页面设置');
    const section = screen.getByText('访问与运行').closest('section')!;
    expect(
      Array.from(section.querySelectorAll('.ant-form-item-label label')).map(
        (label) => label.textContent,
      ),
    ).toEqual([
      '登录页',
      '首页面',
      '默认业务入口页',
      '限制登录权限',
      '禁用心跳',
      '启用即时通讯',
      '入口位置',
      '日志级别',
    ]);
    expect(screen.queryByText('无需登录')).not.toBeInTheDocument();
    const login = within(section).getByRole('combobox', { name: '登录页' });
    fireEvent.mouseDown(login);
    await waitFor(() => expect(screen.getByText('框架内置')).toBeVisible());
    expect(screen.getByText('平台页面')).toBeVisible();
    expect(screen.queryByText('未同步页面 (/未同步.page.json)')).not.toBeInTheDocument();
    expect(screen.queryByText('移动工作台 (/移动/工作台.mobile.json)')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByText('企业登录 (/认证/企业登录.page.json)'));
    fireEvent.mouseDown(within(section).getByRole('combobox', { name: '首页面' }));
    const frameworkChoices = await screen.findAllByText('门户框架 (/门户/框架.page.json)');
    fireEvent.click(frameworkChoices[frameworkChoices.length - 1]!);
    fireEvent.mouseDown(within(section).getByRole('combobox', { name: '默认业务入口页' }));
    const entryChoices = await screen.findAllByText('移动工作台 (/移动/工作台.mobile.json)');
    fireEvent.click(entryChoices[entryChoices.length - 1]!);
    fireEvent.click(screen.getByRole('button', { name: '保存访问与运行' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        'locode.admin.application.set',
        expect.objectContaining({
          generation: '7',
          projectRevision: '9',
          appSetUp: expect.objectContaining({
            loginPage: { source: 'platform', id: 'real-login' },
            frameworkPage: { source: 'platform', id: 'real-framework' },
            pageCode: 'real-mobile-entry',
            powerLimit: true,
            heartbeat: true,
          }),
        }),
      ),
    );
    expect(queryFileOptions).toHaveBeenCalledWith('react-page');
    expect(detail.appSetUp.futureOption).toBe('preserve');
    expect(container.querySelector('form form')).toBeNull();
  }, 15_000);

  it('preserves invalid page bindings for correction and rejects saving until a valid choice is made', async () => {
    const detail = {
      applicationId: 'invalid-runtime-binding',
      appName: '失效框架绑定',
      topUnit: 'tenant',
      generation: '7',
      projectRevision: '3',
      appSetUp: {
        loginPage: { source: 'builtin', id: 'login-default' },
        frameworkPage: { source: 'platform', id: 'deleted-framework' },
      },
    };
    const execute = vi.fn(async (command: string) => {
      if (command === 'locode.admin.application.detail') return detail;
      return [];
    });
    render(
      <App>
        <SettingsWorkbenchView
          pluginContext={
            {
              backend: { applicationId: detail.applicationId, topUnit: 'tenant' },
              commands: { execute },
            } as unknown as PluginContext
          }
        />
      </App>,
    );
    await screen.findByDisplayValue('失效框架绑定');
    expect(await screen.findByText('deleted-framework（绑定无效，请重新选择）')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '保存访问与运行' }));
    await screen.findByText('首页面绑定无效，请重新选择已同步的页面。');
    expect(execute.mock.calls.some(([command]) => command === 'locode.admin.application.set')).toBe(
      false,
    );
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '首页面' }));
    fireEvent.click(await screen.findByText('默认框架页'));
    fireEvent.click(screen.getByRole('button', { name: '保存访问与运行' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        'locode.admin.application.set',
        expect.objectContaining({
          appSetUp: expect.objectContaining({
            frameworkPage: { source: 'builtin', id: 'framework-default' },
          }),
        }),
      ),
    );
  });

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
    await waitFor(() => expect(screen.getByRole('button', { name: '保存基本信息' })).toBeEnabled());
    expect(screen.queryByDisplayValue('旧项目 A')).not.toBeInTheDocument();
    expect(view.container.querySelector('form form')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '保存基本信息' }));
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
        logLevel: '0',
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
          appSetUp: { ...detail.appSetUp, ...(payload?.appSetUp as Record<string, unknown>) },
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
      filesystem: {
        queryFileOptions: () => [
          { id: 'home-editor-id', remoteId: 'home', label: '首页', filePath: '/首页.page.json' },
        ],
      },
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
    const logLevel = screen.getByRole('combobox', { name: '日志级别' }).closest('.ant-select')!;
    expect(within(logLevel as HTMLElement).getByText('默认')).toBeVisible();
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
    expect(within(logLevel as HTMLElement).getByText('Default')).toBeVisible();
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.admin.application.detail'),
    ).toHaveLength(readsBeforeLocale);
    expect(execute.mock.calls.some(([command]) => command === 'locode.admin.application.set')).toBe(
      false,
    );
    await act(async () => changeLanguage('zh-CN'));
    expect(within(logLevel as HTMLElement).getByText('默认')).toBeVisible();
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
    fireEvent.click(screen.getByRole('button', { name: '保存访问与运行' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        'locode.admin.application.set',
        expect.objectContaining({
          appSetUp: expect.objectContaining({
            pageCode: 'home',
            logLevel: '0',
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
    expect(detail.appSetUp.futureScriptOption).toBe('keep');
    expect(detail.appSetUp.cssCode).toBe('runtime-css');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '保存访问与运行' })).toBeEnabled(),
    );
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
    fireEvent.click(screen.getByRole('button', { name: '保存访问与运行' }));
    await waitFor(() =>
      expect(detail.appSetUp.im).toEqual({
        enabled: true,
        placement: 'left-bottom',
        futureOption: 2,
      }),
    );
  }, 15_000);
});
