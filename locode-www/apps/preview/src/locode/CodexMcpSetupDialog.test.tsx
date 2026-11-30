import { createElement, useState, type ComponentProps } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CodexMcpSetupDialog } from './CodexMcpSetupDialog';

const release = vi.hoisted(() => ({
  status: 'published',
  mcpVersion: '6.0.0',
  skillsVersion: '6.0.0',
}));
vi.mock('../../../../packages/locode-mcp/release.json', () => ({ default: release }));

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
  await userEvent.click(await screen.findByRole('button', { name: '为 Codex 创建令牌并复制配置' }));
  await screen.findByRole('button', { name: '再次复制配置' });
}

describe('CodexMcpSetupDialog', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    release.status = 'published';
  });

  it('shows project and historical unscoped tokens only in the IDE dialog', async () => {
    const legacy = { ...createdToken, tokenId: 'legacy', tokenName: '早期令牌' };
    const { scopes: _scopes, ...unscoped } = legacy;
    renderDialog({
      onListMcpTokens: vi.fn().mockResolvedValue([
        createdToken,
        unscoped,
        {
          ...createdToken,
          tokenId: 'specialty',
          scopes: ['locode:specialty'],
          tokenName: '领域专用令牌',
        },
      ]),
    });
    await userEvent.click(await screen.findByText('历史令牌（2）'));
    expect(screen.getByText('早期令牌')).toBeInTheDocument();
    expect(screen.queryByText('领域专用令牌')).not.toBeInTheDocument();
  });

  it('keeps candidate installation and all client configuration copies disabled without creating a PAT', async () => {
    release.status = 'candidate';
    const createToken = vi.fn().mockResolvedValue(createdToken);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderDialog({ onCreateMcpToken: createToken });
    expect(screen.getByText('候选版本')).toBeInTheDocument();
    expect(screen.queryByText('推荐安装版本')).not.toBeInTheDocument();
    expect(screen.getByText(/候选版本尚未完成发布验证/)).toBeInTheDocument();
    await screen.findByText('历史令牌（0）');
    for (const client of ['Codex', 'OpenCode', 'Claude Code']) {
      await userEvent.click(screen.getByRole('tab', { name: new RegExp(`^${client}$`) }));
      const button = screen.getByRole('button', { name: `为 ${client} 创建令牌并复制配置` });
      expect(button).toBeDisabled();
      await userEvent.click(button);
    }
    await userEvent.click(screen.getByText('高级设置与故障排查'));
    expect(screen.queryByRole('button', { name: '复制，包含真实 token' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).not.toHaveTextContent('npx');
    expect(createToken).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('keeps legacy Session configuration disabled while release is pending', async () => {
    release.status = 'candidate';
    renderDialog({ onListMcpTokens: vi.fn().mockRejectedValue({ status: 404 }) });
    await userEvent.click(screen.getByText('高级设置与故障排查'));
    expect(
      await screen.findByRole('button', { name: '使用旧后台临时 Session 模式' }),
    ).toBeDisabled();
    expect(screen.queryByRole('button', { name: '复制，包含真实 token' })).not.toBeInTheDocument();
  });

  it('shows only the client switcher, package versions, primary action, and collapsed sections', async () => {
    renderDialog();

    expect(screen.getByRole('dialog')).toHaveTextContent('Locode MCP 配置向导');
    expect(screen.getByRole('tab', { name: /Codex/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('推荐安装版本')).toBeInTheDocument();
    expect(screen.queryByText('当前安装版本')).not.toBeInTheDocument();
    expect(screen.getByText('MCP 6.0.0')).toBeInTheDocument();
    expect(screen.getByText('Skills 6.0.0')).toBeInTheDocument();
    expect(screen.getByText(/6.0.0 统一使用 docType/)).toBeInTheDocument();
    expect(
      screen.getByText(
        '升级后请重启或重连客户端，并核验 MCP 与 Skills 版本；连接绿灯不代表升级完成。',
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: '为 Codex 创建令牌并复制配置' }),
    ).toBeEnabled();

    const history = screen.getByText('历史令牌（0）').closest('details') as HTMLDetailsElement;
    const advanced = screen
      .getByText('高级设置与故障排查')
      .closest('details') as HTMLDetailsElement;
    expect(history.open).toBe(false);
    expect(advanced.open).toBe(false);
    expect(screen.queryByLabelText('Codex 自动配置提示词')).not.toBeInTheDocument();
    expect(screen.getByText('LOCODE_BASE_URL')).not.toBeVisible();
  });

  it('creates a PAT, immediately copies the full prompt, and supports retry copy', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const createToken = vi.fn().mockResolvedValue(createdToken);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderDialog({ onCreateMcpToken: createToken });

    await createPat();

    expect(createToken).toHaveBeenCalledWith({
      tokenName: 'Codex MCP',
      clientName: 'Codex',
      expiresInDays: 90,
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    const copiedText = writeText.mock.calls[0]?.[0] as string;
    expect(copiedText).toContain(`"LOCODE_AUTH_TOKEN": "${createdToken.token}"`);
    expect(copiedText).toContain('"LOCODE_AUTH_MODE": "bearer"');
    expect(copiedText).toContain('"LOCODE_MCP_STATUS_SCOPE": "scope-user-app"');
    expect(copiedText).toContain('"schemaVersion": 5');
    expect(copiedText).toContain('"mode": "inline-created-token"');
    expect(copiedText).toContain('"subject": "user"');
    expect(copiedText).toContain('"tenantBound": false');
    expect(copiedText).toContain('"applicationId": "Ppyd01tq"');
    expect(copiedText).toContain('"topUnit": "Trrpl7gb"');
    expect(copiedText).toContain('@locode2/mcp@6.0.0');
    expect(copiedText).not.toContain('LOCODE_APPLICATION_ID');
    expect(screen.getByRole('dialog')).not.toHaveTextContent(createdToken.token);
    expect(messageMock.success).toHaveBeenCalledWith('令牌已创建，Codex 自动配置已复制');

    await userEvent.click(screen.getByRole('button', { name: '再次复制配置' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(createToken).toHaveBeenCalledTimes(1);
  });

  it('does not create a second token when automatic clipboard copy fails', async () => {
    const writeText = vi
      .fn()
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValue(undefined);
    const createToken = vi.fn().mockResolvedValue(createdToken);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderDialog({ onCreateMcpToken: createToken });

    await userEvent.click(
      await screen.findByRole('button', { name: '为 Codex 创建令牌并复制配置' }),
    );
    expect(await screen.findByRole('button', { name: '复制配置' })).toBeEnabled();
    expect(messageMock.error).toHaveBeenCalledWith(
      '令牌已创建，但自动复制失败；请点击“复制配置”重试',
    );

    await userEvent.click(screen.getByRole('button', { name: '复制配置' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(createToken).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '再次复制配置' })).toBeEnabled();
  });

  it('keeps one newly created token per client until the dialog closes', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const createToken = vi.fn().mockImplementation(async ({ clientName }) => ({
      ...createdToken,
      tokenId: `${clientName.replaceAll(' ', '')}TokenId12345678901`,
      token: `loc_pat_${clientName.replaceAll(' ', '')}TokenId12345678901.secret12345678901234567890123456789012`,
      tokenName: `${clientName} MCP`,
      clientName,
    }));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderDialog({ onCreateMcpToken: createToken });

    await createPat();
    await userEvent.click(screen.getByRole('tab', { name: /Claude Code/ }));
    await userEvent.click(
      await screen.findByRole('button', { name: '为 Claude Code 创建令牌并复制配置' }),
    );
    await screen.findByRole('button', { name: '再次复制配置' });

    expect(createToken).toHaveBeenCalledWith({
      tokenName: 'Claude Code MCP',
      clientName: 'Claude Code',
      expiresInDays: 90,
    });

    await userEvent.click(screen.getByRole('tab', { name: /Codex/ }));
    expect(screen.getByRole('button', { name: '再次复制配置' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: '再次复制配置' }));
    expect(createToken).toHaveBeenCalledTimes(2);
    expect(writeText).toHaveBeenCalledTimes(3);
  });

  it('generates the connection scope before creating and aborts safely when generation fails', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const createToken = vi.fn().mockResolvedValue(createdToken);
    const regenerate = vi.fn(() => 'generated-scope');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderDialog({
      mcpStatusScope: undefined,
      onRegenerateMcpStatusScope: regenerate,
      onCreateMcpToken: createToken,
    });

    await createPat();
    expect(regenerate).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0]?.[0]).toContain('"LOCODE_MCP_STATUS_SCOPE": "generated-scope"');

    const failingCreate = vi.fn().mockResolvedValue(createdToken);
    const view = renderDialog({
      mcpStatusScope: undefined,
      onRegenerateMcpStatusScope: vi.fn(() => undefined),
      onCreateMcpToken: failingCreate,
    });
    const createButtons = screen.getAllByRole('button', {
      name: '为 Codex 创建令牌并复制配置',
    });
    await userEvent.click(createButtons.at(-1)!);

    expect(failingCreate).not.toHaveBeenCalled();
    expect(messageMock.error).toHaveBeenCalledWith('账号连接范围生成失败，尚未创建访问令牌');
    view.unmount();
  });

  it('warns for an unbound application while copying a setup that prohibits project writes', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderDialog({ targetApplication: undefined });

    expect(screen.getByText(/当前未打开具体应用；可以完成客户端配置/)).toBeInTheDocument();
    await createPat();

    const copiedText = writeText.mock.calls[0]?.[0] as string;
    expect(copiedText).toContain('"bindingState": "unbound"');
    expect(copiedText).toContain('"reason": "missing-application"');
    expect(copiedText).toContain('本次仍完成 MCP 和 Skills 配置，但禁止项目写入');
  });

  it.each(['published', 'candidate'])(
    'keeps history management available when release is %s',
    async (status) => {
      release.status = status;
      const revoke = vi.fn().mockResolvedValue(undefined);
      const listTokens = vi.fn().mockResolvedValue([createdToken]);
      renderDialog({ onListMcpTokens: listTokens, onRevokeMcpToken: revoke });

      const historySummary = await screen.findByText('历史令牌（1）');
      const history = historySummary.closest('details') as HTMLDetailsElement;
      expect(history.open).toBe(false);
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
      expect(
        (screen.getByRole('button', { name: '为 Codex 创建令牌并复制配置' }) as HTMLButtonElement)
          .disabled,
      ).toBe(status !== 'published');

      await userEvent.click(historySummary);
      expect(history.open).toBe(true);
      expect(screen.queryByText(`ID：${createdToken.tokenId}`)).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: '撤销' }));

      expect(confirmMock).toHaveBeenCalledWith(
        expect.objectContaining({ title: '撤销访问令牌', okText: '确认撤销' }),
      );
      await waitFor(() => expect(revoke).toHaveBeenCalledWith(createdToken.tokenId));
    },
  );

  it('expands token history when the active-token limit blocks creation', async () => {
    const limitError = new Error('有效MCP访问令牌数量已达到上限，请先撤销不再使用的令牌');
    renderDialog({
      onCreateMcpToken: vi.fn().mockRejectedValue(limitError),
      onListMcpTokens: vi.fn().mockResolvedValue([createdToken]),
    });

    const history = (await screen.findByText('历史令牌（1）')).closest(
      'details',
    ) as HTMLDetailsElement;
    expect(history.open).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: '为 Codex 创建令牌并复制配置' }));

    await waitFor(() => expect(history.open).toBe(true));
    expect(messageMock.error).toHaveBeenCalledWith(limitError.message);
  });

  it('shows legacy Session fallback only inside advanced settings', async () => {
    const unavailable = Object.assign(new Error('not found'), { status: 404 });
    renderDialog({ onListMcpTokens: vi.fn().mockRejectedValue(unavailable) });

    expect(
      await screen.findByText(/当前后台未提供 PAT 接口，不能创建访问令牌/),
    ).toBeInTheDocument();
    const advanced = screen
      .getByText('高级设置与故障排查')
      .closest('details') as HTMLDetailsElement;
    expect(advanced.open).toBe(false);
    await userEvent.click(screen.getByText('高级设置与故障排查'));

    await userEvent.click(
      await screen.findByRole('button', { name: '使用旧后台临时 Session 模式' }),
    );

    expect(screen.getByText('session（临时兼容）')).toBeInTheDocument();
    expect(screen.getByText('brow***oken')).toBeInTheDocument();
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

    await userEvent.click(await screen.findByText('历史令牌（2）'));
    await userEvent.click((await screen.findAllByRole('button', { name: '撤销' }))[0]!);

    expect(revoke).toHaveBeenCalledWith(createdToken.tokenId);
    expect(messageMock.success).toHaveBeenCalledWith('访问令牌已撤销，不影响当前浏览器登录');
    await waitFor(() => expect(screen.queryByText('Codex MCP')).not.toBeInTheDocument());
    expect(screen.getByText('备用令牌')).toBeInTheDocument();
  });

  it('does not create a second token for the same client after revoking it in one dialog session', async () => {
    const createToken = vi.fn().mockResolvedValue(createdToken);
    const revoke = vi.fn().mockResolvedValue(undefined);
    const listTokens = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([createdToken])
      .mockResolvedValue([]);
    renderDialog({
      onCreateMcpToken: createToken,
      onListMcpTokens: listTokens,
      onRevokeMcpToken: revoke,
    });

    await createPat();
    await userEvent.click(await screen.findByText('历史令牌（1）'));
    await userEvent.click(await screen.findByRole('button', { name: '撤销' }));

    await waitFor(() => expect(revoke).toHaveBeenCalledWith(createdToken.tokenId));
    expect(screen.getByRole('button', { name: '本次令牌已撤销' })).toBeDisabled();
    expect(screen.getByText(/每个客户端每次打开最多创建一枚/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '再次复制配置' })).not.toBeInTheDocument();
    expect(createToken).toHaveBeenCalledTimes(1);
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
      expect(screen.getByRole('button', { name: '为 Codex 创建令牌并复制配置' })).toBeEnabled(),
    );
    expect(screen.queryByRole('button', { name: '再次复制配置' })).not.toBeInTheDocument();
  });

  it('includes optional local artifact root in the automatically copied setup', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderDialog();
    await userEvent.click(screen.getByText('高级设置与故障排查'));
    await userEvent.type(
      screen.getByLabelText('LOCODE_MCP_LOCAL_ARTIFACT_ROOT'),
      String.raw`C:\work\locode-artifacts`,
    );
    await createPat();

    expect(writeText.mock.calls[0]?.[0]).toContain(String.raw`C:\\work\\locode-artifacts`);
  });
});
