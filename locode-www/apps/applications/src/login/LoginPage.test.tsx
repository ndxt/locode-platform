import '@testing-library/jest-dom/vitest';
import { act } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('LoginPage', () => {
  beforeEach(() => {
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
    vi.unstubAllGlobals();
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
