import {
  LOCODE_AUTO_LOGIN_KEY,
  LOCODE_CACHE_KEY,
  LocodeApiClient,
  getLocodeAutoLoginCredential,
} from '../../locode-shell/src/locode/client';
import {
  hasRestorableLocodeSession,
  logoutLocodeSession,
  persistAuthenticatedSession,
  readLocodeSession,
  resolveLocodeUserAvatarUrl,
} from '../../locode-shell/src/locode/session';

export interface DocumentUser {
  displayName: string;
  loginName: string;
  userCode?: string;
  avatarUrl?: string;
}

export function watchDocumentUser(onChange: (user: DocumentUser | null) => void) {
  const client = new LocodeApiClient();
  let current: AbortController | undefined;
  let stopped = false;
  let loggingOut = false;
  const refresh = async () => {
    if (current || stopped || loggingOut) return;
    if (!hasRestorableLocodeSession(null)) {
      onChange(null);
      return;
    }
    const request = new AbortController();
    current = request;
    try {
      const session = await readLocodeSession(client, request.signal);
      if (request.signal.aborted) return;
      if (!session || Object.keys(session.user.raw).length === 0) {
        onChange(null);
        return;
      }
      // Auto-login rotates the saved credential. Keep it available for the next IDE visit.
      if (
        session.loginInfo.accessToken &&
        session.loginInfo.accessToken !== getLocodeAutoLoginCredential()?.accessToken
      ) {
        persistAuthenticatedSession(session.user, session.loginInfo);
      }
      const avatarUrl = resolveLocodeUserAvatarUrl(session.user);
      onChange({
        displayName: session.user.displayName,
        loginName: session.user.loginName,
        ...(session.user.userCode ? { userCode: session.user.userCode } : {}),
        ...(avatarUrl ? { avatarUrl } : {}),
      });
    } catch {
      if (!request.signal.aborted) onChange(null);
    } finally {
      if (current === request) current = undefined;
    }
  };
  const storageChanged = (event: StorageEvent) => {
    if (event.key !== null && event.key !== LOCODE_CACHE_KEY && event.key !== LOCODE_AUTO_LOGIN_KEY)
      return;
    current?.abort();
    current = undefined;
    void refresh();
  };
  window.addEventListener('storage', storageChanged);
  window.addEventListener('focus', refresh);
  window.addEventListener('pageshow', refresh);
  void refresh();
  return {
    stop() {
      stopped = true;
      current?.abort();
      window.removeEventListener('storage', storageChanged);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    },
    async logout() {
      if (loggingOut || stopped) return;
      loggingOut = true;
      current?.abort();
      try {
        await logoutLocodeSession(client);
      } catch {
        // A failed or expired server session still signs out of this browser.
      } finally {
        loggingOut = false;
        if (!stopped) onChange(null);
      }
    },
  };
}
