export type ShellBridgeMessage =
  | { type: 'title'; title: string }
  | { type: 'token'; token: string }
  | { type: 'navigation'; canGoBack: boolean }
  | { type: 'auth-required' };

export const GO_BACK_SCRIPT = 'window.history.back(); true;';

export type ShellBridgeSafeArea = {
  topInset?: number;
  bottomInset?: number;
};

export function createSafeAreaScript(safeArea?: ShellBridgeSafeArea): string {
  const topPx = Math.max(0, Math.round(safeArea?.topInset ?? 0));
  const bottomPx = Math.max(24, Math.round(safeArea?.bottomInset ?? 24));
  return `try{if(document&&document.documentElement){document.documentElement.style.setProperty('--locode-safe-area-top','${topPx}px');document.documentElement.style.setProperty('--locode-safe-area-bottom','${bottomPx}px');}}catch(error){} true;`;
}

export function createBridgeScript(token: string, safeArea?: ShellBridgeSafeArea): string {
  const tokenLiteral = JSON.stringify(token).replace(/</g, '\\u003c');
  const topPx = Math.max(0, Math.round(safeArea?.topInset ?? 0));
  const bottomPx = Math.max(24, Math.round(safeArea?.bottomInset ?? 24));
  return `(() => {
    try {
      if (document && document.documentElement) {
        document.documentElement.style.setProperty('--locode-safe-area-top', '${topPx}px');
        document.documentElement.style.setProperty('--locode-safe-area-bottom', '${bottomPx}px');
      }
    } catch (error) {}
    if (window.__LOCODE_NATIVE_SHELL_INSTALLED__) return;
    window.__LOCODE_NATIVE_SHELL_INSTALLED__ = true;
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
    let historyDepth = 0;
    const readCanGoBack = () => {
      const state = window.history && window.history.state;
      if (state && typeof state === 'object' && typeof state.idx === 'number') {
        return state.idx > 0;
      }
      return historyDepth > 0;
    };
    const sendNavigation = () => post({ type: 'navigation', canGoBack: readCanGoBack() });
    const originalPushState = window.history.pushState.bind(window.history);
    window.history.pushState = function (...args) {
      const result = originalPushState(...args);
      historyDepth += 1;
      sendNavigation();
      return result;
    };
    const originalReplaceState = window.history.replaceState.bind(window.history);
    window.history.replaceState = function (...args) {
      const result = originalReplaceState(...args);
      sendNavigation();
      return result;
    };
    window.addEventListener('popstate', () => {
      historyDepth = Math.max(0, historyDepth - 1);
      sendNavigation();
    });
    window.addEventListener('hashchange', sendNavigation);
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
    sendNavigation();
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
  if (value.type === 'navigation' && typeof value.canGoBack === 'boolean') {
    return { type: 'navigation', canGoBack: value.canGoBack };
  }
  return undefined;
}

export const CLEAR_SHELL_STORAGE_SCRIPT =
  "try{localStorage.removeItem('locode2_store');sessionStorage.clear();}catch(error){}try{document.cookie='locodeShell=; Max-Age=0; path=/';}catch(error){} true;";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
