import '@testing-library/jest-dom/vitest';
import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { message } from 'antd';
import { ChangePasswordModal } from './ChangePasswordModal';

const mocks = vi.hoisted(() => ({ request: vi.fn(), createObjectUrl: vi.fn(), clear: vi.fn() }));
vi.mock('../../../../locode-shell/src/locode/client', () => ({
  LocodeApiClient: vi.fn(function () {
    return { request: mocks.request, createObjectUrl: mocks.createObjectUrl };
  }),
  LocodeApiError: class extends Error {
    status = 701;
  },
  clearLocodeAuthCache: mocks.clear,
}));

describe('ChangePasswordModal', () => {
  beforeEach(() => {
    mocks.request.mockReset().mockResolvedValue({ passwordChanged: true, logoutCompleted: true });
    mocks.createObjectUrl.mockReset().mockResolvedValue('blob:fixture-captcha');
    mocks.clear.mockReset();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({
        matches: false,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    const originalComputedStyle = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) =>
      originalComputedStyle(element),
    );
    vi.spyOn(message, 'success').mockImplementation(
      () => (() => {}) as ReturnType<typeof message.success>,
    );
    vi.spyOn(message, 'warning').mockImplementation(
      () => (() => {}) as ReturnType<typeof message.warning>,
    );
    vi.spyOn(message, 'error').mockImplementation(
      () => (() => {}) as ReturnType<typeof message.error>,
    );
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  async function fill() {
    await screen.findByAltText('验证码');
    fireEvent.change(screen.getByPlaceholderText('请输入原密码'), {
      target: { value: 'FixtureOld123!' },
    });
    fireEvent.change(screen.getByPlaceholderText('请输入新密码（至少6位）'), {
      target: { value: 'FixtureNew456!' },
    });
    fireEvent.change(screen.getByPlaceholderText('请再次输入新密码'), {
      target: { value: 'FixtureNew456!' },
    });
    fireEvent.change(screen.getByPlaceholderText('请输入验证码'), { target: { value: 'abcd' } });
  }

  it('does not load while closed, submits captcha and clears local login after success', async () => {
    const onClose = vi.fn();
    const view = render(
      <ChangePasswordModal
        open={false}
        onClose={onClose}
        onPasswordChanged={async () => mocks.clear()}
      />,
    );
    expect(mocks.createObjectUrl).not.toHaveBeenCalled();
    view.rerender(
      <ChangePasswordModal open onClose={onClose} onPasswordChanged={async () => mocks.clear()} />,
    );
    await fill();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith('/sys/person/changePassword', {
        method: 'PUT',
        body: { password: 'FixtureOld123!', newPassword: 'FixtureNew456!', checkCode: 'abcd' },
      }),
    );
    await waitFor(() => expect(mocks.clear).toHaveBeenCalledTimes(1));
    expect(mocks.clear).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('refreshes and clears captcha after rejected submission without logging out', async () => {
    mocks.request.mockRejectedValue(new Error('fixture wrong password'));
    render(
      <ChangePasswordModal open onClose={vi.fn()} onPasswordChanged={async () => mocks.clear()} />,
    );
    await fill();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(mocks.createObjectUrl).toHaveBeenCalledTimes(2));
    expect(screen.getByPlaceholderText('请输入验证码')).toHaveValue('');
    expect(mocks.clear).not.toHaveBeenCalled();
  });

  it('revokes a late image after close and obtains a new one on reopening', async () => {
    let resolve: ((url: string) => void) | undefined;
    mocks.createObjectUrl.mockImplementationOnce(
      () =>
        new Promise<string>((done) => {
          resolve = done;
        }),
    );
    const view = render(
      <ChangePasswordModal open onClose={vi.fn()} onPasswordChanged={async () => mocks.clear()} />,
    );
    view.rerender(
      <ChangePasswordModal
        open={false}
        onClose={vi.fn()}
        onPasswordChanged={async () => mocks.clear()}
      />,
    );
    await act(async () => resolve?.('blob:late'));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:late');
    view.rerender(
      <ChangePasswordModal open onClose={vi.fn()} onPasswordChanged={async () => mocks.clear()} />,
    );
    expect(await screen.findByAltText('验证码')).toHaveAttribute('src', 'blob:fixture-captcha');
  });

  it('offers retry after image failure', async () => {
    mocks.createObjectUrl.mockRejectedValueOnce(new Error('fixture network'));
    render(
      <ChangePasswordModal open onClose={vi.fn()} onPasswordChanged={async () => mocks.clear()} />,
    );
    await screen.findByText('加载失败，重试');
    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /刷新验证码/ }));
    await screen.findByAltText('验证码');
  });

  it('clears local authentication when the password changed but server logout is incomplete', async () => {
    mocks.request.mockResolvedValue({ passwordChanged: true, logoutCompleted: false });
    render(
      <ChangePasswordModal open onClose={vi.fn()} onPasswordChanged={async () => mocks.clear()} />,
    );
    await fill();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(mocks.clear).toHaveBeenCalledTimes(1));
    expect(message.warning).toHaveBeenCalled();
    expect(message.error).not.toHaveBeenCalled();
    expect(mocks.createObjectUrl).toHaveBeenCalledTimes(1);
  });

  it('does not offer a password retry when local sign-out fails after a successful change', async () => {
    render(
      <ChangePasswordModal
        open
        onClose={vi.fn()}
        onPasswordChanged={async () => {
          throw new Error('fixture local sign-out failure');
        }}
      />,
    );
    await fill();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(message.warning).toHaveBeenCalled());
    expect(message.error).not.toHaveBeenCalled();
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(mocks.createObjectUrl).toHaveBeenCalledTimes(1);
  });
});
