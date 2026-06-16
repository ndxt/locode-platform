import { createElement, type ComponentProps } from 'react';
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

  return {
    Button,
    Input,
    Modal,
    Alert,
    Tag,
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

    expect(screen.getByRole('dialog')).toHaveTextContent('Codex MCP 配置向导');
    expect(screen.getByText('已读取')).toBeInTheDocument();
    expect(screen.getByText('toke***1234')).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole('button', { name: '复制，包含真实 token' })[0]!);

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copiedText = writeText.mock.calls[0]?.[0] as string;
    expect(copiedText).toContain('LOCODE_AUTH_TOKEN = "token-secret-1234"');
    expect(copiedText).toContain('LOCODE_APPLICATION_ID = "app-001"');
    expect(copiedText).toContain(
      String.raw`cwd = "C:\\Users\\zhang\\Code\\Centit\\locode-platform\\locode-www"`,
    );
  });

  it('blocks copy when token or application id is missing', () => {
    renderDialog({ authToken: undefined, applicationId: undefined });

    const copyButtons = screen.getAllByRole('button', { name: '复制，包含真实 token' });
    expect(copyButtons[0]).toBeDisabled();
    expect(screen.getByText(/还缺少/)).toHaveTextContent('登录 token、当前应用 applicationId');
  });

  it('saves the local workspace path to localStorage', async () => {
    const user = userEvent.setup();
    renderDialog();

    const input = screen.getByPlaceholderText(
      String.raw`C:\Users\zhang\Code\Centit\locode-platform\locode-www`,
    );
    await user.clear(input);
    await user.type(input, String.raw`D:\work\locode-www`);

    expect(window.localStorage.getItem(CODEX_MCP_LOCAL_WORKSPACE_PATH_KEY)).toBe(
      String.raw`D:\work\locode-www`,
    );
  });
});
