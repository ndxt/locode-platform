import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { StompClient } from '@shenbi/im/stomp-client';
import type { BackendRequest } from '@shenbi/im/types';
import { fetchCurrentUser, loginWithAutoCredential, requestJson } from '../api';
import { ShellUiError } from '../i18n';
import { useShellSession, useSignOut, useUpdateToken } from '../session';
import { restoreSession } from '../session-restore';
import { loadAutoLoginCredential } from '../storage';
import { NativeImSession } from './session';
import type { NativeImState } from './model';
import { registerImCleanup } from './lifecycle';
import { resolveFileUrl, fileHeaders } from './model';

interface ImContext {
  session: NativeImSession;
  request: BackendRequest;
  baseUrl: string;
  token: () => string;
}
const AuthenticatedWebSocket = WebSocket as unknown as new (
  url: string,
  protocols: string[],
  options: { headers: Record<string, string> },
) => WebSocket;
const Context = createContext<ImContext | null>(null);
export function NativeImProvider({ children }: { children: ReactNode }) {
  const { settings, token } = useShellSession();
  const updateToken = useUpdateToken();
  const signOut = useSignOut();
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const callbacks = useRef({ updateToken, signOut });
  callbacks.current = { updateToken, signOut };
  const baseUrl = settings?.apiBaseUrl || '';
  const applicationId = settings?.applicationId || '';
  const authenticated = Boolean(token);
  const createValue = useCallback((): ImContext => {
    const abort = new AbortController();
    let restoring: Promise<boolean> | undefined;
    const restore = () =>
      (restoring ??= (async () => {
        const result = await restoreSession({
          credential: await loadAutoLoginCredential(),
          currentUser: (next) => fetchCurrentUser(baseUrl, next),
          autoLogin: (credential) => loginWithAutoCredential(baseUrl, credential),
        });
        if (abort.signal.aborted) return false;
        if (!result) {
          callbacks.current.signOut();
          return false;
        }
        tokenRef.current = result.token;
        await callbacks.current.updateToken(result.token);
        return true;
      })().finally(() => {
        restoring = undefined;
      }));
    const request: BackendRequest = async <T,>(
      path: string,
      options?: Parameters<BackendRequest>[1],
    ) => {
      const perform = async () => {
        const before = tokenRef.current;
        const result = await requestJson(baseUrl, path, {
          ...options,
          token: before || undefined,
          signal: abort.signal,
        });
        if (abort.signal.aborted)
          throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
        if (result.token && before === tokenRef.current && result.token !== before) {
          tokenRef.current = result.token;
          await callbacks.current.updateToken(result.token);
        }
        return result.data as T;
      };
      try {
        return await perform();
      } catch (error) {
        if (abort.signal.aborted) throw error;
        if (error instanceof ShellUiError && error.authRequired && (await restore())) {
          // A recovered session may retry reads, but never replay a write.
          if (!options?.method || options.method.toUpperCase() === 'GET') return await perform();
        }
        throw error;
      }
    };
    const endpoint = baseUrl.replace(/\/$/, '').replace(/^http/, 'ws') + '/ws/websocket';
    const session = new NativeImSession({
      request,
      applicationId,
      disposeRequest: () => abort.abort(),
      createSocket: () =>
        new StompClient({
          forceBinaryWSFrames: true,
          appendMissingNULLonIncoming: true,
          tokenProvider: () => tokenRef.current || undefined,
          endpoint,
          webSocketFactory: (current) =>
            new AuthenticatedWebSocket(endpoint, ['v12.stomp', 'v11.stomp'], {
              headers: current ? { 'x-auth-token': current } : {},
            }),
        }),
    });
    return { session, request, baseUrl, token: () => tokenRef.current || '' };
  }, [applicationId, authenticated, baseUrl]);
  const [value, setValue] = useState<ImContext | null>(null);
  useEffect(() => {
    const next = createValue();
    setValue(next);
    const removeCleanup = registerImCleanup(() => next.session.dispose());
    next.session.setForeground(AppState.currentState === 'active');
    if (authenticated) void next.session.start();
    const subscription = AppState.addEventListener('change', (state) =>
      next.session.setForeground(state === 'active'),
    );
    return () => {
      removeCleanup();
      subscription.remove();
      next.session.dispose();
    };
  }, [authenticated, createValue]);
  const previousToken = useRef(token);
  useEffect(() => {
    if (previousToken.current && token && previousToken.current !== token)
      value?.session.reconnect();
    previousToken.current = token;
  }, [token, value]);
  return value ? <Context.Provider value={value}>{children}</Context.Provider> : null;
}
export function useNativeIm() {
  const context = useNativeImContext();
  const state = useSyncExternalStore(context.session.subscribe, context.session.getSnapshot);
  return { ...context, state };
}
export function useNativeImContext() {
  const context = useContext(Context);
  if (!context) throw new Error('Native IM session is unavailable');
  return context;
}
export function useNativeImSelector<T>(selector: (state: NativeImState) => T) {
  const { session } = useNativeImContext();
  return useSyncExternalStore(session.subscribe, () => selector(session.getSnapshot()));
}
export function useChatFile(input: string, fileId?: string) {
  const { baseUrl, token } = useNativeIm();
  const uri = resolveFileUrl(baseUrl, input, fileId);
  return { uri, headers: fileHeaders(baseUrl, uri, token()) };
}
