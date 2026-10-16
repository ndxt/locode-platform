const SHELL_QUERY = '__locodeShell';
const CACHE_KEY = 'locode2_store';

function readShellCookie(): string {
  const match = document.cookie.match(/(?:^|; )locodeShell=([^;]*)/);
  if (!match?.[1]) return '';
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return '';
  }
}

/** Copies the native shell cookie into the runtime token store, then removes the cookie. */
export function applyNativeShellSession(): boolean {
  const token = readShellCookie();
  if (!token) return false;
  let cache: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      cache = parsed as Record<string, unknown>;
    }
  } catch {
    cache = {};
  }
  cache.accessToken = token;
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  document.cookie = 'locodeShell=; Max-Age=0; path=/';
  return true;
}

/** The shell cookie can land after the document starts. Wait only for shell-opened pages. */
export async function waitForNativeShellSession(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  if (params.get(SHELL_QUERY) !== '1') return;
  if (applyNativeShellSession()) return;
  const deadline = Date.now() + 1500;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (applyNativeShellSession()) return;
  }
}
