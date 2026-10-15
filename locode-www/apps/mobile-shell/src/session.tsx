import { createContext, useCallback, useContext, type ReactNode } from 'react';
import {
  CommonActions,
  useNavigation,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import { logoutSession } from './api';
import {
  clearAutoLoginCredential,
  clearStoredToken,
  loadAutoLoginCredential,
  saveAutoLoginCredential,
  saveStoredToken,
} from './storage';
import { clearRegisteredWebViews } from './webview-clean';
import type { ShellSettings } from './settings';

export interface ShellSessionValue {
  settings: ShellSettings | null;
  token: string | null;
  setSettings: (settings: ShellSettings | null) => void;
  setToken: (token: string | null) => void;
}

const ShellSessionContext = createContext<ShellSessionValue | undefined>(undefined);

export function ShellSessionProvider({
  value,
  children,
}: {
  value: ShellSessionValue;
  children: ReactNode;
}) {
  return <ShellSessionContext.Provider value={value}>{children}</ShellSessionContext.Provider>;
}

export function useShellSession(): ShellSessionValue {
  const value = useContext(ShellSessionContext);
  if (!value) throw new Error('Shell session is unavailable');
  return value;
}

export function useUpdateToken(): (token: string) => Promise<void> {
  const { setToken } = useShellSession();
  return useCallback(
    async (token: string) => {
      setToken(token);
      await saveStoredToken(token);
      const credential = await loadAutoLoginCredential();
      if (credential) await saveAutoLoginCredential({ ...credential, accessToken: token });
    },
    [setToken],
  );
}

export function useSignOut(): () => void {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { settings, token, setToken } = useShellSession();
  return useCallback(() => {
    const apiBaseUrl = settings?.apiBaseUrl;
    const currentToken = token;
    clearRegisteredWebViews();
    void (async () => {
      if (apiBaseUrl && currentToken) {
        try {
          await logoutSession(apiBaseUrl, currentToken);
        } catch {
          // Local credentials are still removed when the server is unreachable.
        }
      }
      await clearStoredToken();
      await clearAutoLoginCredential();
    })();
    setToken(null);
    findRootNavigation(navigation).dispatch(
      CommonActions.reset({ index: 0, routes: [{ name: 'Login' }] }),
    );
  }, [navigation, setToken, settings, token]);
}

function findRootNavigation(
  navigation: NavigationProp<ParamListBase>,
): NavigationProp<ParamListBase> {
  let current = navigation;
  while (current.getParent()) {
    const parent = current.getParent();
    if (!parent) break;
    current = parent;
  }
  return current;
}
