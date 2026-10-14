import {
  createRuntimeAccessHandledError,
  isRuntimeAccessHandledError,
  type GatewayDownloader,
  type GatewayExecutor,
  type RuntimeAccessErrorKind,
  type RuntimeAccessScope,
  type RuntimeRequestInit,
  type RuntimeRequestContext,
} from '@shenbi/engine';
import type { PageSchema } from '@shenbi/schema';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { message } from 'antd';
import { classifyRuntimeAccessError, classifyRuntimeAccessResponse } from './access-error';
import { RuntimeAccessFeedback } from './RuntimeAccessFeedback';
import { accessFeedbackText } from './access-feedback-text';

export interface RuntimeAccessAdapters {
  fetcher: typeof fetch;
  operationFetcher: typeof fetch;
  gatewayExecutor?: GatewayExecutor | undefined;
  gatewayDownloader?: GatewayDownloader | undefined;
  fileLoader?:
    | ((fileId: string, context?: RuntimeRequestContext) => Promise<PageSchema>)
    | undefined;
}

export interface RuntimeAccessBoundaryProps extends Omit<
  RuntimeAccessAdapters,
  'operationFetcher'
> {
  pageName?: string | undefined;
  onBack?: (() => void) | undefined;
  onLogin?: (() => void) | undefined;
  onDenied?: ((kind: RuntimeAccessErrorKind) => void) | undefined;
  children: (adapters: RuntimeAccessAdapters) => ReactNode;
}

export interface RuntimeAccessGuard {
  fetcher: typeof fetch;
  operationFetcher: typeof fetch;
  /** Returns true for handled denial. Ordinary errors remain owned by the caller. */
  reportError: (error: unknown, scope?: RuntimeAccessScope) => boolean;
}

const defaultFetcher: typeof fetch = (...args) => globalThis.fetch(...args);
const defaultGuard: RuntimeAccessGuard = {
  fetcher: defaultFetcher,
  operationFetcher: defaultFetcher,
  reportError: (error) => isRuntimeAccessHandledError(error),
};

const RuntimeAccessGuardContext = createContext<RuntimeAccessGuard>(defaultGuard);

/** FileUpload and other runtime components use the nearest page's guarded transport. */
export function useRuntimeAccessGuard(): RuntimeAccessGuard {
  return useContext(RuntimeAccessGuardContext);
}

/** Page denial replaces the business subtree; operation denial keeps its state and inputs. */
export function RuntimeAccessBoundary({
  pageName,
  fetcher,
  gatewayExecutor,
  gatewayDownloader,
  fileLoader,
  onBack,
  onLogin,
  onDenied,
  children,
}: RuntimeAccessBoundaryProps) {
  const [denied, setDenied] = useState<RuntimeAccessErrorKind>();
  const deniedRef = useRef<RuntimeAccessErrorKind | undefined>(undefined);
  const mountedRef = useRef(true);
  const pageGatewayIdsRef = useRef(new Set<string>());
  const onDeniedRef = useRef(onDenied);
  onDeniedRef.current = onDenied;
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const denyPage = useCallback((kind: RuntimeAccessErrorKind) => {
    if (deniedRef.current === undefined) {
      deniedRef.current = kind;
      if (mountedRef.current) {
        setDenied(kind);
        try {
          onDeniedRef.current?.(kind);
        } catch (error) {
          console.error('[runtime] Access-denial observer failed', error);
        }
      }
    }
    return createRuntimeAccessHandledError(deniedRef.current, undefined, 'page');
  }, []);

  const assertAllowed = useCallback(() => {
    if (deniedRef.current !== undefined) {
      throw createRuntimeAccessHandledError(deniedRef.current, undefined, 'page');
    }
  }, []);

  const handleDenied = useCallback(
    (kind: RuntimeAccessErrorKind, scope: RuntimeAccessScope) => {
      if (deniedRef.current !== undefined) return denyPage(deniedRef.current);
      if (scope === 'page') return denyPage(kind);
      const content = accessFeedbackText(
        kind === 'login' ? 'operationLogin' : 'operationForbidden',
      );
      if (mountedRef.current) {
        message.warning({ key: 'runtime-access-operation', content });
      }
      return createRuntimeAccessHandledError(kind, content, 'operation');
    },
    [denyPage],
  );

  const reportError = useCallback(
    (error: unknown, scope: RuntimeAccessScope = 'operation'): boolean => {
      // Another guarded adapter has already notified the user. Preserve its scope and do not
      // promote an operation or downgrade a page marker while passing through nested runtimes.
      if (isRuntimeAccessHandledError(error)) return true;
      const kind = classifyRuntimeAccessError(error);
      if (!kind) return false;
      handleDenied(kind, scope);
      return true;
    },
    [handleDenied],
  );

  const routeError = useCallback(
    (error: unknown, scope: RuntimeAccessScope): never => {
      assertAllowed();
      if (isRuntimeAccessHandledError(error)) throw error;
      const kind = classifyRuntimeAccessError(error);
      if (kind) throw handleDenied(kind, scope);
      throw error;
    },
    [assertAllowed, handleDenied],
  );

  const fetchWithScope = useCallback(
    async (scope: RuntimeAccessScope, ...args: Parameters<typeof fetch>) => {
      assertAllowed();
      let response: Response;
      try {
        response = await fetcher(...args);
      } catch (error) {
        return routeError(error, scope);
      }
      const kind = await classifyRuntimeAccessResponse(response);
      if (kind) throw handleDenied(kind, scope);
      assertAllowed();
      return response;
    },
    [assertAllowed, handleDenied, fetcher, routeError],
  );

  const guardedFetcher = useCallback<typeof fetch>(
    (...args) => {
      const init = args[1] as RuntimeRequestInit | undefined;
      const scope = init?.runtimeAccessScope ?? 'operation';
      return fetchWithScope(scope, ...args);
    },
    [fetchWithScope],
  );

  const operationFetcher = useCallback<typeof fetch>(
    (...args) => fetchWithScope('operation', ...args),
    [fetchWithScope],
  );

  const guardedGatewayExecutor = useMemo<GatewayExecutor | undefined>(
    () =>
      gatewayExecutor
        ? async (fileId, request) => {
            assertAllowed();
            const mutating = /^(POST|PUT|PATCH|DELETE)$/i.test(request.method);
            const scope: RuntimeAccessScope = request.accessScopeExplicit
              ? (request.accessScope ?? 'operation')
              : mutating
                ? 'operation'
                : pageGatewayIdsRef.current.has(fileId)
                  ? 'page'
                  : (request.accessScope ?? 'operation');
            if (scope === 'page') pageGatewayIdsRef.current.add(fileId);
            let result: Awaited<ReturnType<GatewayExecutor>>;
            try {
              result = await gatewayExecutor(fileId, request);
            } catch (error) {
              return routeError(error, scope);
            }
            if (isRuntimeAccessHandledError(result.error)) throw result.error;
            // LocodeApiClient has already unwrapped a successful envelope. Its data is a
            // business DTO, whose own code/message fields do not identify request failure.
            const kind =
              classifyRuntimeAccessError(result.error) ??
              classifyRuntimeAccessError({
                status: result.status,
                code: (result as { code?: unknown }).code,
              }) ??
              (result.error || result.status >= 400
                ? classifyRuntimeAccessError({ payload: result.data })
                : undefined);
            if (kind) throw handleDenied(kind, scope);
            assertAllowed();
            return result;
          }
        : undefined,
    [assertAllowed, handleDenied, gatewayExecutor, routeError],
  );

  const guardedGatewayDownloader = useMemo<GatewayDownloader | undefined>(
    () =>
      gatewayDownloader
        ? async (fileId, request) => {
            assertAllowed();
            let result: Awaited<ReturnType<GatewayDownloader>>;
            try {
              result = await gatewayDownloader(fileId, request);
            } catch (error) {
              return routeError(error, 'operation');
            }
            const kind = classifyRuntimeAccessError(result);
            if (kind) throw handleDenied(kind, 'operation');
            assertAllowed();
            return result;
          }
        : undefined,
    [assertAllowed, handleDenied, gatewayDownloader, routeError],
  );

  const guardedFileLoader = useMemo<RuntimeAccessAdapters['fileLoader']>(
    () =>
      fileLoader
        ? async (fileId, context) => {
            assertAllowed();
            const scope = context?.accessScope ?? 'operation';
            let result: PageSchema;
            try {
              result = await fileLoader(fileId, context);
            } catch (error) {
              return routeError(error, scope);
            }
            assertAllowed();
            return result;
          }
        : undefined,
    [assertAllowed, fileLoader, routeError],
  );

  const adapters = useMemo<RuntimeAccessAdapters>(
    () => ({
      fetcher: guardedFetcher,
      operationFetcher,
      gatewayExecutor: guardedGatewayExecutor,
      gatewayDownloader: guardedGatewayDownloader,
      fileLoader: guardedFileLoader,
    }),
    [
      guardedFetcher,
      operationFetcher,
      guardedFileLoader,
      guardedGatewayDownloader,
      guardedGatewayExecutor,
    ],
  );
  const guard = useMemo<RuntimeAccessGuard>(
    () => ({ fetcher: guardedFetcher, operationFetcher, reportError }),
    [guardedFetcher, operationFetcher, reportError],
  );

  return (
    <RuntimeAccessGuardContext.Provider value={guard}>
      {denied ? (
        <RuntimeAccessFeedback
          kind={denied}
          pageName={pageName}
          onBack={onBack}
          onLogin={onLogin}
        />
      ) : (
        children(adapters)
      )}
    </RuntimeAccessGuardContext.Provider>
  );
}
