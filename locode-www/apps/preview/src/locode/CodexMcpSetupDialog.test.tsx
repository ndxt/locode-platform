import { createElement, useState, type ComponentProps } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CodexMcpSetupDialog } from './CodexMcpSetupDialog';

const messageMock = vi.hoisted(() => ({
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}));
const confirmMock = vi.hoisted(() =>
  vi.fn((options: { onOk?: () => void | Promise<void> }) => options.onOk?.()),
);

vi.mock('antd', () => {
  const Button = (props: any) =>
    createElement(
      'button',
      {
        type: 'button',
        disabled: props.disabled,
        onClick: props.onClick,
      },
      props.children,
    );
  const Modal = (props: any) => {
    if (!props.open) {
      return null;
    }
    return createElement('div', { role: 'dialog' }, [
      createElement('h2', { key: 'title' }, props.title),
      createElement('div', { key: 'content' }, props.children),
      createElement('div', { key: 'footer' }, props.footer),
    ]);
  };
  Modal.confirm = confirmMock;
  const Alert = (props: any) =>
    createElement('div', { role: 'alert' }, props.message ?? props.title ?? '');
  const Tag = (props: any) => createElement('span', null, props.children);
  const Tabs = (props: any) => {
    const [activeKey, setActiveKey] = useState(
      props.activeKey ?? props.defaultActiveKey ?? props.items?.[0]?.key,
    );
    const currentKey = props.activeKey ?? activeKey;
    return createElement(
      'div',
      null,
      createElement(
        'div',
        { role: 'tablist' },
        props.items?.map((item: any) =>
          createElement(
            'button',
            {
              key: item.key,
              type: 'button',
              role: 'tab',
              'aria-selected': currentKey === item.key,
              onClick: () => {
                setActiveKey(item.key);
                props.onChange?.(item.key);
              },
            },
            item.label,
          ),
        ),
      ),
    );
  };

  return {
    Button,
    Modal,
    Alert,
    Tag,
    Tabs,
    App: {
      useApp: () => ({ message: messageMock }),
    },
  };
});

const createdToken = {
  tokenId: 'PAtTokenId123456789012',
  tokenName: 'Codex MCP',
  clientName: 'Codex',
  scopes: ['locode:mcp'],
  status: 'ACTIVE',
  createdAt: '2026-07-28T00:00:00Z',
  expiresAt: '2099-10-26T00:00:00Z',
  token: 'loc_pat_PAtTokenId123456789012.token-secret-123456789012345678901234',
};

function renderDialog(overrides: Partial<ComponentProps<typeof CodexMcpSetupDialog>> = {}) {
  return render(
    <CodexMcpSetupDialog
      open
      onClose={vi.fn()}
      baseUrl="http://localhost:5173"
      apiPrefix="/locode2/api"
      legacyAuthToken="browser-session-token"
      mcpStatusScope="scope-user-app"
      targetApplication={{
        applicationId: 'Ppyd01tq',
        applicationName: '企业信息化建设',
        topUnit: 'Trrpl7gb',
        tenantName: '济拓',
      }}
      onCreateMcpToken={vi.fn().mockResolvedValue(createdToken)}
      onListMcpTokens={vi.fn().mockResolvedValue([])}
      onRevokeMcpToken={vi.fn().mockResolvedValue(undefined)}
      {...overrides}
    />,
  );
}

async function createPat(): Promise<void> {
  await userEvent.click(await screen.findByRole('button', { name: '为 Codex 创建 90 天访问令牌' }));
  await screen.findByText(/令牌 Codex MCP 已创建/);
}

describe('CodexMcpSetupDialog', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it('creates a PAT and copies an Agent setup prompt while masking its preview', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderDialog();

    expect(screen.getByRole('dialog')).toHaveTextContent('Locode MCP 配置向导');
    expect(screen.getByRole('tab', { name: /Codex/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('bearer（PAT）')).toBeInTheDocument();
    expect(screen.getByLabelText('本次操作目标（应用及其绑定租户）')).toHaveTextContent(
      '租户：济拓（topUnit=Trrpl7gb）',
    );
    expect(screen.getByLabelText('本次操作目标（应用及其绑定租户）')).toHaveTextContent(
      '应用：企业信息化建设（applicationId=Ppyd01tq）',
    );
    expect(screen.getByText(/LOCODE_AUTH_TOKEN（用户级，不绑定租户或应用）/)).toBeInTheDocument();
    expect(
      screen.getByText(/LOCODE_MCP_STATUS_SCOPE（账号连接标识，不是租户）/),
    ).toBeInTheDocument();
    await createPat();
    await userEvent.type(
      screen.getByLabelText('LOCODE_MCP_LOCAL_ARTIFACT_ROOT'),
      String.raw`C:\work\locode-artifacts`,
    );

    const advanced = screen
      .getByText('高级手动配置与故障排查')
      .closest('details') as HTMLDetailsElement;
    expect(advanced.open).toBe(false);

    const preview = screen.getByLabelText('Codex 自动配置提示词') as HTMLTextAreaElement;
    expect(preview.value).toContain('loc_***1234');
    expect(preview.value).not.toContain(createdToken.token);
    expect(preview.value).toContain('@locode2/skills@1.2.0');
    expect(preview.value).toContain('@locode2/mcp@1.6.0');
    expect(preview.value).toContain(String.raw`C:\\work\\locode-artifacts`);
    expect(preview.value).toContain('"clientCliRequired": false');
    expect(preview.value).toContain('CLI 缺失只记录并启用配置文件回退');

    await userEvent.click(screen.getByText('高级手动配置与故障排查'));
    expect(advanced.open).toBe(true);
    expect(
      (
        screen.getByLabelText(
          '~/.codex/config.toml 片段（只复制配置，不安装 Skills）',
        ) as HTMLTextAreaElement
      ).value,
    ).toContain('LOCODE_AUTH_TOKEN = "loc_***1234"');

    await userEvent.click(screen.getByRole('button', { name: '复制给 Codex 自动配置' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copiedText = writeText.mock.calls[0]?.[0] as string;
    expect(copiedText).toContain(`"LOCODE_AUTH_TOKEN": "${createdToken.token}"`);
    expect(copiedText).toContain('"LOCODE_AUTH_MODE": "bearer"');
    expect(copiedText).toContain('"LOCODE_MCP_STATUS_SCOPE": "scope-user-app"');
    expect(copiedText).toContain('"schemaVersion": 5');
    expect(copiedText).toContain(String.raw`C:\\work\\locode-artifacts`);
    expect(copiedText).toContain('"mode": "inline-created-token"');
    expect(copiedText).toContain('"subject": "user"');
    expect(copiedText).toContain('"tenantBound": false');
    expect(copiedText).toContain('"applicationId": "Ppyd01tq"');
    expect(copiedText).toContain('"topUnit": "Trrpl7gb"');
    expect(copiedText).toContain('@locode2/mcp@1.6.0');
    expect(copiedText).not.toContain('LOCODE_APPLICATION_ID');
    expect(copiedText).not.toContain('locode-www');
    expect(messageMock.success).toHaveBeenCalledWith(
      expect.stringContaining('只粘贴到可信的 Codex 会话'),
    );
  });

  it('auto-selects the most recently used token and copies a secret-free reuse prompt', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const olderToken = {
      ...createdToken,
      tokenId: 'OlderTokenId12345678901',
      tokenName: '较早令牌',
      createdAt: '2026-07-01T00:00:00Z',
      lastUsedAt: '2026-08-01T00:00:00Z',
    };
    const recentToken = {
      ...createdToken,
      tokenId: 'RecentTokenId1234567890',
      tokenName: '最近使用令牌',
      createdAt: '2026-06-01T00:00:00Z',
      lastUsedAt: '2026-08-09T00:00:00Z',
    };
    renderDialog({ onListMcpTokens: vi.fn().mockResolvedValue([olderToken, recentToken]) });

    const recentRadio = await screen.findByRole('radio', { name: '使用 最近使用令牌' });
    await waitFor(() => expect(recentRadio).toBeChecked());
    expect(screen.getByRole('button', { name: '复制给 Codex 自动配置' })).toBeEnabled();
    expect(screen.getByText(/已自动选择最近使用的有效令牌/)).toBeInTheDocument();

    const preview = screen.getByLabelText('Codex 自动配置提示词') as HTMLTextAreaElement;
    expect(preview.value).toContain('"mode": "existing-client-config"');
    expect(preview.value).toContain('"tokenId": "RecentTokenId1234567890"');
    expect(preview.value).not.toContain('"LOCODE_AUTH_TOKEN":');
    expect(preview.value).not.toContain(createdToken.token);

    await userEvent.click(screen.getByRole('radio', { name: '使用 较早令牌' }));
    await waitFor(() => expect(preview.value).toContain('"tokenId": "OlderTokenId12345678901"'));
    await userEvent.click(screen.getByRole('button', { name: '复制给 Codex 自动配置' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain('"mode": "existing-client-config"');
    expect(writeText.mock.calls[0]?.[0]).not.toContain('"LOCODE_AUTH_TOKEN":');
    expect(messageMock.success).toHaveBeenCalledWith(expect.stringContaining('内容不含 PAT'));

    await userEvent.click(screen.getByText('高级手动配置与故障排查'));
    expect(screen.getByText(/复用模式不生成可能写入空令牌的手工配置/)).toBeInTheDocument();
    expect(
      screen.queryByLabelText('~/.codex/config.toml 片段（只复制配置，不安装 Skills）'),
    ).not.toBeInTheDocument();
  });

  it('requires confirmation before rotating when an active token already exists', async () => {
    const createToken = vi.fn().mockResolvedValue(createdToken);
    renderDialog({
      onCreateMcpToken: createToken,
      onListMcpTokens: vi.fn().mockResolvedValue([createdToken]),
    });

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: '使用 Codex MCP' })).toBeChecked(),
    );
    await userEvent.click(screen.getByRole('button', { name: '创建新令牌（仅首次/轮换）' }));

    expect(confirmMock).toHaveBeenCalledWith(
      expect.objectContaining({ title: '已有可复用的有效令牌', okText: '仍然创建' }),
    );
    await waitFor(() => expect(createToken).toHaveBeenCalledTimes(1));
  });

  it('does not allow selecting expired or other-client tokens', async () => {
    renderDialog({
      onListMcpTokens: vi.fn().mockResolvedValue([
        {
          ...createdToken,
          tokenId: 'ExpiredTokenId123456789',
          tokenName: '已过期令牌',
          status: 'EXPIRED',
          expiresAt: '2026-01-01T00:00:00Z',
        },
        {
          ...createdToken,
          tokenId: 'ClaudeTokenId12345678901',
          tokenName: 'Claude 令牌',
          clientName: 'Claude Code',
        },
      ]),
    });

    expect(await screen.findByRole('radio', { name: '使用 已过期令牌' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '已过期' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '使用 Claude 令牌' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '复制给 Codex 自动配置' })).toBeDisabled();
  });

  it('does not render tokens that were already revoked', async () => {
    const revokedToken = {
      ...createdToken,
      tokenId: 'RevokedTokenId123456789',
      tokenName: '已撤销令牌',
      status: 'REVOKED',
      revokedAt: '2026-08-10T00:00:00Z',
    };
    renderDialog({
      onListMcpTokens: vi.fn().mockResolvedValue([revokedToken, createdToken]),
    });

    const activeRadio = await screen.findByRole('radio', { name: '使用 Codex MCP' });
    await waitFor(() => expect(activeRadio).toBeChecked());
    expect(screen.queryByText('已撤销令牌')).not.toBeInTheDocument();
    expect(screen.queryByText(`ID：${revokedToken.tokenId}`)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '已撤销' })).not.toBeInTheDocument();
  });

  it('switches client tabs, creates a client-specific token, and copies its configuration', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const createToken = vi.fn().mockImplementation(async ({ clientName }) => ({
      ...createdToken,
      tokenName: `${clientName} MCP`,
      clientName,
    }));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderDialog({ onCreateMcpToken: createToken });

    await userEvent.click(screen.getByRole('tab', { name: /Claude Code/ }));
    await userEvent.click(
      await screen.findByRole('button', { name: '为 Claude Code 创建 90 天访问令牌' }),
    );
    await screen.findByText(/令牌 Claude Code MCP 已创建/);

    expect(createToken).toHaveBeenCalledWith({
      tokenName: 'Claude Code MCP',
      clientName: 'Claude Code',
    });
    expect(
      screen.getByText('推荐：复制给 Claude Code，让它自动安装 MCP 和 Skills'),
    ).toBeInTheDocument();
    const preview = screen.getByLabelText('Claude Code 自动配置提示词') as HTMLTextAreaElement;
    expect(preview.value).toContain('"kind": "claude-code"');
    expect(preview.value).toContain('loc_***1234');
    expect(preview.value).toContain('claude mcp add-json --scope user');
    expect(preview.value).toContain('~/.claude.json');
    expect(
      screen.getByLabelText('~/.claude.json 用户级 mcpServers 片段（不要写入项目 .mcp.json）'),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText('.mcp.json 片段（只复制配置，不安装 Skills）'),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '复制给 Claude Code 自动配置' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain('"LOCODE_AUTH_MODE": "bearer"');
    expect(writeText.mock.calls[0]?.[0]).toContain('"LOCODE_MCP_CLIENT_NAME": "Claude Code"');
    expect(writeText.mock.calls[0]?.[0]).toContain('"applicationId": "Ppyd01tq"');
    expect(writeText.mock.calls[0]?.[0]).toContain('"topUnit": "Trrpl7gb"');
    expect(writeText.mock.calls[0]?.[0]).toContain('--client claude-code --strict');
    expect(writeText.mock.calls[0]?.[0]).toContain('不得把 PAT 写入项目 .mcp.json');
  });

  it('blocks copy until a PAT and status scope are available', async () => {
    renderDialog({ mcpStatusScope: undefined });

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '复制给 Codex 自动配置' })).toBeDisabled(),
    );
    expect(screen.getByText(/还缺少/)).toHaveTextContent('MCP 访问令牌');
    expect(screen.getByText(/还缺少/)).toHaveTextContent('账号连接范围');
  });

  it('allows generic setup without an active application while warning that writes are blocked', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderDialog({ targetApplication: undefined });

    expect(screen.getByLabelText('本次操作目标（应用及其绑定租户）')).toHaveTextContent(
      '当前未打开具体应用',
    );
    await createPat();
    await userEvent.click(screen.getByRole('button', { name: '复制给 Codex 自动配置' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));

    const copiedText = writeText.mock.calls[0]?.[0] as string;
    expect(copiedText).toContain('"bindingState": "unbound"');
    expect(copiedText).toContain('"reason": "missing-application"');
    expect(copiedText).toContain('本次仍完成 MCP 和 Skills 配置，但禁止项目写入');
  });

  it('shows explicit legacy Session fallback only when PAT endpoints are unavailable', async () => {
    const unavailable = Object.assign(new Error('not found'), { status: 404 });
    renderDialog({ onListMcpTokens: vi.fn().mockRejectedValue(unavailable) });

    await userEvent.click(
      await screen.findByRole('button', { name: '使用旧后台临时 Session 模式' }),
    );

    expect(screen.getByText('session（临时兼容）')).toBeInTheDocument();
    expect(screen.getByText('brow***oken')).toBeInTheDocument();
    expect(screen.queryByLabelText('Codex 自动配置提示词')).not.toBeInTheDocument();
    expect(screen.getByText(/为避免把浏览器 Session 发送到 Agent 聊天/)).toBeInTheDocument();
    expect(
      (
        screen.getByLabelText(
          '~/.codex/config.toml 片段（只复制配置，不安装 Skills）',
        ) as HTMLTextAreaElement
      ).value,
    ).toContain('LOCODE_AUTH_MODE = "session"');
  });

  it('revokes a PAT without changing the browser session credential', async () => {
    const revoke = vi.fn().mockResolvedValue(undefined);
    const replacementToken = {
      ...createdToken,
      tokenId: 'ReplacementId12345678901',
      tokenName: '备用令牌',
      lastUsedAt: '2026-07-01T00:00:00Z',
    };
    const listTokens = vi
      .fn()
      .mockResolvedValueOnce([createdToken, replacementToken])
      .mockResolvedValue([
        {
          ...createdToken,
          status: 'REVOKED',
          revokedAt: '2026-08-10T00:00:00Z',
        },
        replacementToken,
      ]);
    renderDialog({
      onListMcpTokens: listTokens,
      onRevokeMcpToken: revoke,
    });

    await userEvent.click(await screen.findByRole('radio', { name: '使用 Codex MCP' }));
    expect(screen.getByRole('radio', { name: '使用 Codex MCP' })).toBeChecked();
    await userEvent.click((await screen.findAllByRole('button', { name: '撤销' }))[0]!);

    expect(revoke).toHaveBeenCalledWith(createdToken.tokenId);
    expect(messageMock.success).toHaveBeenCalledWith('访问令牌已撤销，不影响当前浏览器登录');
    expect(screen.queryByText(`ID：${createdToken.tokenId}`)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('radio', { name: '使用 备用令牌' })).toBeChecked());
  });

  it('clears the one-time PAT when the dialog closes', async () => {
    const props: ComponentProps<typeof CodexMcpSetupDialog> = {
      open: true,
      onClose: vi.fn(),
      baseUrl: 'http://localhost:5173',
      apiPrefix: '/locode2/api',
      mcpStatusScope: 'scope-user-app',
      onCreateMcpToken: vi.fn().mockResolvedValue(createdToken),
      onListMcpTokens: vi.fn().mockResolvedValue([]),
    };
    const view = render(<CodexMcpSetupDialog {...props} />);
    await createPat();

    view.rerender(<CodexMcpSetupDialog {...props} open={false} />);
    view.rerender(<CodexMcpSetupDialog {...props} open />);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '复制给 Codex 自动配置' })).toBeDisabled(),
    );
    expect(
      (screen.getByLabelText('Codex 自动配置提示词') as HTMLTextAreaElement).value,
    ).not.toContain(createdToken.token);
  });

  it('regenerates the MCP status scope from the dialog', async () => {
    const regenerate = vi.fn(() => 'next-scope');
    renderDialog({ onRegenerateMcpStatusScope: regenerate });

    await userEvent.click(screen.getByRole('button', { name: '重新生成' }));

    expect(regenerate).toHaveBeenCalledTimes(1);
    expect(messageMock.success).toHaveBeenCalledWith('已重新生成连接范围，请重新复制 MCP 配置');
  });

  it('states that source checkout is unnecessary and local artifact root is optional', async () => {
    renderDialog();
    await screen.findByRole('button', { name: '为 Codex 创建 90 天访问令牌' });
    expect(screen.getByText(/公开 npm 包可直接启动/)).toBeInTheDocument();
    expect(screen.getByLabelText('LOCODE_MCP_LOCAL_ARTIFACT_ROOT')).toHaveValue('');
    expect(screen.queryByLabelText('本地 locode-www 路径')).not.toBeInTheDocument();
  });
});
