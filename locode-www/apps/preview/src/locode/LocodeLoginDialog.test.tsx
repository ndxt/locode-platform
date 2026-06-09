/** @vitest-environment jsdom */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocodeLoginDialog } from './LocodeLoginDialog';

const baseProps = {
  open: true,
  onSubmit: vi.fn(),
  onRefreshCaptcha: vi.fn(async () => 'blob:captcha'),
  ldapDirectories: [{ directoryId: 'ldap-1', directoryName: '先腾LDAP' }],
};

describe('LocodeLoginDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('persists and restores the selected login mode in locode2_store', async () => {
    localStorage.setItem('locode2_store', JSON.stringify({ loginMode: 'ldap' }));
    const user = userEvent.setup();

    render(<LocodeLoginDialog {...baseProps} />);

    expect(screen.getByText('企业目录')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '个人登录' }));

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('locode2_store') || '{}')).toMatchObject({
        loginMode: 'password',
      });
    });
  });

  it('submits the enterprise login form when pressing Enter', async () => {
    localStorage.setItem('locode2_store', JSON.stringify({ loginMode: 'ldap' }));
    const onSubmit = vi.fn(async () => undefined);
    const user = userEvent.setup();

    render(<LocodeLoginDialog {...baseProps} onSubmit={onSubmit} />);

    await user.type(screen.getByPlaceholderText('请输入登录名'), 'zk');
    await user.type(screen.getByPlaceholderText('请输入密码'), '123456');
    await user.type(screen.getByPlaceholderText('请输入验证码'), 'abcd{Enter}');

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          username: 'zk',
          password: '123456',
          checkCode: 'abcd',
          mode: 'ldap',
          directoryId: 'ldap-1',
        }),
      );
    });
  });

  it('renders the submit error message returned by login', async () => {
    localStorage.setItem('locode2_store', JSON.stringify({ loginMode: 'ldap' }));
    const onSubmit = vi.fn(async () => {
      throw new Error('用户名和密码不匹配！');
    });
    const user = userEvent.setup();

    render(<LocodeLoginDialog {...baseProps} onSubmit={onSubmit} />);

    await user.type(screen.getByPlaceholderText('请输入登录名'), 'zk');
    await user.type(screen.getByPlaceholderText('请输入密码'), '123456');
    await user.type(screen.getByPlaceholderText('请输入验证码'), 'abcd');
    await user.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    const errorMessage = await screen.findByText('用户名和密码不匹配！');
    expect(errorMessage).toBeVisible();
    expect(errorMessage).toHaveStyle({ color: '#b42318', fontWeight: '600' });
  });

  it('refreshes captcha again when a new login session starts', async () => {
    const onRefreshCaptcha = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('blob:captcha-1')
      .mockResolvedValueOnce('blob:captcha-2');
    const { rerender } = render(
      <LocodeLoginDialog {...baseProps} onRefreshCaptcha={onRefreshCaptcha} refreshSeed={1} />,
    );

    await waitFor(() => {
      expect(onRefreshCaptcha).toHaveBeenCalledTimes(1);
    });

    rerender(
      <LocodeLoginDialog {...baseProps} onRefreshCaptcha={onRefreshCaptcha} refreshSeed={2} />,
    );

    await waitFor(() => {
      expect(onRefreshCaptcha).toHaveBeenCalledTimes(2);
    });
  });
});
