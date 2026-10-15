export type ShellBridgeMessage =
  | { type: 'title'; title: string }
  | { type: 'token'; token: string }
  | { type: 'auth-required' };

export function createBridgeScript(token: string): string {
  const tokenLiteral = JSON.stringify(token).replace(/</g, '\\u003c');
  return `(() => {
    if (window.__LOCODE_NATIVE_SHELL_INSTALLED__) return;
    window.__LOCODE_NATIVE_SHELL_INSTALLED__ = true;
    window.__LOCODE_NATIVE_SHELL__ = true;
    let shellToken = ${tokenLiteral};
    const storageKey = 'locode2_store';
    const post = (message) => {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(message));
      }
    };
    try {
      const raw = localStorage.getItem(storageKey);
      const cache = raw ? JSON.parse(raw) : {};
      const nextCache = cache && typeof cache === 'object' && !Array.isArray(cache) ? cache : {};
      nextCache.accessToken = shellToken;
      localStorage.setItem(storageKey, JSON.stringify(nextCache));
    } catch (error) {
      localStorage.setItem(storageKey, JSON.stringify({ accessToken: shellToken }));
    }
    const originalSetItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (key, value) => {
      originalSetItem(key, value);
      if (key !== storageKey) return;
      try {
        const parsed = JSON.parse(value);
        const nextToken = parsed && typeof parsed.accessToken === 'string' ? parsed.accessToken.trim() : '';
        if (nextToken && nextToken !== shellToken) {
          shellToken = nextToken;
          post({ type: 'token', token: nextToken });
        }
      } catch (error) {}
    };
    window.addEventListener('locode-auth-required', () => post({ type: 'auth-required' }));
    const sendTitle = () => post({ type: 'title', title: document.title || '' });
    const titleDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'title')
      || Object.getOwnPropertyDescriptor(HTMLDocument.prototype, 'title');
    if (titleDescriptor && titleDescriptor.get && titleDescriptor.set) {
      Object.defineProperty(document, 'title', {
        configurable: true,
        get: () => titleDescriptor.get.call(document),
        set: (value) => {
          titleDescriptor.set.call(document, value);
          sendTitle();
        },
      });
    }
    sendTitle();
  })();
  true;`;
}

export function parseBridgeMessage(raw: unknown): ShellBridgeMessage | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  if (value.type === 'auth-required') return { type: 'auth-required' };
  if (value.type === 'title' && typeof value.title === 'string') {
    return { type: 'title', title: value.title };
  }
  if (value.type === 'token' && typeof value.token === 'string' && value.token.trim()) {
    return { type: 'token', token: value.token.trim() };
  }
  return undefined;
}

export const CLEAR_SHELL_STORAGE_SCRIPT =
  "try{localStorage.removeItem('locode2_store');sessionStorage.clear();}catch(error){} true;";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
