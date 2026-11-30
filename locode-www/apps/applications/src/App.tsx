import { buildRuntimePath } from '../../application-runtime-path';
import { isNativeShellRuntime } from './shell-session';
import {
  ApplicationPageHostProvider,
  type ApplicationLoginValues,
  type ApplicationLoginState,
} from '@shenbi/locode-runtime-components';
import { PlatformApplicationPage } from './runtime/application_pages/PlatformApplicationPage';
import { builtinLoginPages } from './builtin_pages/registry';
import {
  readApplicationPageReference,
  readApplicationWorkspaceConfiguration,
  DEFAULT_LOGIN_PAGE_REFERENCE,
  DEFAULT_FRAMEWORK_PAGE_REFERENCE,
  type ApplicationPageReference,
} from '@shenbi/schema';
import { applicationsText } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { readApplicationImConfig } from '@shenbi/im/config';
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button, Layout, Result, Space, Spin } from 'antd';
import {
  useLocation,
  useNavigate,
  useNavigationType,
  type NavigateFunction,
} from 'react-router-dom';
import {
  compileAssistantPageActions,
  decodePageParameterValues,
  type PageSchema,
} from '@shenbi/schema';
import type { LocodeShellContext } from '../../locode-shell/src/locode/context';
import { LocodeAuthUnavailable } from '../../locode-shell/src/locode/LocodeAuthUnavailable';
import {
  filterLoginLdapDirectories,
  normalizeLdapDirectories,
  resolveLocodeUserAvatarUrl,
  useLocodeAuth,
} from '../../locode-shell/src/locode/auth';
import { LocodeApiClient, setAccessToken } from '../../locode-shell/src/locode/client';
import {
  createLocodeAuthorizedFetch,
  createLocodeGatewayDownloader,
  createLocodeGatewayExecutor,
  loadLocodeRuntimeApplication,
  loadLocodeRuntimePageDraftDetail,
  loadLocodeRuntimePageDetail,
  type LocodeRuntimePageDetail,
} from '../../locode-shell/src/locode/runtime-api';
import type { LocodeApplicationDetail } from '../../locode-shell/src/locode/store';
import { ApplicationHeader } from './builtin_pages/shared/ApplicationChrome';
import { ApplicationRuntimeLayout } from './runtime/application_pages/ApplicationRuntimeLayout';
import {
  findFirstApplicationMenuPageId,
  loadApplicationMenuModules,
} from './runtime/application_pages/application-menu';
import { type LoginDirectoryOption } from './builtin_pages/login/default';
import { resolveCapabilityTenant, useCapabilityStore } from './runtime/agent/use-capability-store';
import { RuntimePageView } from './runtime/RuntimePageView';
import { WorkspaceReactPage } from './runtime/workspace/WorkspaceReactPage';
import { changedWorkspaceAuthIdentity } from '../../locode-shell/src/locode/auth-identity';
import { RuntimeAccessBoundary } from './runtime/access-feedback/RuntimeAccessBoundary';
import { RuntimeAccessFeedback } from './runtime/access-feedback/RuntimeAccessFeedback';
import { classifyRuntimeAccessError } from './runtime/access-feedback/access-error';
import {
  buildRuntimePageSearch,
  isRuntimeDraftPreviewSearch,
  readRuntimePageQuery,
  runtimePageEntryQuery,
} from './runtime/runtime-router';
import {
  matchRuntimeEntryPath,
  readRuntimeApplicationId,
  relativeRuntimePath,
  runtimePublicBase,
  type RuntimeEntryPath,
} from './runtime/entry-path';
import { ApplicationSwaggerPage } from './swagger/ApplicationSwaggerPage';
import { returnToIssue } from './issues/issue-integration';

interface RuntimeRouteContext extends RuntimeEntryPath {
  docId?: string;
  draftPreview?: boolean;
  directPageRoute?: boolean;
}

interface PageLoadState {
  reloadVersion?: number;
  routeIdentity?: string;
  loading: boolean;
  page?: PageSchema;
  pageDetail?: LocodeRuntimePageDetail;
  /** 目标页 surface。失败时没有 schema，仍要靠它决定是否套 PC 应用框架。 */
  surface?: PageSchema['surface'];
  application?: LocodeApplicationDetail;
  pageId?: string;
  applicationId?: string;
  topUnit?: string;
  pageParams?: Record<string, string>;
  draftPreview?: boolean;
  emptyEntry?: boolean;
  error?: string;
  errorKind?: 'definition' | 'draft' | 'permission' | 'login' | 'load';
}

function supportedAssistantDigest(state: PageLoadState) {
  const { page, pageDetail } = state;
  const digest = pageDetail?.raw?.definitionDigest;
  if (
    state.draftPreview ||
    !page?.assistantActions ||
    pageDetail?.surface === 'mobile' ||
    pageDetail?.reactPageSource !== undefined ||
    typeof digest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(digest)
  )
    return;
  try {
    compileAssistantPageActions(page);
    return digest;
  } catch {
    return undefined;
  }
}

interface ApplicationPreloadState {
  loading: boolean;
  applicationId?: string;
  application?: LocodeApplicationDetail;
  error?: string;
  failure?: unknown;
}

/** 未登录时按应用所属租户拉取的企业登录目录（/sys/user-directory/list/{topUnit}?canLogin=true） */
interface TenantLoginDirectoriesState {
  topUnit: string;
  status: 'loading' | 'loaded';
  directories: LoginDirectoryOption[];
}

interface MobilePageCacheEntry {
  routeIdentity: string;
  directPageRoute: boolean;
  page: PageSchema;
  pageDetail?: LocodeRuntimePageDetail;
  application?: LocodeApplicationDetail;
  pageId?: string;
  applicationId?: string;
  topUnit?: string;
  pageParams?: Record<string, string>;
  draftPreview?: boolean;
}

interface MobileRouteTransitionState {
  fromRouteIdentity: string;
  toRouteIdentity: string;
  direction: Exclude<MobileRouteTransitionDirection, 'none'>;
}

interface MobileRouteResultEntry {
  version: number;
  result: unknown;
}

const DEFAULT_DOCUMENT_TITLE = () => applicationsText('runtimeTitle');
const EMPTY_TENANT_LOGIN_DIRECTORIES: readonly LoginDirectoryOption[] = [];
const MOBILE_ROUTE_CACHE_LIMIT = 6;
const DocumentsShell = lazy(async () => {
  const module = await import('@shenbi/editor-plugin-documents');
  return { default: module.DocumentsShell };
});
const ReactPageRuntimeView = lazy(async () => {
  const module = await import('@shenbi/editor-plugin-react-page/runtime');
  return { default: module.ReactPageRuntimeView };
});
type MobileRouteTransitionDirection = 'none' | 'forward' | 'back';
type MobileRouteTransitionPhase = 'none' | 'enter' | 'exit';

function RuntimeSpin({ description }: { description: string }) {
  useCurrentLocale();
  return (
    <Spin className="runtime-spin" size="large" spinning description={description}>
      <div className="runtime-spin-container" />
    </Spin>
  );
}

function RuntimeErrorResult({
  message,
  kind,
  onLogin,
}: {
  message?: string | undefined;
  kind?: PageLoadState['errorKind'];
  onLogin?: (() => void) | undefined;
}) {
  useCurrentLocale();
  const navigate = useNavigate();
  if (kind === 'permission' || kind === 'login') {
    return (
      <RuntimeAccessFeedback
        kind={kind === 'login' ? 'login' : 'forbidden'}
        onBack={() => navigate(-1)}
        onLogin={onLogin}
      />
    );
  }
  const title =
    kind === 'definition'
      ? applicationsText('pageDoesNotExistOrHasNot')
      : kind === 'draft'
        ? applicationsText('pageDraftDoesNotExistOrHas')
        : applicationsText('pageFailedToLoad');
  return (
    <Result
      status={kind === 'definition' || kind === 'draft' ? '404' : '500'}
      title={title}
      subTitle={
        message === title
          ? applicationsText('contactTheApplicationAdministratorToCheckThe')
          : (message ?? applicationsText('pleaseTryAgainLater'))
      }
    />
  );
}

export function parseRuntimeRouteContext(
  search: string,
  pathname: string,
): RuntimeRouteContext | undefined {
  const route = matchRuntimeEntryPath(pathname);
  if (!route) return undefined;
  const params = new URLSearchParams(search);
  const docId = params.get('docId')?.trim();
  return {
    ...route,
    ...(route.pageId && params.get('view') === 'standalone' ? { directPageRoute: true } : {}),
    ...(docId ? { docId } : {}),
    ...(isRuntimeDraftPreviewSearch(search) ? { draftPreview: true } : {}),
  };
}

// Consume the fragment before creating browser history so credentials never enter workspace tabs.
export function consumeRuntimeAuthHandoff(): void {
  const { hash, pathname, search } = window.location;
  const params = new URLSearchParams(hash.slice(1));
  if (!params.has('token')) return;
  const token = params.get('token')?.trim();
  const routePath = relativeRuntimePath(pathname, runtimePublicBase());
  window.history.replaceState(window.history.state, '', pathname + search);
  if (token && matchRuntimeEntryPath(routePath)) setAccessToken(token);
}

const documentsApiClient = new LocodeApiClient();

function toLocodeShellContext(routeContext: RuntimeRouteContext): LocodeShellContext {
  return {
    source: 'locode',
    projectId: routeContext.applicationId,
    applicationId: routeContext.applicationId,
  };
}

function extractErrorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : applicationsText('pageFailedToLoad');
}

function firstString(
  record: Record<string, unknown> | undefined,
  keys: string[],
): string | undefined {
  if (!record) {
    return undefined;
  }
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function getApplicationEntryPageId(application: LocodeApplicationDetail): string | undefined {
  return firstString(application.appSetUp, ['pageCode']);
}

function replaceApplicationEntryUrl(
  pageId: string,
  applicationId: string,
  search: string,
  navigate: NavigateFunction,
): void {
  navigate(
    {
      pathname: buildRuntimePath('', applicationId, 'page', pageId),
      search: buildRuntimePageSearch(search),
      hash: '',
    },
    { replace: true },
  );
}

function buildRuntimeRouteIdentity(
  routeContext: Partial<RuntimeRouteContext>,
  entryQuery: string,
): string {
  return [
    routeContext.directPageRoute ? 'direct' : 'app',
    routeContext.draftPreview ? 'draft' : 'definition',
    routeContext.applicationId ?? '',
    routeContext.pageId ?? '',
    entryQuery,
  ].join(':');
}

function getMobileRouteTransitionClassName(
  surface: unknown,
  direction: MobileRouteTransitionDirection,
  phase: MobileRouteTransitionPhase,
): string {
  if (surface !== 'mobile' || direction === 'none' || phase === 'none') {
    return '';
  }
  if (
    (direction === 'forward' && phase !== 'enter') ||
    (direction === 'back' && phase !== 'exit')
  ) {
    return '';
  }
  return [
    'runtime-mobile-route-page',
    `runtime-mobile-route-${phase}`,
    `runtime-mobile-route-${phase}-${direction}`,
  ].join(' ');
}

function defaultUnconfiguredPageReference(
  value: unknown,
  fallback: ApplicationPageReference,
): unknown {
  return value == null || value === '' ? fallback : value;
}

function RuntimeNotFound({ applicationId }: { applicationId?: string | undefined }) {
  const scope = applicationId ? encodeURIComponent(applicationId) + '/' : '';
  const url = new URL(runtimePublicBase() + scope + '404.html', window.location.origin);
  return <meta httpEquiv="refresh" content={`0;url=${url.href}`} />;
}

export function App() {
  const location = useLocation();
  const routeContext = useMemo(
    () => parseRuntimeRouteContext(location.search, location.pathname),
    [location.pathname, location.search],
  );
  if (!routeContext) {
    return (
      <RuntimeNotFound
        applicationId={readRuntimeApplicationId(new URL(window.location.href), runtimePublicBase())}
      />
    );
  }
  return <RuntimeApplication key={routeContext.applicationId} routeContext={routeContext} />;
}

function RuntimeApplication({ routeContext }: { routeContext: RuntimeRouteContext }) {
  const locale = useCurrentLocale();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const directPageRoute = routeContext.directPageRoute === true;
  const documentsRoute = routeContext.documentsRoute === true;

  const runtimePageParams = useMemo(() => readRuntimePageQuery(location.search), [location.search]);
  const entryQuery = runtimePageEntryQuery(location);
  const applicationEntrySearch = routeContext.pageId ? '' : location.search;
  const emptyWorkspaceEntry = Boolean(location.state?.__workspaceEmpty);
  const locodeContext = useMemo(
    () => toLocodeShellContext(routeContext),
    [routeContext.applicationId],
  );
  const routeIdentity = buildRuntimeRouteIdentity(routeContext, entryQuery);
  const previousRouteIdentityRef = useRef<string | undefined>(undefined);
  const [mobileRouteTransitionDirection, setMobileRouteTransitionDirection] =
    useState<MobileRouteTransitionDirection>('none');
  const [mobileRouteTransition, setMobileRouteTransition] = useState<
    MobileRouteTransitionState | undefined
  >();

  useEffect(() => {
    const previousRouteIdentity = previousRouteIdentityRef.current;
    let nextDirection: MobileRouteTransitionDirection = 'none';
    if (previousRouteIdentity && previousRouteIdentity !== routeIdentity && routeContext.pageId) {
      if (navigationType === 'POP') {
        nextDirection = 'back';
      } else if (navigationType === 'PUSH') {
        nextDirection = 'forward';
      }
    }
    previousRouteIdentityRef.current = routeIdentity;
    setMobileRouteTransitionDirection(nextDirection);
    if (previousRouteIdentity && nextDirection !== 'none') {
      setMobileRouteTransition({
        fromRouteIdentity: previousRouteIdentity,
        toRouteIdentity: routeIdentity,
        direction: nextDirection,
      });
    } else {
      setMobileRouteTransition(undefined);
    }
  }, [navigationType, routeContext.pageId, routeIdentity]);

  const clearMobileRouteTransition = useCallback(() => {
    setMobileRouteTransition(undefined);
    setMobileRouteTransitionDirection('none');
  }, []);

  const [loginRequired, setLoginRequired] = useState(false);
  // The documents reader resolves its own application and permissions.
  const skipApplicationPreload = documentsRoute && !loginRequired;
  const [applicationPreload, setApplicationPreload] = useState<ApplicationPreloadState>({
    loading: !skipApplicationPreload,
  });
  const [sessionRevision, setSessionRevision] = useState(0);
  const [workspaceReloadVersion, setWorkspaceReloadVersion] = useState(0);
  const reloadWorkspacePage = useCallback(
    () => setWorkspaceReloadVersion((value) => value + 1),
    [],
  );
  const auth = useLocodeAuth(locodeContext, {
    listenUnauthorized: false,
    loadDirectories: false,
    enabled:
      skipApplicationPreload ||
      (applicationPreload.applicationId === routeContext.applicationId &&
        !applicationPreload.loading),
  });
  const authRef = useRef(auth);
  authRef.current = auth;
  useEffect(() => {
    let generation = 0;
    let mounted = true;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'locode2_store' && event.key !== null) return;
      if (event.key !== null && !changedWorkspaceAuthIdentity(event.oldValue, event.newValue))
        return;
      const current = ++generation;
      setLoginRequired(true);
      setSessionRevision((value) => value + 1);
      void authRef.current
        .refreshSession()
        .then((restored) => {
          if (mounted && current === generation) setLoginRequired(!restored);
        })
        .catch(() => {
          /* The normal sign-in surface remains available. */
        });
    };
    window.addEventListener('storage', onStorage);
    return () => {
      mounted = false;
      generation++;
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const unauthorizedRecoveryRef = useRef(new Set<string>());
  const recoveringRef = useRef(false);
  const loginRequiredRef = useRef(loginRequired);
  loginRequiredRef.current = loginRequired;
  useLayoutEffect(() => {
    const handleUnauthorized = (event: Event) => {
      const key = (event as CustomEvent<{ requestKey?: string }>).detail?.requestKey ?? 'runtime';
      if (loginRequiredRef.current) return;
      if (recoveringRef.current) {
        unauthorizedRecoveryRef.current.add(key);
        return;
      }
      if (
        unauthorizedRecoveryRef.current.has(key) ||
        authRef.current.state.status !== 'authenticated'
      ) {
        setLoginRequired(true);
        return;
      }
      recoveringRef.current = true;
      unauthorizedRecoveryRef.current.add(key);
      void authRef.current.refreshSession().then((restored) => {
        recoveringRef.current = false;
        if (restored) setSessionRevision((value) => value + 1);
        else setLoginRequired(true);
      });
    };
    const handleRequestSucceeded = (event: Event) => {
      const key = (event as CustomEvent<{ requestKey?: string }>).detail?.requestKey;
      if (key) unauthorizedRecoveryRef.current.delete(key);
    };
    window.addEventListener('locode-auth-required', handleUnauthorized);
    window.addEventListener('locode-request-succeeded', handleRequestSucceeded);
    return () => {
      window.removeEventListener('locode-auth-required', handleUnauthorized);
      window.removeEventListener('locode-request-succeeded', handleRequestSucceeded);
    };
  }, []);
  const requestLogin = useCallback(() => setLoginRequired(true), []);
  const logout = useCallback(
    async (localOnly = false) => {
      setLoginRequired(false);
      unauthorizedRecoveryRef.current.clear();
      await auth.logout({ localOnly: localOnly === true });
      setSessionRevision((value) => value + 1);
    },
    [auth.logout],
  );
  const [loginState, setLoginState] = useState<
    Pick<ApplicationLoginState, 'submitting' | 'error' | 'captchaUrl'>
  >({ submitting: false });
  const onRefreshCaptcha = useCallback(async () => {
    if (!auth.captchaEnabled || auth.loginConfigLoading) return '';
    const captchaUrl = await auth.loadCaptcha();
    setLoginState((state) => ({ ...state, captchaUrl }));
    return captchaUrl;
  }, [auth.captchaEnabled, auth.loginConfigLoading, auth.loadCaptcha]);
  const onApplicationLogin = useCallback(
    async (values: ApplicationLoginValues) => {
      setLoginState((state) => ({ ...state, submitting: true, error: undefined }));
      try {
        const loggedIn = await auth.login(values);
        if (!loggedIn) throw new Error(applicationsText('signInFailedCheckYourAccountAnd'));
        unauthorizedRecoveryRef.current.clear();
        setLoginRequired(false);
        setSessionRevision((value) => value + 1);
      } catch (error) {
        setLoginState((state) => ({ ...state, error: extractErrorMessage(error) }));
        void onRefreshCaptcha().catch(() => undefined);
        throw error;
      } finally {
        setLoginState((state) => ({ ...state, submitting: false }));
      }
    },
    [auth.login, onRefreshCaptcha],
  );
  const loginDirectoriesClient = useMemo(() => new LocodeApiClient(), []);
  const [tenantLoginDirectories, setTenantLoginDirectories] = useState<
    TenantLoginDirectoriesState | undefined
  >(undefined);
  const runtimeFetch = useMemo(() => createLocodeAuthorizedFetch(), []);
  const loginFetch = useMemo(
    () => createLocodeAuthorizedFetch(undefined, { unauthorizedMode: 'throw' }),
    [],
  );
  const loginClient = useMemo(() => new LocodeApiClient(undefined, 'throw'), []);
  const runtimePageCacheRef = useRef(new Map<string, Promise<PageSchema>>());
  const [loadState, setLoadState] = useState<PageLoadState>({ loading: false });
  const applicationId = routeContext.applicationId;
  const gatewayScope = useMemo(() => ({ applicationId, kind: 'legacy' as const }), [applicationId]);
  const gatewayExecutorFor = useMemo(() => {
    const published = createLocodeGatewayExecutor(undefined, gatewayScope);
    const draft = createLocodeGatewayExecutor(undefined, gatewayScope, true);
    return (draftPreview?: boolean) => (draftPreview ? draft : published);
  }, [gatewayScope]);
  const gatewayDownloader = useMemo(
    () => createLocodeGatewayDownloader(undefined, gatewayScope),
    [gatewayScope],
  );
  useEffect(() => {
    runtimePageCacheRef.current = new Map();
  }, [
    routeContext.applicationId,
    routeContext.draftPreview,
    auth.state.user?.userCode,
    sessionRevision,
  ]);
  const [mobilePageCacheEntries, setMobilePageCacheEntries] = useState<MobilePageCacheEntry[]>([]);
  const mobilePageCacheEntriesRef = useRef<MobilePageCacheEntry[]>([]);
  useLayoutEffect(() => {
    runtimePageCacheRef.current.clear();
    mobilePageCacheEntriesRef.current = [];
    setMobilePageCacheEntries([]);
    setLoadState({ loading: true });
  }, [auth.state.user?.userCode, sessionRevision]);
  const mobileRouteResultsRef = useRef(new Map<string, MobileRouteResultEntry>());
  const mobileRouteResultVersionRef = useRef(0);
  const [, setMobileRouteResultTick] = useState(0);
  const applicationTopUnit = resolveCapabilityTenant(applicationId, applicationPreload.application);
  const capabilityStore = useCapabilityStore(
    auth.state.status === 'authenticated' ? auth.state.user : undefined,
    applicationTopUnit,
    applicationId,
    runtimeFetch,
  );
  const runtimeShellApplicationName =
    loadState.application?.appName ?? applicationPreload.application?.appName;
  const runtimeShellLogoFileId =
    loadState.application?.logoFileId ?? applicationPreload.application?.logoFileId;
  const imApplication =
    !directPageRoute &&
    !documentsRoute &&
    applicationPreload.applicationId === routeContext.applicationId &&
    !applicationPreload.loading
      ? applicationPreload.application
      : undefined;
  const imConfig = readApplicationImConfig(imApplication?.appSetUp);
  const runtimeShellPageId = loadState.pageId ?? routeContext.pageId;
  const [currentMenuName, setCurrentMenuName] = useState<string>();
  const handleCurrentMenuNameChange = useCallback((menuName: string | undefined) => {
    setCurrentMenuName(menuName);
  }, []);
  const loadRuntimePageDetailForRoute = useCallback(
    (pageId: string, applicationId = routeContext.applicationId) =>
      routeContext.draftPreview
        ? loadLocodeRuntimePageDraftDetail(pageId, undefined, { applicationId })
        : loadLocodeRuntimePageDetail(pageId, undefined, { applicationId, kind: 'resource' }),
    [routeContext.draftPreview, routeContext.applicationId],
  );
  const fileLoader = useCallback(
    async (fileId: string): Promise<PageSchema> => {
      const normalizedFileId = fileId.trim();
      if (!normalizedFileId) {
        throw new Error(applicationsText('pageFileIDIsMissing'));
      }
      const framework = readApplicationPageReference(
        applicationPreload.application?.appSetUp?.frameworkPage,
      );
      if (
        !directPageRoute &&
        framework?.source === 'platform' &&
        framework.id === normalizedFileId
      ) {
        throw new Error(applicationsText('applicationFrameworkRecursiveTarget'));
      }
      if (
        normalizedFileId === loadState.pageId &&
        loadState.page &&
        Boolean(loadState.draftPreview) === Boolean(routeContext.draftPreview)
      ) {
        return loadState.page;
      }
      const cacheKey = `${applicationId}:${routeContext.draftPreview ? 'draft' : 'definition'}:${normalizedFileId}`;
      const cached = runtimePageCacheRef.current.get(cacheKey);
      if (cached) {
        return cached;
      }
      const cache = runtimePageCacheRef.current;
      while (cache.size >= 64) cache.delete(cache.keys().next().value!);
      const loading = loadRuntimePageDetailForRoute(normalizedFileId, applicationId)
        .then((detail) => {
          if (runtimePageCacheRef.current === cache && cache.get(cacheKey) === loading) {
            const canonicalKey = `${applicationId}:${routeContext.draftPreview ? 'draft' : 'definition'}:${detail.pageId ?? normalizedFileId}`;
            if (!cache.has(canonicalKey) && cache.size >= 64)
              cache.delete(cache.keys().next().value!);
            cache.set(canonicalKey, loading);
          }
          return detail.schema;
        })
        .catch((error) => {
          if (cache.get(cacheKey) === loading) cache.delete(cacheKey);
          throw error;
        });
      runtimePageCacheRef.current.set(cacheKey, loading);
      return loading;
    },
    [
      loadRuntimePageDetailForRoute,
      loadState.page,
      loadState.pageId,
      routeContext.draftPreview,
      applicationId,
      directPageRoute,
      applicationPreload.application?.appSetUp?.frameworkPage,
    ],
  );

  useEffect(() => {
    if (skipApplicationPreload) {
      setApplicationPreload({ loading: false });
      return;
    }

    let cancelled = false;
    const applicationId = routeContext.applicationId;
    setApplicationPreload((previous) => ({
      loading: true,
      ...(previous.applicationId === applicationId && previous.application
        ? { application: previous.application }
        : {}),
      applicationId,
    }));

    void loadLocodeRuntimeApplication(applicationId)
      .then((application) => {
        if (!cancelled) {
          setApplicationPreload({
            loading: false,
            applicationId,
            application,
          });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setApplicationPreload({
            loading: false,
            applicationId,
            error: extractErrorMessage(error),
            failure: error,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    skipApplicationPreload,
    routeContext.applicationId,
    auth.state.user?.userCode,
    sessionRevision,
  ]);

  // 未登录时按应用所属租户拉取企业登录目录，替代全局 LDAP 目录列表
  useEffect(() => {
    const topUnit = loginRequired ? applicationTopUnit : undefined;
    if (!topUnit) {
      setTenantLoginDirectories(undefined);
      return;
    }

    let cancelled = false;
    setTenantLoginDirectories({ topUnit, status: 'loading', directories: [] });
    loginDirectoriesClient
      .request<unknown>(`/sys/user-directory/list/${encodeURIComponent(topUnit)}`, {
        query: { canLogin: 'true' },
      })
      .then((payload) => {
        if (cancelled) {
          return;
        }
        const directories = filterLoginLdapDirectories(normalizeLdapDirectories(payload)).map(
          (item) => ({ directoryId: item.directoryId, directoryName: item.directoryName }),
        );
        setTenantLoginDirectories({ topUnit, status: 'loaded', directories });
      })
      .catch(() => {
        if (!cancelled) {
          setTenantLoginDirectories({ topUnit, status: 'loaded', directories: [] });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [applicationTopUnit, loginRequired, loginDirectoriesClient]);

  useEffect(() => {
    if (routeContext.swaggerRoute) {
      document.title = applicationsText('apiDocumentTitle', {
        value0: runtimeShellApplicationName ?? routeContext.applicationId,
      });
      return;
    }
    if (directPageRoute && loadState.page?.name) {
      document.title = loadState.page.name;
      return;
    }
    if (documentsRoute) {
      document.title = applicationsText('helpDocumentTitle', {
        value0: runtimeShellApplicationName ?? routeContext.applicationId,
      });
      return;
    }
    document.title = currentMenuName
      ? `${runtimeShellApplicationName ?? DEFAULT_DOCUMENT_TITLE()} - ${currentMenuName}`
      : (runtimeShellApplicationName ?? DEFAULT_DOCUMENT_TITLE());
  }, [
    locale,
    currentMenuName,
    directPageRoute,
    documentsRoute,
    loadState.page?.name,
    routeContext.applicationId,
    routeContext.swaggerRoute,
    runtimeShellApplicationName,
  ]);

  useEffect(() => {
    if (auth.state.status === 'checking' || auth.state.status === 'unavailable' || loginRequired) {
      return;
    }
    if (applicationPreload.loading) return;
    if (routeContext.swaggerRoute || documentsRoute) {
      setLoadState({ loading: false });
      return;
    }

    let cancelled = false;
    setLoadState((previous) => {
      const isSameApplication = previous.applicationId === routeContext.applicationId;
      const isSamePreviewSource =
        Boolean(previous.draftPreview) === Boolean(routeContext.draftPreview);
      const shouldKeepPreviousPage = isSamePreviewSource && isSameApplication;
      if (!shouldKeepPreviousPage) {
        return {
          loading: true,
          ...(mobilePageCacheEntriesRef.current.some(
            (entry) => entry.routeIdentity === routeIdentity,
          )
            ? { surface: 'mobile' }
            : {}),
        };
      }
      return {
        loading: true,
        ...(previous.routeIdentity ? { routeIdentity: previous.routeIdentity } : {}),
        ...(previous.page ? { page: previous.page } : {}),
        ...(previous.pageDetail ? { pageDetail: previous.pageDetail } : {}),
        ...(previous.surface ? { surface: previous.surface } : {}),
        ...(previous.application ? { application: previous.application } : {}),
        ...(previous.pageId ? { pageId: previous.pageId } : {}),
        ...(previous.applicationId ? { applicationId: previous.applicationId } : {}),
        ...(previous.topUnit ? { topUnit: previous.topUnit } : {}),
        ...(previous.pageParams ? { pageParams: previous.pageParams } : {}),
        ...(previous.draftPreview ? { draftPreview: true } : {}),
      };
    });

    async function loadRuntimeTarget() {
      if (emptyWorkspaceEntry) {
        setLoadState({ loading: false, emptyEntry: true, routeIdentity });
        return;
      }
      try {
        let pageDetail: LocodeRuntimePageDetail;
        const application = applicationPreload.application;
        const applicationId = routeContext.applicationId;
        let resolvedPageId = routeContext.pageId;

        if (applicationPreload.error) {
          throw applicationPreload.failure ?? new Error(applicationPreload.error);
        }

        if (resolvedPageId) {
          const frameworkRef = readApplicationPageReference(application?.appSetUp?.frameworkPage);
          if (frameworkRef?.source === 'platform' && frameworkRef.id === resolvedPageId) {
            throw new Error(applicationsText('applicationFrameworkRecursiveTarget'));
          }
          pageDetail = await loadRuntimePageDetailForRoute(resolvedPageId);
          resolvedPageId = pageDetail.pageId ?? resolvedPageId;
        } else {
          if (!application) {
            throw new Error(applicationsText('applicationInformationFailedToLoad'));
          }
          resolvedPageId = getApplicationEntryPageId(application);
          if (!resolvedPageId) {
            const modules = await loadApplicationMenuModules(applicationId);
            resolvedPageId = findFirstApplicationMenuPageId(modules, applicationId);
          }
          if (!resolvedPageId) {
            if (!cancelled)
              setLoadState({
                loading: false,
                emptyEntry: true,
                application,
                applicationId,
                ...(applicationTopUnit ? { topUnit: applicationTopUnit } : {}),
              });
            return;
          }
          const frameworkRef = readApplicationPageReference(application.appSetUp?.frameworkPage);
          if (frameworkRef?.source === 'platform' && frameworkRef.id === resolvedPageId) {
            throw new Error(applicationsText('applicationFrameworkRecursiveTarget'));
          }
          replaceApplicationEntryUrl(
            resolvedPageId,
            applicationId,
            applicationEntrySearch,
            navigate,
          );
          return;
        }

        if (!cancelled) {
          const cache = runtimePageCacheRef.current;
          const source = routeContext.draftPreview ? 'draft' : 'definition';
          const loaded = Promise.resolve(pageDetail.schema);
          for (const id of new Set([resolvedPageId, routeContext.pageId])) {
            if (!id) continue;
            const key = `${applicationId}:${source}:${id}`;
            if (!cache.has(key) && cache.size >= 64) cache.delete(cache.keys().next().value!);
            cache.set(key, loaded);
          }
          setLoadState({
            loading: false,
            page: pageDetail.schema,
            routeIdentity,
            reloadVersion: workspaceReloadVersion,
            pageDetail,
            ...(pageDetail.surface ? { surface: pageDetail.surface } : {}),
            ...(resolvedPageId ? { pageId: resolvedPageId } : {}),
            applicationId,
            ...(applicationTopUnit ? { topUnit: applicationTopUnit } : {}),
            ...(application ? { application } : {}),
            pageParams: readRuntimePageQuery(entryQuery),
            ...(routeContext.draftPreview ? { draftPreview: true } : {}),
          });
        }
      } catch (error) {
        if (!cancelled) {
          const failure = error as { runtimePageError?: string; status?: number } | null;
          const accessKind = classifyRuntimeAccessError(error);
          const errorKind =
            failure?.runtimePageError === 'definition'
              ? 'definition'
              : failure?.runtimePageError === 'draft'
                ? 'draft'
                : accessKind
                  ? accessKind === 'login'
                    ? 'login'
                    : 'permission'
                  : 'load';
          setLoadState((previous) => ({
            loading: false,
            error: extractErrorMessage(error),
            routeIdentity,
            reloadVersion: workspaceReloadVersion,
            errorKind,
            ...(previous.surface ? { surface: previous.surface } : {}),
          }));
        }
      }
    }

    void loadRuntimeTarget();

    return () => {
      cancelled = true;
    };
  }, [
    auth.state.status,
    auth.state.user?.userCode,
    sessionRevision,
    workspaceReloadVersion,
    loginRequired,
    applicationPreload.loading,
    applicationPreload.application,
    applicationPreload.error,
    applicationPreload.failure,
    directPageRoute,
    documentsRoute,
    emptyWorkspaceEntry,
    applicationEntrySearch,
    entryQuery,
    loadRuntimePageDetailForRoute,
    navigate,
    routeContext.applicationId,
    routeContext.draftPreview,
    routeContext.pageId,
    routeContext.swaggerRoute,
    applicationTopUnit,
    routeIdentity,
  ]);

  const loadedRuntimeSurface =
    loadState.pageDetail?.surface ?? loadState.page?.surface ?? loadState.surface;
  const renderWithoutApplicationShell = directPageRoute;
  const frameworkPage = defaultUnconfiguredPageReference(
    applicationPreload.application?.appSetUp?.frameworkPage,
    DEFAULT_FRAMEWORK_PAGE_REFERENCE,
  ) as ApplicationPageReference;
  const desktopWorkspaceEnabled =
    !directPageRoute &&
    !isNativeShellRuntime() &&
    readApplicationWorkspaceConfiguration(
      applicationPreload.application?.appSetUp?.workspace,
      readApplicationPageReference(frameworkPage),
    ).mode === 'tabs';
  const loadedRuntimeRouteIdentity = loadState.routeIdentity;
  const runtimeViewParams =
    loadedRuntimeRouteIdentity === routeIdentity ? runtimePageParams : (loadState.pageParams ?? {});
  const currentMobilePageCacheEntry = useMemo<MobilePageCacheEntry | undefined>(() => {
    if (
      loadState.loading ||
      !loadState.page ||
      !loadedRuntimeRouteIdentity ||
      loadedRuntimeSurface !== 'mobile'
    ) {
      return undefined;
    }
    if (loadedRuntimeRouteIdentity !== routeIdentity) {
      return mobilePageCacheEntriesRef.current.find(
        (entry) => entry.routeIdentity === loadedRuntimeRouteIdentity,
      );
    }
    return {
      routeIdentity: loadedRuntimeRouteIdentity,
      directPageRoute,
      page: loadState.page,
      ...(loadState.pageDetail ? { pageDetail: loadState.pageDetail } : {}),
      ...(loadState.application ? { application: loadState.application } : {}),
      ...(loadState.pageId ? { pageId: loadState.pageId } : {}),
      ...(loadState.applicationId ? { applicationId: loadState.applicationId } : {}),
      ...(loadState.topUnit ? { topUnit: loadState.topUnit } : {}),
      pageParams: runtimePageParams,
      ...(loadState.draftPreview ? { draftPreview: true } : {}),
    };
  }, [
    directPageRoute,
    loadState.application,
    loadState.applicationId,
    loadState.draftPreview,
    loadState.loading,
    loadState.page,
    loadState.pageDetail,
    loadState.pageId,
    routeIdentity,
    runtimePageParams,
    loadState.topUnit,
    loadedRuntimeRouteIdentity,
    loadedRuntimeSurface,
  ]);

  useEffect(() => {
    mobilePageCacheEntriesRef.current = mobilePageCacheEntries;
    const routeIdentities = new Set(mobilePageCacheEntries.map((entry) => entry.routeIdentity));
    for (const routeIdentity of mobileRouteResultsRef.current.keys()) {
      if (!routeIdentities.has(routeIdentity)) {
        mobileRouteResultsRef.current.delete(routeIdentity);
      }
    }
  }, [mobilePageCacheEntries]);

  const rememberMobileRouteBackResult = useCallback(
    (fromRouteIdentity: string | undefined, result: unknown) => {
      if (!fromRouteIdentity || result === undefined) {
        return;
      }

      const entries = mobilePageCacheEntriesRef.current;
      const fromIndex = entries.findIndex((entry) => entry.routeIdentity === fromRouteIdentity);
      const targetEntries =
        fromIndex > 0
          ? entries.slice(0, fromIndex)
          : entries.filter((entry) => entry.routeIdentity !== fromRouteIdentity).slice(-1);
      if (targetEntries.length === 0) {
        return;
      }

      const version = mobileRouteResultVersionRef.current + 1;
      mobileRouteResultVersionRef.current = version;
      for (const entry of targetEntries) {
        mobileRouteResultsRef.current.set(entry.routeIdentity, {
          version,
          result,
        });
      }
      setMobileRouteResultTick(version);
    },
    [],
  );

  const consumeMobileRouteResult = useCallback((entryRouteIdentity: string, version: number) => {
    const current = mobileRouteResultsRef.current.get(entryRouteIdentity);
    if (current?.version !== version) {
      return;
    }
    mobileRouteResultsRef.current.delete(entryRouteIdentity);
    setMobileRouteResultTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    if (!currentMobilePageCacheEntry) {
      return;
    }
    setMobilePageCacheEntries((previous) => {
      const sameScopeEntries = previous.filter(
        (entry) =>
          entry.applicationId === currentMobilePageCacheEntry.applicationId &&
          entry.directPageRoute === currentMobilePageCacheEntry.directPageRoute,
      );
      const nextEntries = [
        ...sameScopeEntries.filter(
          (entry) => entry.routeIdentity !== currentMobilePageCacheEntry.routeIdentity,
        ),
        currentMobilePageCacheEntry,
      ].slice(-MOBILE_ROUTE_CACHE_LIMIT);
      if (
        nextEntries.length === previous.length &&
        nextEntries.every((entry, index) => entry === previous[index])
      ) {
        return previous;
      }
      return nextEntries;
    });
  }, [currentMobilePageCacheEntry]);

  const cachedMobileRouteEntry = useMemo(
    () => mobilePageCacheEntries.find((entry) => entry.routeIdentity === routeIdentity),
    [mobilePageCacheEntries, routeIdentity],
  );
  const loadingMobilePreviousRouteIdentity =
    loadState.loading && loadedRuntimeSurface === 'mobile' ? loadedRuntimeRouteIdentity : undefined;
  const cachedMobilePreviousEntry = useMemo(
    () =>
      loadingMobilePreviousRouteIdentity
        ? mobilePageCacheEntries.find(
            (entry) => entry.routeIdentity === loadingMobilePreviousRouteIdentity,
          )
        : undefined,
    [loadingMobilePreviousRouteIdentity, mobilePageCacheEntries],
  );

  // Checking auth
  const isApplicationPreloadPending =
    Boolean(routeContext.applicationId) &&
    !skipApplicationPreload &&
    (applicationPreload.applicationId !== routeContext.applicationId || applicationPreload.loading);

  const tenantLoginDirectoriesForUnit =
    tenantLoginDirectories && tenantLoginDirectories.topUnit === applicationTopUnit
      ? tenantLoginDirectories
      : undefined;
  const isTenantLoginDirectoriesPending =
    loginRequired && tenantLoginDirectoriesForUnit?.status === 'loading';

  // GET /app/info/{id} returns business code 701 for a missing application.
  const applicationFailure = applicationPreload.failure as
    | { businessCode?: number; httpStatus?: number }
    | undefined;
  if (
    applicationPreload.applicationId === routeContext.applicationId &&
    (applicationFailure?.businessCode === 701 || applicationFailure?.httpStatus === 404)
  ) {
    return <RuntimeNotFound />;
  }

  if (
    isApplicationPreloadPending ||
    auth.state.status === 'checking' ||
    isTenantLoginDirectoriesPending
  ) {
    return (
      <div className="runtime-center">
        <div className="runtime-status">
          {isApplicationPreloadPending
            ? applicationsText('loadingApplicationInformation')
            : isTenantLoginDirectoriesPending
              ? applicationsText('loadingSignInSettings')
              : applicationsText('checkingSignInStatus')}
        </div>
      </div>
    );
  }

  if (auth.state.status === 'unavailable')
    return (
      <LocodeAuthUnavailable
        error={auth.state.error}
        onRetry={() => {
          void auth.refreshSession();
        }}
      />
    );

  if (documentsRoute && !loginRequired) {
    const sessionUser = auth.state.status === 'authenticated' ? auth.state.user! : undefined;
    const sessionUserAvatarUrl = resolveLocodeUserAvatarUrl(sessionUser);
    const documentsUser = sessionUser
      ? {
          displayName: sessionUser.displayName,
          ...(sessionUserAvatarUrl ? { avatarUrl: sessionUserAvatarUrl } : {}),
        }
      : undefined;
    return (
      <Layout className="documents-shell">
        <Suspense fallback={<RuntimeSpin description={applicationsText('loadingPage')} />}>
          <DocumentsShell
            status={auth.state.status}
            user={documentsUser}
            onLogout={logout}
            onLogin={requestLogin}
            applicationId={routeContext.applicationId}
            applicationName={runtimeShellApplicationName}
            initialDocumentId={routeContext.docId}
            clientAdapter={documentsApiClient}
            userCode={sessionUser?.userCode}
          />
        </Suspense>
      </Layout>
    );
  }

  // Not logged in — show Ant Design login page
  if (loginRequired) {
    const tenantDirectoriesReady = tenantLoginDirectoriesForUnit?.status === 'loaded';
    const tenantDirectories = tenantDirectoriesReady
      ? tenantLoginDirectoriesForUnit.directories
      : EMPTY_TENANT_LOGIN_DIRECTORIES;
    const loginReference = readApplicationPageReference(
      defaultUnconfiguredPageReference(
        applicationPreload.application?.appSetUp?.loginPage,
        DEFAULT_LOGIN_PAGE_REFERENCE,
      ),
    );
    const Login =
      loginReference?.source === 'builtin'
        ? builtinLoginPages[loginReference.id as keyof typeof builtinLoginPages]
        : undefined;
    const loginHostState: ApplicationLoginState = {
      ...loginState,
      captchaEnabled: auth.captchaEnabled,
      loginConfigLoading: auth.loginConfigLoading,
      onLogin: onApplicationLogin,
      onRefreshCaptcha,
      directories: tenantDirectoriesReady ? tenantDirectories : auth.ldapDirectories,
      directoriesLoading: tenantDirectoriesReady ? false : auth.ldapDirectoriesLoading,
    };
    return (
      <ApplicationPageHostProvider
        value={{
          login: loginHostState,
          auth: { status: 'unauthenticated' },
          configuration: applicationPreload.application?.appSetUp,
        }}
      >
        {Login ? (
          <Login
            appName={runtimeShellApplicationName}
            captchaEnabled={auth.captchaEnabled}
            loginConfigLoading={auth.loginConfigLoading}
            ldapDirectories={loginHostState.directories ?? []}
            ldapDirectoriesLoading={Boolean(loginHostState.directoriesLoading)}
            directoryMode={
              tenantDirectoriesReady
                ? {
                    label: applicationsText('enterpriseSignIn'),
                    hidden: !tenantDirectories.length,
                    initialMode: tenantDirectories.length ? 'ldap' : 'password',
                  }
                : undefined
            }
            loadCaptcha={onRefreshCaptcha}
            onLogin={onApplicationLogin}
          />
        ) : loginReference?.source === 'platform' ? (
          <PlatformApplicationPage
            pageId={loginReference.id}
            role="login"
            applicationId={applicationId}
            topUnit={applicationTopUnit}
            draftPreview={routeContext.draftPreview}
            fetcher={loginFetch}
            gatewayExecutor={createLocodeGatewayExecutor(
              loginClient,
              gatewayScope,
              routeContext.draftPreview,
            )}
            gatewayDownloader={createLocodeGatewayDownloader(loginClient, gatewayScope)}
            fileLoader={async (id) =>
              (
                await loadLocodeRuntimePageDetail(id, loginClient, {
                  applicationId,
                  kind: 'resource',
                })
              ).schema
            }
            params={runtimePageParams}
          />
        ) : (
          <Result status="error" title={applicationsText('applicationPageConfigurationError')} />
        )}
      </ApplicationPageHostProvider>
    );
  }

  if (routeContext.swaggerRoute && routeContext.applicationId) {
    return (
      <Layout className="runtime-swagger-shell">
        <ApplicationHeader
          title={
            runtimeShellApplicationName
              ? `${runtimeShellApplicationName} Swagger`
              : applicationsText('swaggerDocumentation')
          }
          user={auth.state.user!}
          onLogout={logout}
          onLogin={requestLogin}
        />
        <Layout.Content className="runtime-swagger-shell-content">
          <ApplicationSwaggerPage
            applicationId={routeContext.applicationId}
            applicationName={runtimeShellApplicationName}
          />
        </Layout.Content>
      </Layout>
    );
  }

  // Authenticated, has runtime target — show runtime page
  const sourceIssueNo = runtimeViewParams.sourceIssueNo;
  const sourceIssueTaskId = runtimeViewParams.sourceIssueTaskId;
  const sourceIdeOrigin = runtimeViewParams.sourceIdeOrigin;
  const renderIssueReturnAction = (floating: boolean) =>
    runtimeShellPageId && sourceIssueNo && sourceIssueTaskId ? (
      <Space className={`runtime-issue-actions ${floating ? 'is-floating' : 'is-header'}`}>
        <Button
          size="small"
          onClick={() => returnToIssue(applicationId, sourceIssueTaskId, sourceIdeOrigin)}
        >
          {applicationsText('backToIssue')}
          {sourceIssueNo}
        </Button>
      </Space>
    ) : null;
  const shouldRenderMobileExitingPage =
    loadState.loading &&
    Boolean(loadState.page) &&
    loadedRuntimeSurface === 'mobile' &&
    mobileRouteTransitionDirection !== 'none';
  const shouldRenderCachedMobileRoute =
    loadState.loading && Boolean(cachedMobileRouteEntry) && Boolean(routeContext.pageId);
  const assistantDigest = supportedAssistantDigest(loadState);
  const renderRuntimePageShell = (phase: MobileRouteTransitionPhase) => {
    const transitionClassName = getMobileRouteTransitionClassName(
      loadedRuntimeSurface,
      mobileRouteTransitionDirection,
      phase,
    );
    const className = [
      'runtime-page-shell',
      renderWithoutApplicationShell ? 'runtime-direct-page-shell' : '',
      transitionClassName,
    ]
      .filter(Boolean)
      .join(' ');
    const key = [
      loadState.pageId ?? loadState.page?.id ?? 'runtime-page',
      phase,
      mobileRouteTransitionDirection,
      // Keep the shell paired with its loaded schema and params until the next definition arrives.
      loadedRuntimeRouteIdentity ?? routeIdentity,
    ].join(':');
    const reactPageSource = loadState.pageDetail?.reactPageSource;
    const reactPageProject = loadState.pageDetail?.reactPageProject;

    return (
      <main
        key={key}
        className={className}
        data-runtime-mobile-transition={
          transitionClassName ? `${phase}:${mobileRouteTransitionDirection}` : undefined
        }
      >
        {renderIssueReturnAction(renderWithoutApplicationShell)}
        <h1 className="runtime-page-title">
          {loadState.page?.name ??
            loadState.application?.appName ??
            applicationsText('applicationPage')}
        </h1>
        <RuntimeAccessBoundary
          key={`${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}:${loadedRuntimeRouteIdentity ?? routeIdentity}`}
          pageName={loadState.page?.name}
          fetcher={runtimeFetch}
          gatewayExecutor={gatewayExecutorFor(loadState.draftPreview)}
          gatewayDownloader={gatewayDownloader}
          fileLoader={fileLoader}
          onBack={() => navigate(-1)}
          onLogin={requestLogin}
        >
          {(access) =>
            reactPageSource !== undefined ? (
              <Suspense fallback={<RuntimeSpin description={applicationsText('loadingPage')} />}>
                <WorkspaceReactPage
                  paramsSchema={loadState.page?.paramsSchema}
                  paramsDefaults={loadState.page?.params}
                  key={`${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}:${loadedRuntimeRouteIdentity ?? routeIdentity}`}
                  source={reactPageProject?.source ?? reactPageSource}
                  entryFileName={reactPageProject?.entryFileName}
                  modules={reactPageProject?.modules}
                  fileName={`${loadState.page?.name ?? loadState.pageId ?? 'react-page'}.page.tsx`}
                  pageId={loadState.pageId ?? loadState.page?.id}
                  appId={applicationId}
                  draftPreview={loadState.draftPreview}
                  fetcher={access.fetcher}
                  params={{
                    ...loadState.page?.params,
                    ...decodePageParameterValues(loadState.page?.paramsSchema, runtimeViewParams),
                  }}
                />
              </Suspense>
            ) : (
              <RuntimePageView
                capabilityStore={capabilityStore}
                key={`${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}:${loadedRuntimeRouteIdentity ?? routeIdentity}`}
                schema={loadState.page!}
                definitionDigest={assistantDigest}
                fetcher={access.fetcher}
                gatewayExecutor={access.gatewayExecutor!}
                gatewayDownloader={access.gatewayDownloader}
                applicationId={applicationId}
                fileApplicationId={loadState.pageDetail?.applicationId}
                topUnit={loadState.topUnit}
                fileLoader={access.fileLoader}
                params={decodePageParameterValues(loadState.page?.paramsSchema, runtimeViewParams)}
                surface={loadState.pageDetail?.surface}
                onBackResult={(result) =>
                  rememberMobileRouteBackResult(loadedRuntimeRouteIdentity, result)
                }
              />
            )
          }
        </RuntimeAccessBoundary>
      </main>
    );
  };
  const renderMobileCacheEntryShell = (
    entry: MobilePageCacheEntry,
    active: boolean,
    visible: boolean,
    phase: MobileRouteTransitionPhase,
  ) => {
    const entrySurface = entry.pageDetail?.surface ?? entry.page.surface;
    const transitionClassName = visible
      ? getMobileRouteTransitionClassName(entrySurface, mobileRouteTransitionDirection, phase)
      : '';
    const className = [
      'runtime-page-shell',
      renderWithoutApplicationShell ? 'runtime-direct-page-shell' : '',
      transitionClassName,
      visible ? '' : 'runtime-mobile-route-cache-hidden',
    ]
      .filter(Boolean)
      .join(' ');
    const routeResult = active ? mobileRouteResultsRef.current.get(entry.routeIdentity) : undefined;

    return (
      <main
        key={entry.routeIdentity}
        className={className}
        hidden={!visible}
        aria-hidden={!active}
        data-runtime-mobile-cache-entry={entry.routeIdentity}
        data-runtime-mobile-cache-active={active ? 'true' : undefined}
        data-runtime-mobile-transition={
          transitionClassName ? `${phase}:${mobileRouteTransitionDirection}` : undefined
        }
        onAnimationEnd={
          transitionClassName
            ? (event) => {
                if (event.currentTarget === event.target) {
                  clearMobileRouteTransition();
                }
              }
            : undefined
        }
      >
        {renderIssueReturnAction(renderWithoutApplicationShell)}
        <h1 className="runtime-page-title">
          {entry.page.name ?? entry.application?.appName ?? applicationsText('applicationPage')}
        </h1>
        <RuntimeAccessBoundary
          key={`${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}:${entry.routeIdentity}`}
          pageName={entry.page.name}
          fetcher={runtimeFetch}
          gatewayExecutor={gatewayExecutorFor(entry.draftPreview)}
          gatewayDownloader={gatewayDownloader}
          fileLoader={fileLoader}
          onBack={() => navigate(-1)}
          onLogin={requestLogin}
        >
          {(access) => (
            <RuntimePageView
              capabilityStore={capabilityStore}
              key={entry.routeIdentity}
              schema={entry.page}
              fetcher={access.fetcher}
              gatewayExecutor={access.gatewayExecutor!}
              gatewayDownloader={access.gatewayDownloader}
              applicationId={entry.applicationId}
              fileApplicationId={entry.pageDetail?.applicationId}
              topUnit={entry.topUnit}
              fileLoader={access.fileLoader}
              params={decodePageParameterValues(entry.page.paramsSchema, entry.pageParams ?? {})}
              surface={entry.pageDetail?.surface}
              active={active}
              routeResult={routeResult?.result}
              routeResultVersion={routeResult?.version}
              onBackResult={(result) => rememberMobileRouteBackResult(entry.routeIdentity, result)}
              onRouteResultConsumed={(version) =>
                consumeMobileRouteResult(entry.routeIdentity, version)
              }
            />
          )}
        </RuntimeAccessBoundary>
      </main>
    );
  };
  const renderMobileRouteCache = (
    activeEntry: MobilePageCacheEntry,
    phase: MobileRouteTransitionPhase,
  ) => {
    const transitionPeerIdentity =
      mobileRouteTransition && activeEntry.routeIdentity === mobileRouteTransition.toRouteIdentity
        ? mobileRouteTransition.fromRouteIdentity
        : undefined;
    const scopedEntries = mobilePageCacheEntries.filter(
      (entry) =>
        entry.applicationId === activeEntry.applicationId &&
        entry.directPageRoute === activeEntry.directPageRoute,
    );
    const entries = scopedEntries.some((entry) => entry.routeIdentity === activeEntry.routeIdentity)
      ? scopedEntries.map((entry) =>
          entry.routeIdentity === activeEntry.routeIdentity ? activeEntry : entry,
        )
      : [...scopedEntries, activeEntry];

    return (
      <div
        className={`runtime-mobile-route-cache${renderWithoutApplicationShell ? ' runtime-direct-page-shell' : ''}`}
        data-runtime-mobile-route-cache="true"
      >
        {entries.map((entry) => {
          const active = entry.routeIdentity === activeEntry.routeIdentity;
          const exitingPeer = entry.routeIdentity === transitionPeerIdentity;
          const entryPhase =
            mobileRouteTransitionDirection === 'forward'
              ? active
                ? phase
                : 'none'
              : exitingPeer
                ? 'exit'
                : 'none';
          return renderMobileCacheEntryShell(entry, active, active || exitingPeer, entryPhase);
        })}
      </div>
    );
  };
  const renderApplicationShell = (content: ReactNode) => (
    <ApplicationRuntimeLayout
      workspacePage={
        !isNativeShellRuntime()
          ? {
              pageId: routeContext.pageId ?? loadState.pageId,
              ready:
                !loadState.loading &&
                loadState.routeIdentity === routeIdentity &&
                loadState.reloadVersion === workspaceReloadVersion,
              title: loadState.page?.name,
              assistantDigest,
            }
          : undefined
      }
      onWorkspaceReload={reloadWorkspacePage}
      configuration={applicationPreload.application?.appSetUp}
      key={`${applicationId}:${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}`}
      frameworkPage={frameworkPage}
      agentCapabilityStore={capabilityStore}
      roleRuntime={{
        applicationId,
        topUnit: applicationTopUnit,
        draftPreview: routeContext.draftPreview,
        fetcher: runtimeFetch,
        gatewayExecutor: gatewayExecutorFor(routeContext.draftPreview),
        gatewayDownloader,
        fileLoader,
        params: runtimePageParams,
      }}
      imEnabled={imConfig.enabled}
      imPlacement={imConfig.placement}
      unitAsImGroup={imConfig.unitAsImGroup}
      topUnit={applicationTopUnit}
      applicationId={applicationId}
      applicationName={runtimeShellApplicationName}
      logoFileId={runtimeShellLogoFileId}
      currentPageId={runtimeShellPageId}
      onCurrentMenuNameChange={handleCurrentMenuNameChange}
      user={auth.state.user!}
      onLogout={logout}
      onLogin={requestLogin}
    >
      {content}
    </ApplicationRuntimeLayout>
  );
  const renderRouteContent = (content: ReactNode) =>
    renderWithoutApplicationShell ? content : renderApplicationShell(content);

  if (loadState.loading || (!loadState.page && !loadState.error && !loadState.emptyEntry)) {
    if (!desktopWorkspaceEnabled && shouldRenderCachedMobileRoute && cachedMobileRouteEntry) {
      return renderRouteContent(renderMobileRouteCache(cachedMobileRouteEntry, 'enter'));
    }

    if (!desktopWorkspaceEnabled && shouldRenderMobileExitingPage) {
      if (cachedMobilePreviousEntry) {
        return renderRouteContent(renderMobileRouteCache(cachedMobilePreviousEntry, 'exit'));
      }
      return renderRouteContent(renderRuntimePageShell('exit'));
    }

    if (renderWithoutApplicationShell) {
      return (
        <div className="runtime-direct-page-shell">
          <RuntimeSpin description={applicationsText('loadingPage')} />
        </div>
      );
    }

    return renderApplicationShell(<RuntimeSpin description={applicationsText('loadingPage')} />);
  }

  if (loadState.error || !loadState.page) {
    if (renderWithoutApplicationShell) {
      return (
        <div className="runtime-center">
          {loadState.emptyEntry ? (
            <Result status="info" title={applicationsText('applicationEmptyEntry')} />
          ) : (
            <RuntimeErrorResult
              message={loadState.error}
              kind={loadState.errorKind}
              onLogin={requestLogin}
            />
          )}
        </div>
      );
    }

    return renderApplicationShell(
      <div className="runtime-center runtime-center-in-shell">
        {loadState.emptyEntry ? (
          <Result status="info" title={applicationsText('applicationEmptyEntry')} />
        ) : (
          <RuntimeErrorResult
            message={loadState.error}
            kind={loadState.errorKind}
            onLogin={requestLogin}
          />
        )}
      </div>,
    );
  }

  if (!desktopWorkspaceEnabled && currentMobilePageCacheEntry) {
    return renderRouteContent(renderMobileRouteCache(currentMobilePageCacheEntry, 'enter'));
  }

  if (directPageRoute) {
    return renderRuntimePageShell('enter');
  }

  return renderApplicationShell(renderRuntimePageShell('enter'));
}
