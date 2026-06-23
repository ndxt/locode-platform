import { createElement, useState, type ComponentProps } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CODEX_MCP_LOCAL_WORKSPACE_PATH_KEY } from './codex-mcp-setup';
import { CodexMcpSetupDialog } from './CodexMcpSetupDialog';

const messageMock = vi.hoisted(() => ({
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}));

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
  const Input = (props: any) =>
    createElement('input', {
      id: props.id,
      placeholder: props.placeholder,
      value: props.value ?? '',
      onChange: props.onChange,
    });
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
  const Alert = (props: any) =>
    createElement('div', { role: 'alert' }, props.message ?? props.title ?? '');
  const Tag = (props: any) => createElement('span', null, props.children);
  const Tabs = (props: any) => {
    const [activeKey, setActiveKey] = useState(
      props.activeKey ?? props.defaultActiveKey ?? props.items?.[0]?.key,
    );
    const currentKey = props.activeKey ?? activeKey;
    return createElement('div', null, [
      createElement(
        'div',
        { key: 'tabs', role: 'tablist' },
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
    ]);
  };

  return {
    Button,
    Input,
    Modal,
    Alert,
    Tag,
    Tabs,
    App: {
      useApp: () => ({ message: messageMock }),
    },
  };
});

function renderDialog(overrides: Partial<ComponentProps<typeof CodexMcpSetupDialog>> = {}) {
  return render(
    <CodexMcpSetupDialog
      open
      onClose={vi.fn()}
      baseUrl="http://localhost:5173"
      apiPrefix="/apis/locode"
      authToken="token-secret-1234"
      applicationId="app-001"
      mcpStatusScope="scope-user-app"
      {...overrides}
    />,
  );
}

describe('CodexMcpSetupDialog', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it('loads saved workspace path and copies TOML with the real token', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    window.localStorage.setItem(
      CODEX_MCP_LOCAL_WORKSPACE_PATH_KEY,
      String.raw`C:\Users\zhang\Code\Centit\locode-platform\locode-www`,
    );

    renderDialog();

    expect(screen.getByRole('dialog')).toHaveTextContent('Locode MCP 配置向导');
    expect(screen.getByRole('tab', { name: /Codex/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('已读取')).toBeInTheDocument();
    expect(screen.getByText('toke***1234')).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole('button', { name: '复制，包含真实 token' })[0]!);

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copiedText = writeText.mock.calls[0]?.[0] as string;
    expect(copiedText).toContain('LOCODE_AUTH_TOKEN = "token-secret-1234"');
    expect(copiedText).toContain('LOCODE_APPLICATION_ID = "app-001"');
    expect(copiedText).toContain('LOCODE_MCP_STATUS_SCOPE = "scope-user-app"');
    expect(copiedText).toContain(
      String.raw`cwd = "C:\\Users\\zhang\\Code\\Centit\\locode-platform\\locode-www"`,
    );
  });

  it('switches client tabs and copies the active client configuration', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    window.localStorage.setItem(
      CODEX_MCP_LOCAL_WORKSPACE_PATH_KEY,
      String.raw`C:\Users\zhang\Code\Centit\locode-platform\locode-www`,
    );

    renderDialog();

    await userEvent.click(screen.getByRole('tab', { name: /Claude Code/ }));

    expect(screen.getByRole('tab', { name: /Claude Code/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('.mcp.json 片段')).toBeInTheDocument();
    expect(screen.getByText('PowerShell claude mcp add 命令')).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole('button', { name: '复制，包含真实 token' })[0]!);

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain('"mcpServers"');
    expect(writeText.mock.calls[0]?.[0]).toContain('"LOCODE_AUTH_TOKEN": "token-secret-1234"');
    expect(writeText.mock.calls[0]?.[0]).toContain('"LOCODE_MCP_STATUS_SCOPE": "scope-user-app"');

    await userEvent.click(screen.getByRole('tab', { name: /OpenCode/ }));

    expect(screen.getByRole('tab', { name: /OpenCode/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('opencode.jsonc 片段')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '复制，包含真实 token' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(writeText.mock.calls[1]?.[0]).toContain('"type": "local"');
    expect(writeText.mock.calls[1]?.[0]).toContain('"environment"');
  });

  it('blocks copy when token, application id, or status scope is missing', () => {
    renderDialog({ authToken: undefined, applicationId: undefined, mcpStatusScope: undefined });

    const copyButtons = screen.getAllByRole('button', { name: '复制，包含真实 token' });
    expect(copyButtons[0]).toBeDisabled();
    expect(screen.getByText(/还缺少/)).toHaveTextContent('登录 token、当前应用 applicationId');
    expect(screen.getByText(/还缺少/)).toHaveTextContent('当前用户连接范围');
  });

  it('regenerates the MCP status scope from the dialog', async () => {
    const regenerate = vi.fn(() => 'next-scope');
    renderDialog({ onRegenerateMcpStatusScope: regenerate });

    await userEvent.click(screen.getByRole('button', { name: '重新生成' }));

    expect(regenerate).toHaveBeenCalledTimes(1);
    expect(messageMock.success).toHaveBeenCalledWith('已重新生成连接范围，请重新复制 MCP 配置');
  });

  it('saves the local workspace path to localStorage', async () => {
    const user = userEvent.setup();
    renderDialog();

    expect(screen.getByText(/灰字只是示例/)).toBeInTheDocument();
    const input = screen.getByLabelText('本地 locode-www 路径');
    await user.clear(input);
    await user.type(input, String.raw`D:\work\locode-www`);

    expect(window.localStorage.getItem(CODEX_MCP_LOCAL_WORKSPACE_PATH_KEY)).toBe(
      String.raw`D:\work\locode-www`,
    );
  });
});
