import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { changeLanguage } from '@shenbi/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from 'antd';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { GitSettingsSection } from '../../../../packages/editor-plugins/app-settings/src/GitSettingsSection';
import { APP_SETTINGS_GIT_COMMAND_IDS } from '../../../../packages/editor-plugins/app-settings/src/settings-workbench-commands';
import { VersionWorkbenchView } from '../../../../packages/editor-plugins/app-settings/src/VersionWorkbenchView';
import { PROJECT_VERSION_COMMANDS } from '../../../../packages/editor-plugins/app-settings/src/version-commands';

const CONFIGURATION = {
  configVersion: 2,
  authType: 'TOKEN',
  configRevision: '9007199254740993',
  enabled: false,
  hasCredential: true,

  repositoryUrl: 'https://git.example/group/repo.git',
  authorName: 'Locode',
  authorEmail: 'locode@localhost',
};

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

function createHost() {
  let configuration = { ...CONFIGURATION };
  const execute = vi.fn(
    async (command: string, payload?: Record<string, unknown>): Promise<unknown> => {
      if (command === APP_SETTINGS_GIT_COMMAND_IDS.readConfig) {
        return { ...configuration, token: 'server-secret-must-not-render' };
      }
      if (command === APP_SETTINGS_GIT_COMMAND_IDS.saveConfig && payload) {
        const {
          token: _token,
          applicationId: _applicationId,
          credentialAction,
          expectedConfigRevision,
          ...fields
        } = payload;
        void _token;
        void _applicationId;
        expect(expectedConfigRevision).toBe(configuration.configRevision);
        configuration = {
          ...configuration,
          ...fields,
          hasCredential:
            credentialAction === 'REPLACE' ||
            (credentialAction === 'KEEP' && configuration.hasCredential),
          configRevision: String(BigInt(configuration.configRevision) + 1n),
        };
        return { ...configuration };
      }
      if (command === APP_SETTINGS_GIT_COMMAND_IDS.testConnection) {
        return {
          configRevision: configuration.configRevision,
          repositoryUrl: configuration.repositoryUrl,
          readStatus: 'VERIFIED',
          writeStatus: 'NOT_VERIFIED',
          branchCount: 0,
          developmentBranchExists: false,
          releaseBranchExists: false,
          emptyRepository: true,
          diagnosticCode: 'git.readable',
          diagnosticMessage: '读取成功',
        };
      }
      throw new Error('Unexpected command');
    },
  );
  const context = { commands: { execute } } as unknown as PluginContext;
  return { context, execute };
}

async function mount(context: PluginContext, applicationId = 'app-a') {
  const view = render(
    <App>
      <GitSettingsSection
        key={applicationId}
        applicationId={applicationId}
        pluginContext={context}
      />
    </App>,
  );
  await screen.findByDisplayValue(CONFIGURATION.repositoryUrl);
  await waitFor(() => expect(screen.getByRole('button', { name: '保存 Git 配置' })).toBeEnabled());
  return view;
}

async function chooseCredential(label: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Git 凭据操作' }));
  fireEvent.click(await screen.findByText(label));
}

describe('application Git settings', () => {
  it('updates retained save and release tabs only when the remote setting is saved, even with a stale status request', async () => {
    const { execute } = createHost();
    let resolveStatus!: (value: { enabled: boolean }) => void;
    const pendingStatus = new Promise((resolve) => {
      resolveStatus = resolve;
    });
    const context = {
      backend: { applicationId: 'app-a' },
      commands: {
        execute: (id: string, payload?: Record<string, unknown>) => {
          if (id === PROJECT_VERSION_COMMANDS.status) return pendingStatus;
          if (id === PROJECT_VERSION_COMMANDS.pending) return null;
          if (id === PROJECT_VERSION_COMMANDS.history || id === PROJECT_VERSION_COMMANDS.releases)
            return [];
          return execute(id, payload);
        },
      },
    } as unknown as PluginContext;
    render(
      <App>
        <GitSettingsSection applicationId="app-a" pluginContext={context} />
        <VersionWorkbenchView section="git" pluginContext={context} />
        <VersionWorkbenchView section="releases" pluginContext={context} />
      </App>,
    );
    const remote = await screen.findByRole('switch', { name: 'Git 远程仓库' });
    await waitFor(() => expect(remote).toBeEnabled());
    const sync = screen.getAllByRole('button', { name: '手动同步' });
    expect(sync).toHaveLength(2);
    fireEvent.click(remote);
    sync.forEach((button) => expect(button).toBeDisabled());
    const save = screen.getByRole('button', { name: '保存 Git 配置' });
    fireEvent.click(save);
    await waitFor(() => expect(screen.getAllByText('已启用远端同步')).toHaveLength(2));
    await act(async () => resolveStatus({ enabled: false }));
    await waitFor(() => sync.forEach((button) => expect(button).toBeEnabled()));
    await waitFor(() => expect(remote).toBeEnabled());
    fireEvent.click(remote);
    sync.forEach((button) => expect(button).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => sync.forEach((button) => expect(button).toBeDisabled()));
  });

  it('keeps unsaved configuration and Token input when labels switch languages', async () => {
    await changeLanguage('zh-CN');
    const { context, execute } = createHost();
    await mount(context);
    await chooseCredential('设置/替换 Token');
    const token = screen.getByLabelText('Git 新 Token');
    const author = screen.getByRole('textbox', { name: 'Git 提交者' });
    fireEvent.change(token, { target: { value: 'unsubmitted-token' } });
    fireEvent.change(author, { target: { value: '我的提交作者' } });
    const readCount = execute.mock.calls.filter(
      ([command]) => command === APP_SETTINGS_GIT_COMMAND_IDS.readConfig,
    ).length;

    await act(async () => changeLanguage('en-US'));

    expect(screen.getByLabelText('New Git Token')).toBe(token);
    expect(token).toHaveValue('unsubmitted-token');
    expect(screen.getByRole('textbox', { name: 'Git commit author' })).toBe(author);
    expect(author).toHaveValue('我的提交作者');
    expect(screen.getByText('Unsaved changes. Save Git configuration first.')).toBeVisible();
    expect(
      execute.mock.calls.filter(([command]) => command === APP_SETTINGS_GIT_COMMAND_IDS.readConfig),
    ).toHaveLength(readCount);
    expect(
      execute.mock.calls.some(([command]) => command === APP_SETTINGS_GIT_COMMAND_IDS.saveConfig),
    ).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Save Git configuration' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        APP_SETTINGS_GIT_COMMAND_IDS.saveConfig,
        expect.objectContaining({
          authorName: '我的提交作者',
          token: 'unsubmitted-token',
          credentialAction: 'REPLACE',
          expectedConfigRevision: CONFIGURATION.configRevision,
        }),
      ),
    );
  });

  it('updates diagnostic chrome while preserving the backend diagnostic message', async () => {
    const { context } = createHost();
    await mount(context);
    fireEvent.click(screen.getByRole('button', { name: '检测 Git 连接' }));
    await screen.findByText('仓库可读取');
    await act(async () => changeLanguage('en-US'));
    expect(screen.getByText('Repository readable')).toBeVisible();
    expect(screen.getByText('读取成功')).toBeVisible();
    expect(
      screen.getByText(
        'Write permission is unverified; it will be checked on the first controlled save.',
      ),
    ).toBeVisible();
  });

  it('shows a normal failed-read diagnostic without claiming write access', async () => {
    const { context, execute } = createHost();
    execute.mockImplementation(async (command) => {
      if (command === APP_SETTINGS_GIT_COMMAND_IDS.readConfig) return CONFIGURATION;
      return {
        configRevision: CONFIGURATION.configRevision,
        repositoryUrl: CONFIGURATION.repositoryUrl,
        readStatus: 'FAILED',
        writeStatus: 'NOT_VERIFIED',
        branchCount: 0,
        developmentBranchExists: false,
        releaseBranchExists: false,
        emptyRepository: false,
        diagnosticCode: 'git.read_failed',
        diagnosticMessage: '请检查仓库地址和凭据权限',
      };
    });
    await mount(context);
    fireEvent.click(screen.getByRole('button', { name: '检测 Git 连接' }));
    expect(await screen.findByText('仓库读取失败')).toBeVisible();
    expect(screen.getByText('请检查仓库地址和凭据权限')).toBeVisible();
    expect(screen.getByText('写权限未验证；首次受控保存时确认。')).toBeVisible();
  });

  it('reads only public configuration and distinguishes read verification from unverified writes', async () => {
    const { context, execute } = createHost();
    await mount(context);
    expect(screen.queryByRole('textbox', { name: 'Git 开发分支' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Git 发布分支' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Git Tag 前缀' })).not.toBeInTheDocument();
    expect(screen.getByText(/development.*release.*V/)).toBeVisible();
    expect(screen.queryByText(/项目标识/)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('server-secret-must-not-render')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Git 新 Token')).toHaveValue('');
    expect(screen.getByText('Token 已配置')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '检测 Git 连接' }));
    expect(await screen.findByText('仓库可读取')).toBeVisible();
    expect(screen.getByText('写权限未验证；首次受控保存时确认。')).toBeVisible();
    expect(execute).toHaveBeenCalledWith(APP_SETTINGS_GIT_COMMAND_IDS.testConnection, {
      applicationId: 'app-a',
    });
  });

  it('saves public fields with KEEP and the original revision, then reads the new configuration', async () => {
    const { context, execute } = createHost();
    await mount(context);
    fireEvent.change(screen.getByRole('textbox', { name: 'Git 提交者' }), {
      target: { value: 'New author' },
    });
    expect(screen.getByRole('button', { name: '检测 Git 连接' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '保存 Git 配置' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        APP_SETTINGS_GIT_COMMAND_IDS.saveConfig,
        expect.objectContaining({
          applicationId: 'app-a',
          expectedConfigRevision: CONFIGURATION.configRevision,
          authorName: 'New author',
          credentialAction: 'KEEP',
        }),
      ),
    );
    const payload = execute.mock.calls.find(
      ([command]) => command === APP_SETTINGS_GIT_COMMAND_IDS.saveConfig,
    )?.[1];
    expect(payload).not.toHaveProperty('token');
    expect(payload).not.toHaveProperty('gitConfig');
    expect(payload).not.toHaveProperty('appSetUp');
    expect(payload).not.toHaveProperty('projectIdentity');
    for (const field of ['developmentBranch', 'releaseBranch', 'tagPrefix'])
      expect(payload).not.toHaveProperty(field);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '检测 Git 连接' })).toBeEnabled(),
    );
    expect(
      execute.mock.calls.filter(([command]) => command === APP_SETTINGS_GIT_COMMAND_IDS.readConfig),
    ).toHaveLength(2);
  });

  it('replaces and explicitly clears a Token without retaining it after save', async () => {
    const { context, execute } = createHost();
    await mount(context);
    await chooseCredential('设置/替换 Token');
    fireEvent.change(screen.getByLabelText('Git 新 Token'), {
      target: { value: 'fake-new-token' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存 Git 配置' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        APP_SETTINGS_GIT_COMMAND_IDS.saveConfig,
        expect.objectContaining({ credentialAction: 'REPLACE', token: 'fake-new-token' }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '保存 Git 配置' })).toBeEnabled(),
    );
    expect(screen.getByLabelText('Git 新 Token')).toHaveValue('');
    await chooseCredential('删除 Token');
    fireEvent.click(screen.getByRole('button', { name: '保存 Git 配置' }));
    await waitFor(() => expect(screen.getByText('Token 未配置')).toBeVisible());
    const writes = execute.mock.calls.filter(
      ([command]) => command === APP_SETTINGS_GIT_COMMAND_IDS.saveConfig,
    );
    expect(writes[1]?.[1]).toEqual(
      expect.objectContaining({
        expectedConfigRevision: '9007199254740994',
        credentialAction: 'CLEAR',
        enabled: false,
      }),
    );
    expect(writes[1]?.[1]).not.toHaveProperty('token');
  });

  it.each(['git@git.example:group/repo.git', 'https://user:password@git.example/repo.git'])(
    'rejects unsupported or credential-bearing repository address %s',
    async (repositoryUrl) => {
      const { context, execute } = createHost();
      await mount(context);
      fireEvent.change(screen.getByRole('textbox', { name: 'Git 仓库地址' }), {
        target: { value: repositoryUrl },
      });
      fireEvent.click(screen.getByRole('button', { name: '保存 Git 配置' }));
      await screen.findByText('请输入 HTTP/HTTPS clone URL，不包含凭据、查询参数或片段');
      expect(
        execute.mock.calls.some(([command]) => command === APP_SETTINGS_GIT_COMMAND_IDS.saveConfig),
      ).toBe(false);
    },
  );

  it('keeps a rejected configuration revision and clears the submitted secret without retrying', async () => {
    const { context, execute } = createHost();
    execute.mockImplementation(async (command) => {
      if (command === APP_SETTINGS_GIT_COMMAND_IDS.readConfig) return CONFIGURATION;
      throw new Error('配置已变化，请重新读取');
    });
    await mount(context);
    await chooseCredential('设置/替换 Token');
    fireEvent.change(screen.getByLabelText('Git 新 Token'), {
      target: { value: 'fake-rejected-token' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存 Git 配置' }));
    await screen.findByText('配置已变化，请重新读取');
    expect(screen.getByLabelText('Git 新 Token')).toHaveValue('');
    expect(
      execute.mock.calls.filter(([command]) => command === APP_SETTINGS_GIT_COMMAND_IDS.saveConfig),
    ).toHaveLength(1);
    expect(
      execute.mock.calls.filter(([command]) => command === APP_SETTINGS_GIT_COMMAND_IDS.readConfig),
    ).toHaveLength(1);
  });

  it('clears an unsaved secret when the project changes', async () => {
    const { context } = createHost();
    const view = await mount(context);
    await chooseCredential('设置/替换 Token');
    fireEvent.change(screen.getByLabelText('Git 新 Token'), {
      target: { value: 'fake-unsaved-token' },
    });
    view.rerender(
      <App>
        <GitSettingsSection key="app-b" applicationId="app-b" pluginContext={context} />
      </App>,
    );
    await screen.findByDisplayValue(CONFIGURATION.repositoryUrl);
    expect(screen.getByLabelText('Git 新 Token')).toHaveValue('');
  });
});
