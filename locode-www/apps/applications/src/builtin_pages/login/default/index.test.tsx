import '@testing-library/jest-dom/vitest';
import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './index';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('LoginPage', () => {
  it('does not load or submit captcha when the deployment disables it', async () => {
    const { onLogin, loadCaptcha } = renderLoginPage({
      captchaEnabled: false,
      directoryMode: { hidden: true },
    });
    expect(loadCaptcha).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText('验证码')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('账号'), { target: { value: 'alice' } });
    fireEvent.change(screen.getByPlaceholderText('密码'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: '登 录' }));
    await waitFor(() =>
      expect(onLogin).toHaveBeenCalledWith({
        username: 'alice',
        password: 'secret',
        mode: 'password',
      }),
    );
  });
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const renderLoginPage = (props: Partial<React.ComponentProps<typeof LoginPage>> = {}) => {
    const onLogin = vi.fn(async () => undefined);
    const loadCaptcha = vi.fn(() => new Promise<string>(() => undefined));
    render(<LoginPage loadCaptcha={loadCaptcha} onLogin={onLogin} {...props} />);
    return { loadCaptcha, onLogin };
  };

  const fillCredentials = () => {
    fireEvent.change(screen.getByPlaceholderText('账号'), {
      target: { value: 'alice' },
    });
    fireEvent.change(screen.getByPlaceholderText('密码'), {
      target: { value: 'secret' },
    });
    fireEvent.change(screen.getByPlaceholderText('验证码'), {
      target: { value: '1234' },
    });
  };

  it('uses the configured password mode when no cached preference exists', () => {
    vi.stubEnv('VITE_APPLICATIONS_DEFAULT_LOGIN_MODE', 'password');

    renderLoginPage();

    expect(screen.getByRole('radio', { name: '普通账号' })).toBeChecked();
    expect(screen.queryByRole('combobox', { name: '活动目录' })).not.toBeInTheDocument();
  });

  it('prefers the cached mode over the configured default and preserves other cache data', async () => {
    vi.stubEnv('VITE_APPLICATIONS_DEFAULT_LOGIN_MODE', 'ldap');
    window.localStorage.setItem(
      'locode2_store',
      JSON.stringify({ loginMode: 'password', rememberedUser: 'alice' }),
    );

    renderLoginPage();
    expect(screen.getByRole('radio', { name: '普通账号' })).toBeChecked();

    fireEvent.click(screen.getByRole('radio', { name: '活动目录' }));
    await waitFor(() => {
      expect(JSON.parse(window.localStorage.getItem('locode2_store') ?? '{}')).toEqual({
        loginMode: 'ldap',
        rememberedUser: 'alice',
      });
    });
  });

  it('falls back to LDAP for an invalid configured mode', () => {
    vi.stubEnv('VITE_APPLICATIONS_DEFAULT_LOGIN_MODE', 'unsupported');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    renderLoginPage();

    expect(screen.getByRole('radio', { name: '活动目录' })).toBeChecked();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unsupported'));
  });

  it('auto-selects the only LDAP directory and includes it in the login payload', async () => {
    const { onLogin } = renderLoginPage({
      ldapDirectories: [{ directoryId: 'ldap-only', directoryName: '企业目录' }],
    });

    fillCredentials();
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }));

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledWith({
        username: 'alice',
        password: 'secret',
        checkCode: '1234',
        mode: 'ldap',
        directoryId: 'ldap-only',
      });
    });
  });

  it('requires an explicit directory choice when multiple LDAP directories are available', async () => {
    const { onLogin } = renderLoginPage({
      ldapDirectories: [
        { directoryId: 'ldap-one', directoryName: '目录一' },
        { directoryId: 'ldap-two', directoryName: '目录二' },
      ],
    });

    fillCredentials();
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }));

    expect(
      await screen.findByText('请选择活动目录', {
        selector: '.ant-form-item-explain-error',
      }),
    ).toBeInTheDocument();
    expect(onLogin).not.toHaveBeenCalled();

    fireEvent.mouseDown(screen.getByRole('combobox', { name: '活动目录' }));
    fireEvent.click(await screen.findByText('目录二'));
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }));

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'ldap', directoryId: 'ldap-two' }),
      );
    });
  });

  it('does not submit a stale directory id in password mode', async () => {
    const { onLogin } = renderLoginPage({
      ldapDirectories: [{ directoryId: 'ldap-only', directoryName: '企业目录' }],
    });
    fireEvent.click(screen.getByRole('radio', { name: '普通账号' }));
    fillCredentials();

    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }));

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledWith({
        username: 'alice',
        password: 'secret',
        checkCode: '1234',
        mode: 'password',
      });
    });
  });

  it('renames the directory login mode with the configured label', () => {
    renderLoginPage({
      ldapDirectories: [{ directoryId: 'dir-enterprise', directoryName: '企业目录' }],
      directoryMode: { label: '企业登录', initialMode: 'ldap' },
    });

    expect(screen.getByRole('radio', { name: '企业登录' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: '活动目录' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '企业登录' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '活动目录' })).not.toBeInTheDocument();
  });

  it('uses the configured label in directory validation messages', async () => {
    const { onLogin } = renderLoginPage({
      ldapDirectories: [
        { directoryId: 'dir-one', directoryName: '目录一' },
        { directoryId: 'dir-two', directoryName: '目录二' },
      ],
      directoryMode: { label: '企业登录', initialMode: 'ldap' },
    });

    fillCredentials();
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }));

    expect(
      await screen.findByText('请选择企业登录', {
        selector: '.ant-form-item-explain-error',
      }),
    ).toBeInTheDocument();
    expect(onLogin).not.toHaveBeenCalled();
  });

  it('hides the whole mode switch and corrects a cached ldap preference when hidden', async () => {
    window.localStorage.setItem('locode2_store', JSON.stringify({ loginMode: 'ldap' }));

    renderLoginPage({ directoryMode: { hidden: true } });

    expect(screen.queryByRole('radio', { name: '普通账号' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: '活动目录' })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('账号')).toBeInTheDocument();
    await waitFor(() => {
      expect(JSON.parse(window.localStorage.getItem('locode2_store') ?? '{}')).toEqual({
        loginMode: 'password',
      });
    });
  });

  it('prefers the provided initial mode over the configured default', () => {
    vi.stubEnv('VITE_APPLICATIONS_DEFAULT_LOGIN_MODE', 'password');

    renderLoginPage({ directoryMode: { initialMode: 'ldap' } });

    expect(screen.getByRole('radio', { name: '活动目录' })).toBeChecked();
  });

  it('keeps the shared captcha URL alive when initial and manual refresh share one request', async () => {
    let resolveCaptcha: ((url: string) => void) | undefined;
    const captchaPromise = new Promise<string>((resolve) => {
      resolveCaptcha = resolve;
    });
    const loadCaptcha = vi.fn(() => captchaPromise);
    const view = render(
      <LoginPage loadCaptcha={loadCaptcha} onLogin={vi.fn(async () => undefined)} />,
    );

    const loadingCaptcha = await screen.findByText('加载中...');
    fireEvent.click(loadingCaptcha);
    expect(loadCaptcha).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveCaptcha?.('blob:captcha-current');
      await captchaPromise;
    });

    expect(screen.getByRole('img', { name: '验证码' })).toHaveAttribute(
      'src',
      'blob:captcha-current',
    );
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    view.unmount();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });
});
