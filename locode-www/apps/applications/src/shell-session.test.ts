import { afterEach, expect, it, vi } from 'vitest';
import { waitForNativeShellSession } from './shell-session';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem('locode2_store');
  document.cookie = 'locodeShell=; Max-Age=0; path=/';
});

it.each([
  ['Mozilla/5.0 Mobile LocodeMobileShell', true],
  ['Mozilla/5.0 Mobile', false],
])(
  'opens the same preview URL in %s and consumes the native session only in its WebView',
  async (userAgent, native) => {
    vi.stubGlobal('navigator', { userAgent });
    window.history.replaceState(
      null,
      '',
      '/applications/example/page/orders?view=standalone&__locodePreview=draft',
    );
    document.cookie = 'locodeShell=test-session; path=/';
    await waitForNativeShellSession();
    expect(JSON.parse(localStorage.getItem('locode2_store') ?? '{}').accessToken).toBe(
      native ? 'test-session' : undefined,
    );
  },
);
