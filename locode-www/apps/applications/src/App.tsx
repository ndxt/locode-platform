import {
  ApplicationPageHostProvider,
  type ApplicationLoginValues,
  type ApplicationLoginState,
} from '@shenbi/locode-runtime-components';
import { PlatformApplicationPage } from './runtime/application_pages/PlatformApplicationPage';
import { builtinLoginPages } from './builtin_pages/registry';
import {
  readApplicationPageReference,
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
  type CSSProperties,
} from 'react';
import { Button, Layout, Result, Space, Spin } from 'antd';
import {
  useLocation,
  useNavigate,
  useNavigationType,
  type Location,
  type NavigateFunction,
} from 'react-router-dom';
import { decodePageParameterValues, type PageSchema } from '@shenbi/schema';
import { DocumentsShell } from '@shenbi/editor-plugin-documents';
import type { LocodeShellContext } from '../../locode-shell/src/locode/context';
import {
  filterLoginLdapDirectories,
  normalizeLdapDirectories,
  resolveLocodeUserAvatarUrl,
  useLocodeAuth,
} from '../../locode-shell/src/locode/auth';
import { LocodeApiClient, setLocodeBootstrapAuth } from '../../locode-shell/src/locode/client';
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
import { RuntimeAccessBoundary } from './runtime/access-feedback/RuntimeAccessBoundary';
import { RuntimeAccessFeedback } from './runtime/access-feedback/RuntimeAccessFeedback';
import { classifyRuntimeAccessError } from './runtime/access-feedback/access-error';
import {
  buildRuntimePagePath,
  buildRuntimePageSearch,
  isRuntimeDraftPreviewSearch,
  RUNTIME_PREVIEW_QUERY_KEY,
} from './runtime/runtime-router';
import { ApplicationSwaggerPage } from './swagger/ApplicationSwaggerPage';
import { returnToIssue } from './issues/issue-integration';

interface RuntimeRouteContext {
  pageId?: string;
  applicationId?: string;
  unit?: string;
  token?: string;
  docId?: string;
  draftPreview?: boolean;
  directPageRoute?: boolean;
  swaggerRoute?: boolean;
  documentsRoute?: boolean;
}

interface PageLoadState {
  loading: boolean;
  page?: PageSchema;
  pageDetail?: LocodeRuntimePageDetail;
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
const SENSITIVE_RUNTIME_QUERY_KEYS = ['token', 'unit'] as const;
const RUNTIME_ROUTE_QUERY_KEYS = [
  'pageId',
  'fileId',
  'applicationId',
  RUNTIME_PREVIEW_QUERY_KEY,
] as const;
const MOBILE_ROUTE_CACHE_LIMIT = 6;
const ReactPageRuntimeView = lazy(async () => {
  const module = await import('@shenbi/editor-plugin-react-page/runtime');
  return { default: module.ReactPageRuntimeView };
});
type MobileRouteTransitionDirection = 'none' | 'forward' | 'back';
type MobileRouteTransitionPhase = 'none' | 'enter' | 'exit';

function getRuntimePageShellStyle(page: PageSchema | undefined): CSSProperties | undefined {
  const fixedWidth = page?.viewport?.mode === 'fixed' ? page.viewport.width : undefined;
  if (typeof fixedWidth !== 'number' || !Number.isFinite(fixedWidth) || fixedWidth <= 0) {
    return undefined;
  }
  return { minWidth: fixedWidth };
}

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

function parseRuntimePathContext(pathname = window.location.pathname): RuntimeRouteContext {
  const segments = pathname.split('/').filter(Boolean);
  const applicationsIndex = segments.lastIndexOf('applications');
  const routeSegments = applicationsIndex >= 0 ? segments.slice(applicationsIndex + 1) : segments;
  const context: RuntimeRouteContext = {};
  let sawApplicationSegment = false;

  for (let index = 0; index < routeSegments.length; index += 1) {
    const segment = routeSegments[index];
    const next = routeSegments[index + 1]?.trim();
    if (index === 0 && segment === 'swagger' && next) {
      context.swaggerRoute = true;
      context.applicationId = decodeURIComponent(next);
      index += 1;
      continue;
    }
    if (segment === 'documents' || segment === 'docs') {
      context.documentsRoute = true;
      if (next) {
        context.applicationId = decodeURIComponent(next);
        index += 1;
      }
      continue;
    }
    if (!next) {
      continue;
    }
    if (segment === 'app' || segment === 'apps' || segment === 'application') {
      context.applicationId = decodeURIComponent(next);
      sawApplicationSegment = true;
      index += 1;
      continue;
    }
    if (segment === 'page' || segment === 'pages') {
      context.pageId = decodeURIComponent(next);
      if (!sawApplicationSegment) {
        context.directPageRoute = true;
      }
      index += 1;
    }
  }

  return context;
}

export function parseRuntimeRouteContext(
  search = window.location.search,
  pathname = window.location.pathname,
  hash = window.location.hash,
  browserPathname = window.location.pathname,
): RuntimeRouteContext {
  const pathContext = parseRuntimePathContext(pathname);
  const browserPathContext: RuntimeRouteContext =
    browserPathname && browserPathname !== pathname ? parseRuntimePathContext(browserPathname) : {};
  const hashContext = parseRuntimeHashContext(hash);
  const params = new URLSearchParams(search);
  const pageId =
    pathContext.pageId ||
    browserPathContext.pageId ||
    hashContext.pageId ||
    params.get('pageId')?.trim() ||
    params.get('fileId')?.trim() ||
    undefined;
  const applicationId =
    pathContext.applicationId ||
    browserPathContext.applicationId ||
    hashContext.applicationId ||
    params.get('applicationId')?.trim() ||
    params.get('id')?.trim() ||
    undefined;
  const unit = params.get('unit')?.trim() || hashContext.unit || undefined;
  const token = params.get('token')?.trim() || hashContext.token || undefined;
  const docId = params.get('docId')?.trim() || hashContext.docId || undefined;
  const draftPreview = isRuntimeDraftPreviewSearch(search) || hashContext.draftPreview === true;
  const directPageRoute = Boolean(
    pageId &&
    (pathContext.directPageRoute ||
      browserPathContext.directPageRoute ||
      hashContext.directPageRoute),
  );
  const swaggerRoute = Boolean(
    pathContext.swaggerRoute || browserPathContext.swaggerRoute || hashContext.swaggerRoute,
  );
  const documentsRoute = Boolean(
    pathContext.documentsRoute || browserPathContext.documentsRoute || hashContext.documentsRoute,
  );

  return {
    ...(pageId ? { pageId } : {}),
    ...(applicationId ? { applicationId } : {}),
    ...(unit ? { unit } : {}),
    ...(token ? { token } : {}),
    ...(docId ? { docId } : {}),
    ...(draftPreview ? { draftPreview: true } : {}),
    ...(directPageRoute ? { directPageRoute } : {}),
    ...(swaggerRoute ? { swaggerRoute } : {}),
    ...(documentsRoute ? { documentsRoute } : {}),
  };
}

function stripSensitiveRuntimeSearchParams(search: string): { search: string; changed: boolean } {
  if (!search) {
    return { search, changed: false };
  }
  const params = new URLSearchParams(search);
  let changed = false;
  for (const key of SENSITIVE_RUNTIME_QUERY_KEYS) {
    if (params.has(key)) {
      params.delete(key);
      changed = true;
    }
  }
  if (!changed) {
    return { search, changed: false };
  }
  const query = params.toString();
  return { search: query ? `?${query}` : '', changed: true };
}

function stripSensitiveRuntimeHashParams(hash: string): { hash: string; changed: boolean } {
  if (!hash) {
    return { hash, changed: false };
  }
  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryIndex = rawHash.indexOf('?');
  if (queryIndex < 0) {
    return { hash, changed: false };
  }

  const hashPath = rawHash.slice(0, queryIndex);
  const hashSearch = rawHash.slice(queryIndex);
  const stripped = stripSensitiveRuntimeSearchParams(hashSearch);
  if (!stripped.changed) {
    return { hash, changed: false };
  }
  return { hash: `#${hashPath}${stripped.search}`, changed: true };
}

function scrubSensitiveRuntimeAuthParamsFromUrl(): void {
  if (typeof window === 'undefined') {
    return;
  }
  const strippedSearch = stripSensitiveRuntimeSearchParams(window.location.search);
  const strippedHash = stripSensitiveRuntimeHashParams(window.location.hash);
  if (!strippedSearch.changed && !strippedHash.changed) {
    return;
  }
  window.history.replaceState(
    window.history.state,
    document.title,
    `${window.location.pathname}${strippedSearch.search}${strippedHash.hash}`,
  );
}

function parseRuntimeHashContext(hash = window.location.hash): RuntimeRouteContext {
  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!rawHash) {
    return {};
  }

  const [hashPath = '', hashSearch = ''] = rawHash.split('?');
  const pathContext = parseRuntimePathContext(hashPath);
  const params = new URLSearchParams(hashSearch);
  const pageId =
    pathContext.pageId || params.get('pageId')?.trim() || params.get('fileId')?.trim() || undefined;
  const applicationId =
    pathContext.applicationId ||
    params.get('applicationId')?.trim() ||
    params.get('id')?.trim() ||
    undefined;
  const unit = params.get('unit')?.trim() || undefined;
  const token = params.get('token')?.trim() || undefined;
  const docId = params.get('docId')?.trim() || undefined;
  const draftPreview = isRuntimeDraftPreviewSearch(hashSearch);

  return {
    ...(pageId ? { pageId } : {}),
    ...(applicationId ? { applicationId } : {}),
    ...(unit ? { unit } : {}),
    ...(token ? { token } : {}),
    ...(docId ? { docId } : {}),
    ...(draftPreview ? { draftPreview: true } : {}),
    ...(pathContext.swaggerRoute ? { swaggerRoute: true } : {}),
    ...(pathContext.documentsRoute ? { documentsRoute: true } : {}),
  };
}

const documentsApiClient = new LocodeApiClient();

function getRuntimeHashSearch(hash: string): { search: string; pathContext: RuntimeRouteContext } {
  if (!hash) {
    return { search: '', pathContext: {} };
  }
  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryIndex = rawHash.indexOf('?');
  if (queryIndex < 0) {
    return { search: '', pathContext: parseRuntimePathContext(rawHash) };
  }
  return {
    search: rawHash.slice(queryIndex),
    pathContext: parseRuntimePathContext(rawHash.slice(0, queryIndex)),
  };
}

function appendRuntimePageParams(
  result: Record<string, string>,
  search: string,
  stripLegacyApplicationIdKey: boolean,
): void {
  if (!search) {
    return;
  }
  const params = new URLSearchParams(search);
  for (const key of [...RUNTIME_ROUTE_QUERY_KEYS, ...SENSITIVE_RUNTIME_QUERY_KEYS]) {
    params.delete(key);
  }
  if (stripLegacyApplicationIdKey) {
    params.delete('id');
  }
  for (const [key, value] of params.entries()) {
    result[key] = value;
  }
}

function readRuntimePageParams(
  search = window.location.search,
  pathname = window.location.pathname,
  hash = window.location.hash,
): Record<string, string> {
  const pathContext = parseRuntimePathContext(pathname);
  const hashSearch = getRuntimeHashSearch(hash);
  const searchParams = new URLSearchParams(search);
  const hashParams = new URLSearchParams(hashSearch.search);
  const shouldStripSearchId =
    !pathContext.applicationId &&
    !hashSearch.pathContext.applicationId &&
    !searchParams.get('applicationId')?.trim() &&
    Boolean(searchParams.get('id')?.trim());
  const shouldStripHashId =
    !pathContext.applicationId &&
    !hashSearch.pathContext.applicationId &&
    !hashParams.get('applicationId')?.trim() &&
    Boolean(hashParams.get('id')?.trim());
  const pageParams: Record<string, string> = {};

  appendRuntimePageParams(pageParams, search, shouldStripSearchId);
  appendRuntimePageParams(pageParams, hashSearch.search, shouldStripHashId);
  return pageParams;
}

function toLocodeShellContext(routeContext: RuntimeRouteContext): LocodeShellContext {
  return {
    source: 'locode',
    ...(routeContext.applicationId ? { projectId: routeContext.applicationId } : {}),
    ...(routeContext.applicationId ? { applicationId: routeContext.applicationId } : {}),
    ...(routeContext.unit ? { bootstrapTopUnit: routeContext.unit } : {}),
    ...(routeContext.token ? { bootstrapToken: routeContext.token } : {}),
  };
}

function persistRuntimeAuthContext(routeContext: RuntimeRouteContext): void {
  if (!routeContext.token && !routeContext.unit && !routeContext.applicationId) {
    return;
  }
  setLocodeBootstrapAuth({
    ...(routeContext.token ? { accessToken: routeContext.token } : {}),
    ...(routeContext.unit ? { topUnit: routeContext.unit } : {}),
    ...(routeContext.applicationId ? { applicationId: routeContext.applicationId } : {}),
  });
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
  location: Location,
  navigate: NavigateFunction,
): void {
  navigate(
    {
      pathname: buildRuntimePagePath(applicationId, pageId),
      search: buildRuntimePageSearch(location.search),
      hash: '',
    },
    { replace: true },
  );
}

function serializeRuntimePageParams(params: Record<string, string> | undefined): string {
  if (!params || Object.keys(params).length === 0) {
    return '';
  }
  return JSON.stringify(
    Object.keys(params)
      .sort()
      .reduce<Record<string, string>>((output, key) => {
        output[key] = params[key] ?? '';
        return output;
      }, {}),
  );
}

function buildRuntimeRouteIdentity(
  routeContext: RuntimeRouteContext,
  pageParams?: Record<string, string>,
): string {
  return [
    routeContext.directPageRoute ? 'direct' : 'app',
    routeContext.draftPreview ? 'draft' : 'definition',
    routeContext.applicationId ?? '',
    routeContext.pageId ?? '',
    serializeRuntimePageParams(pageParams),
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

export function App() {
  const locale = useCurrentLocale();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const routeContext = useMemo(
    () =>
      parseRuntimeRouteContext(
        location.search || window.location.search,
        location.pathname,
        location.hash,
        window.location.pathname,
      ),
    [location.hash, location.pathname, location.search],
  );
  const directPageRoute = routeContext.directPageRoute === true;
  const documentsRoute = routeContext.documentsRoute === true;

  const runtimePageParams = useMemo(
    () =>
      readRuntimePageParams(
        location.search || window.location.search,
        location.pathname,
        location.hash,
      ),
    [location.hash, location.pathname, location.search],
  );
  const locodeContext = useMemo(
    () => toLocodeShellContext(routeContext),
    [routeContext.applicationId, routeContext.token, routeContext.unit],
  );
  const routeIdentity = useMemo(
    () => buildRuntimeRouteIdentity(routeContext, runtimePageParams),
    [
      routeContext.applicationId,
      routeContext.draftPreview,
      routeContext.directPageRoute,
      routeContext.pageId,
      runtimePageParams,
    ],
  );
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

  useLayoutEffect(() => {
    if (!routeContext.token && !routeContext.unit) {
      return;
    }
    persistRuntimeAuthContext(routeContext);
    scrubSensitiveRuntimeAuthParamsFromUrl();
  }, [routeContext]);

  const [applicationPreload, setApplicationPreload] = useState<ApplicationPreloadState>({
    loading: Boolean(routeContext.applicationId && !directPageRoute && !documentsRoute),
  });
  const [loginRequired, setLoginRequired] = useState(false);
  const [sessionRevision, setSessionRevision] = useState(0);
  const applicationAuthContext = useMemo(
    () => ({
      ...locodeContext,
      ...(applicationPreload.application?.topUnit
        ? { bootstrapTopUnit: applicationPreload.application.topUnit }
        : {}),
    }),
    [locodeContext, applicationPreload.application?.topUnit],
  );
  const auth = useLocodeAuth(applicationAuthContext, {
    listenUnauthorized: false,
    loadDirectories: false,
    enabled:
      directPageRoute ||
      documentsRoute ||
      !routeContext.applicationId ||
      (applicationPreload.applicationId === routeContext.applicationId &&
        !applicationPreload.loading),
  });
  const authRef = useRef(auth);
  authRef.current = auth;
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
  const resourceApplicationId = routeContext.applicationId ?? loadState.pageDetail?.applicationId;
  const gatewayExecutor = useMemo(
    () =>
      createLocodeGatewayExecutor(undefined, {
        applicationId: resourceApplicationId,
        kind: 'resource',
      }),
    [resourceApplicationId],
  );
  const gatewayDownloader = useMemo(
    () =>
      createLocodeGatewayDownloader(undefined, {
        applicationId: resourceApplicationId,
        kind: 'resource',
      }),
    [resourceApplicationId],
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
  const runtimeShellApplicationId =
    loadState.applicationId ??
    loadState.pageDetail?.applicationId ??
    applicationPreload.applicationId ??
    routeContext.applicationId;
  const capabilityStore = useCapabilityStore(
    auth.state.status === 'authenticated' ? auth.state.user : undefined,
    resolveCapabilityTenant(
      runtimeShellApplicationId,
      applicationPreload.application,
      loadState.application,
      loadState.pageDetail,
    ),
    runtimeShellApplicationId,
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
    !applicationPreload.loading &&
    runtimeShellApplicationId === routeContext.applicationId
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
      const cacheKey = `${resourceApplicationId ?? ''}:${routeContext.draftPreview ? 'draft' : 'definition'}:${normalizedFileId}`;
      const cached = runtimePageCacheRef.current.get(cacheKey);
      if (cached) {
        return cached;
      }
      const cache = runtimePageCacheRef.current;
      while (cache.size >= 64) cache.delete(cache.keys().next().value!);
      const loading = loadRuntimePageDetailForRoute(normalizedFileId, resourceApplicationId)
        .then((detail) => {
          if (runtimePageCacheRef.current === cache && cache.get(cacheKey) === loading) {
            const canonicalKey = `${resourceApplicationId ?? ''}:${routeContext.draftPreview ? 'draft' : 'definition'}:${detail.pageId ?? normalizedFileId}`;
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
      resourceApplicationId,
      directPageRoute,
      applicationPreload.application?.appSetUp?.frameworkPage,
    ],
  );

  useEffect(() => {
    if (!routeContext.applicationId || directPageRoute || documentsRoute) {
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
    directPageRoute,
    documentsRoute,
    routeContext.applicationId,
    auth.state.user?.userCode,
    sessionRevision,
  ]);

  // 未登录时按应用所属租户拉取企业登录目录，替代全局 LDAP 目录列表
  useEffect(() => {
    const topUnit =
      loginRequired &&
      routeContext.applicationId &&
      applicationPreload.applicationId === routeContext.applicationId
        ? applicationPreload.application?.topUnit?.trim() || undefined
        : undefined;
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
  }, [applicationPreload, loginRequired, loginDirectoriesClient, routeContext.applicationId]);

  useEffect(() => {
    if (routeContext.swaggerRoute) {
      document.title = applicationsText('apiDocumentTitle', {
        value0:
          runtimeShellApplicationName ??
          routeContext.applicationId ??
          applicationsText('application'),
      });
      return;
    }
    if (directPageRoute && loadState.page?.name) {
      document.title = loadState.page.name;
      return;
    }
    if (documentsRoute) {
      document.title = applicationsText('helpDocumentTitle', {
        value0:
          runtimeShellApplicationName ??
          routeContext.applicationId ??
          applicationsText('application'),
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
    if (auth.state.status === 'checking' || loginRequired) {
      return;
    }
    if (routeContext.applicationId && applicationPreload.loading) return;
    if (routeContext.swaggerRoute || documentsRoute) {
      setLoadState({ loading: false });
      return;
    }
    if (!routeContext.pageId && !routeContext.applicationId) {
      return;
    }

    let cancelled = false;
    setLoadState((previous) => {
      const previousApplicationId = previous.applicationId ?? previous.pageDetail?.applicationId;
      const isSameApplication =
        Boolean(routeContext.applicationId) && previousApplicationId === routeContext.applicationId;
      const isSamePreviewSource =
        Boolean(previous.draftPreview) === Boolean(routeContext.draftPreview);
      const shouldKeepPreviousPage =
        isSamePreviewSource && (directPageRoute ? Boolean(previous.page) : isSameApplication);
      if (!shouldKeepPreviousPage) {
        return { loading: true };
      }
      return {
        loading: true,
        ...(previous.page ? { page: previous.page } : {}),
        ...(previous.pageDetail ? { pageDetail: previous.pageDetail } : {}),
        ...(previous.application ? { application: previous.application } : {}),
        ...(previous.pageId ? { pageId: previous.pageId } : {}),
        ...(previous.applicationId ? { applicationId: previous.applicationId } : {}),
        ...(previous.topUnit ? { topUnit: previous.topUnit } : {}),
        ...(previous.pageParams ? { pageParams: previous.pageParams } : {}),
        ...(previous.draftPreview ? { draftPreview: true } : {}),
      };
    });

    async function loadRuntimeTarget() {
      try {
        let pageDetail: LocodeRuntimePageDetail;
        let application = applicationPreload.application;
        let resolvedApplicationId = routeContext.applicationId;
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
          resolvedApplicationId = directPageRoute
            ? undefined
            : (resolvedApplicationId ?? pageDetail.applicationId);
          if (!directPageRoute && !application && resolvedApplicationId) {
            application = await loadLocodeRuntimeApplication(resolvedApplicationId).catch(
              () => undefined,
            );
          }
        } else {
          if (!application) {
            throw new Error(applicationsText('applicationInformationFailedToLoad'));
          }
          resolvedPageId = getApplicationEntryPageId(application);
          if (!resolvedPageId && resolvedApplicationId) {
            const modules = await loadApplicationMenuModules(resolvedApplicationId);
            resolvedPageId = findFirstApplicationMenuPageId(modules, resolvedApplicationId);
          }
          if (!resolvedPageId) {
            if (!cancelled)
              setLoadState({
                loading: false,
                emptyEntry: true,
                application,
                ...(resolvedApplicationId ? { applicationId: resolvedApplicationId } : {}),
                ...(application.topUnit ? { topUnit: application.topUnit } : {}),
              });
            return;
          }
          const frameworkRef = readApplicationPageReference(application.appSetUp?.frameworkPage);
          if (frameworkRef?.source === 'platform' && frameworkRef.id === resolvedPageId) {
            throw new Error(applicationsText('applicationFrameworkRecursiveTarget'));
          }
          replaceApplicationEntryUrl(resolvedPageId, resolvedApplicationId!, location, navigate);
          return;
        }

        const topUnit = pageDetail.topUnit ?? application?.topUnit ?? routeContext.unit;
        if (!cancelled) {
          const cache = runtimePageCacheRef.current;
          const scope = routeContext.applicationId ?? pageDetail.applicationId ?? '';
          const source = routeContext.draftPreview ? 'draft' : 'definition';
          const loaded = Promise.resolve(pageDetail.schema);
          for (const id of new Set([resolvedPageId, routeContext.pageId])) {
            if (!id) continue;
            const key = `${scope}:${source}:${id}`;
            if (!cache.has(key) && cache.size >= 64) cache.delete(cache.keys().next().value!);
            cache.set(key, loaded);
          }
          setLoadState({
            loading: false,
            page: pageDetail.schema,
            pageDetail,
            ...(resolvedPageId ? { pageId: resolvedPageId } : {}),
            ...(resolvedApplicationId ? { applicationId: resolvedApplicationId } : {}),
            ...(topUnit ? { topUnit } : {}),
            ...(application ? { application } : {}),
            pageParams: runtimePageParams,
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
          setLoadState({ loading: false, error: extractErrorMessage(error), errorKind });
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
    loginRequired,
    applicationPreload.loading,
    applicationPreload.application,
    applicationPreload.error,
    applicationPreload.failure,
    directPageRoute,
    documentsRoute,
    location,
    loadRuntimePageDetailForRoute,
    navigate,
    routeContext.applicationId,
    routeContext.draftPreview,
    routeContext.pageId,
    routeContext.swaggerRoute,
    routeContext.unit,
    runtimePageParams,
  ]);

  const loadedRuntimeSurface = loadState.pageDetail?.surface ?? loadState.page?.surface;
  const loadedRuntimeRouteIdentity = useMemo(() => {
    if (!loadState.page) {
      return undefined;
    }
    return buildRuntimeRouteIdentity(
      {
        ...(loadState.applicationId ? { applicationId: loadState.applicationId } : {}),
        ...(loadState.pageId ? { pageId: loadState.pageId } : {}),
        ...(loadState.draftPreview ? { draftPreview: true } : {}),
        ...(directPageRoute ? { directPageRoute: true } : {}),
      },
      loadState.pageParams,
    );
  }, [
    directPageRoute,
    loadState.applicationId,
    loadState.draftPreview,
    loadState.page,
    loadState.pageId,
    loadState.pageParams,
  ]);
  const currentMobilePageCacheEntry = useMemo<MobilePageCacheEntry | undefined>(() => {
    if (
      loadState.loading ||
      !loadState.page ||
      !loadedRuntimeRouteIdentity ||
      loadedRuntimeSurface !== 'mobile'
    ) {
      return undefined;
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
      ...(loadState.pageParams ? { pageParams: loadState.pageParams } : {}),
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
    loadState.pageParams,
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
      const sameScopeEntries = previous.filter((entry) => {
        if (currentMobilePageCacheEntry.directPageRoute) {
          return entry.directPageRoute;
        }
        return (
          !entry.directPageRoute &&
          entry.applicationId === currentMobilePageCacheEntry.applicationId
        );
      });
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
  const loadingMobilePreviousRouteIdentity = useMemo(() => {
    if (!loadState.loading || !loadState.page || loadedRuntimeSurface !== 'mobile') {
      return undefined;
    }
    return buildRuntimeRouteIdentity(
      {
        ...(loadState.applicationId ? { applicationId: loadState.applicationId } : {}),
        ...(loadState.pageId ? { pageId: loadState.pageId } : {}),
        ...(loadState.draftPreview ? { draftPreview: true } : {}),
        ...(directPageRoute ? { directPageRoute: true } : {}),
      },
      loadState.pageParams,
    );
  }, [
    directPageRoute,
    loadState.applicationId,
    loadState.draftPreview,
    loadState.loading,
    loadState.page,
    loadState.pageId,
    loadState.pageParams,
    loadedRuntimeSurface,
  ]);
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
    !directPageRoute &&
    !documentsRoute &&
    (applicationPreload.applicationId !== routeContext.applicationId || applicationPreload.loading);

  const loginTopUnit =
    routeContext.applicationId && applicationPreload.applicationId === routeContext.applicationId
      ? applicationPreload.application?.topUnit?.trim() || undefined
      : undefined;
  const tenantLoginDirectoriesForUnit =
    tenantLoginDirectories && loginTopUnit && tenantLoginDirectories.topUnit === loginTopUnit
      ? tenantLoginDirectories
      : undefined;
  const isTenantLoginDirectoriesPending =
    loginRequired && tenantLoginDirectoriesForUnit?.status === 'loading';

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

  if (documentsRoute && routeContext.applicationId) {
    const sessionUser = auth.state.status === 'authenticated' ? auth.state.user! : undefined;
    const sessionUserAvatarUrl = resolveLocodeUserAvatarUrl(sessionUser);
    const documentsUser = sessionUser
      ? {
          displayName: sessionUser.displayName,
          ...(sessionUserAvatarUrl ? { avatarUrl: sessionUserAvatarUrl } : {}),
        }
      : undefined;
    const documentsTopUnit =
      auth.state.status === 'authenticated'
        ? (auth.state.loginInfo?.topUnit ?? routeContext.unit)
        : routeContext.unit;
    return (
      <Layout className="documents-shell">
        <DocumentsShell
          status={auth.state.status}
          user={documentsUser}
          onLogout={logout}
          onLogin={() => {
            navigate({ pathname: '/', search: location.search, hash: '' });
          }}
          applicationId={routeContext.applicationId}
          applicationName={runtimeShellApplicationName}
          initialDocumentId={routeContext.docId}
          clientAdapter={documentsApiClient}
          topUnit={documentsTopUnit}
          userCode={sessionUser?.userCode}
        />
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
            applicationId={runtimeShellApplicationId}
            topUnit={loginTopUnit}
            draftPreview={routeContext.draftPreview}
            fetcher={loginFetch}
            gatewayExecutor={createLocodeGatewayExecutor(loginClient, {
              applicationId: resourceApplicationId,
              kind: 'resource',
            })}
            gatewayDownloader={createLocodeGatewayDownloader(loginClient, {
              applicationId: resourceApplicationId,
              kind: 'resource',
            })}
            fileLoader={async (id) =>
              (
                await loadLocodeRuntimePageDetail(id, loginClient, {
                  applicationId: resourceApplicationId,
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

  // Authenticated, no runtime target — show 404 page
  if (!routeContext.pageId && !routeContext.applicationId) {
    return (
      <>
        <ApplicationHeader
          user={auth.state.user!}
          onLogout={logout}
          onLogin={requestLogin}
          title={applicationsText('locodePlatform')}
        />
        <div className="runtime-center runtime-center-with-header">
          <Result
            status="404"
            title="404"
            subTitle={applicationsText('noApplicationEntryFoundProvideApplicationIdOr')}
          />
        </div>
      </>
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
  const runtimeViewParams = loadState.pageParams ?? runtimePageParams;
  const sourceIssueNo = runtimeViewParams.sourceIssueNo;
  const sourceIssueTaskId = runtimeViewParams.sourceIssueTaskId;
  const sourceIdeOrigin = runtimeViewParams.sourceIdeOrigin;
  const issueReturnAction =
    runtimeShellApplicationId && runtimeShellPageId && sourceIssueNo && sourceIssueTaskId ? (
      <Space className={`runtime-issue-actions ${directPageRoute ? 'is-floating' : 'is-header'}`}>
        <Button
          size="small"
          onClick={() =>
            returnToIssue(runtimeShellApplicationId, sourceIssueTaskId, sourceIdeOrigin)
          }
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
  const renderRuntimePageShell = (phase: MobileRouteTransitionPhase) => {
    const transitionClassName = getMobileRouteTransitionClassName(
      loadedRuntimeSurface,
      mobileRouteTransitionDirection,
      phase,
    );
    const className = [
      'runtime-page-shell',
      directPageRoute ? 'runtime-direct-page-shell' : '',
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
    const shellStyle = getRuntimePageShellStyle(loadState.page);
    const reactPageSource = loadState.pageDetail?.reactPageSource;
    const reactPageProject = loadState.pageDetail?.reactPageProject;

    return (
      <main
        key={key}
        className={className}
        style={shellStyle}
        data-runtime-mobile-transition={
          transitionClassName ? `${phase}:${mobileRouteTransitionDirection}` : undefined
        }
      >
        {issueReturnAction}
        <h1 className="runtime-page-title">
          {loadState.page?.name ??
            loadState.application?.appName ??
            applicationsText('applicationPage')}
        </h1>
        <RuntimeAccessBoundary
          key={`${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}:${loadedRuntimeRouteIdentity ?? routeIdentity}`}
          pageName={loadState.page?.name}
          fetcher={runtimeFetch}
          gatewayExecutor={gatewayExecutor}
          gatewayDownloader={gatewayDownloader}
          fileLoader={fileLoader}
          onBack={() => navigate(-1)}
          onLogin={requestLogin}
        >
          {(access) =>
            reactPageSource !== undefined ? (
              <Suspense fallback={<RuntimeSpin description={applicationsText('loadingPage')} />}>
                <ReactPageRuntimeView
                  key={`${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}:${loadedRuntimeRouteIdentity ?? routeIdentity}`}
                  source={reactPageProject?.source ?? reactPageSource}
                  entryFileName={reactPageProject?.entryFileName}
                  modules={reactPageProject?.modules}
                  fileName={`${loadState.page?.name ?? loadState.pageId ?? 'react-page'}.page.tsx`}
                  pageId={loadState.pageId ?? loadState.page?.id}
                  appId={directPageRoute ? undefined : runtimeShellApplicationId}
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
                fetcher={access.fetcher}
                gatewayExecutor={access.gatewayExecutor!}
                gatewayDownloader={access.gatewayDownloader}
                {...(!directPageRoute && runtimeShellApplicationId
                  ? { applicationId: runtimeShellApplicationId }
                  : {})}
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
      entry.directPageRoute ? 'runtime-direct-page-shell' : '',
      transitionClassName,
      visible ? '' : 'runtime-mobile-route-cache-hidden',
    ]
      .filter(Boolean)
      .join(' ');
    const routeResult = active ? mobileRouteResultsRef.current.get(entry.routeIdentity) : undefined;
    const shellStyle = getRuntimePageShellStyle(entry.page);

    return (
      <main
        key={entry.routeIdentity}
        className={className}
        style={shellStyle}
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
        {issueReturnAction}
        <h1 className="runtime-page-title">
          {entry.page.name ?? entry.application?.appName ?? applicationsText('applicationPage')}
        </h1>
        <RuntimeAccessBoundary
          key={`${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}:${entry.routeIdentity}`}
          pageName={entry.page.name}
          fetcher={runtimeFetch}
          gatewayExecutor={gatewayExecutor}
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
              {...(!entry.directPageRoute && entry.applicationId
                ? { applicationId: entry.applicationId }
                : {})}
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
    const scopedEntries = mobilePageCacheEntries.filter((entry) => {
      if (activeEntry.directPageRoute) {
        return entry.directPageRoute;
      }
      return !entry.directPageRoute && entry.applicationId === activeEntry.applicationId;
    });
    const entries = scopedEntries.some((entry) => entry.routeIdentity === activeEntry.routeIdentity)
      ? scopedEntries
      : [...scopedEntries, activeEntry];

    return (
      <div className="runtime-mobile-route-cache" data-runtime-mobile-route-cache="true">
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

  if (loadState.loading || (!loadState.page && !loadState.error && !loadState.emptyEntry)) {
    if (shouldRenderCachedMobileRoute && cachedMobileRouteEntry) {
      if (directPageRoute) {
        return renderMobileRouteCache(cachedMobileRouteEntry, 'enter');
      }

      return (
        <ApplicationRuntimeLayout
          configuration={applicationPreload.application?.appSetUp}
          key={`${runtimeShellApplicationId}:${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}`}
          frameworkPage={
            defaultUnconfiguredPageReference(
              applicationPreload.application?.appSetUp?.frameworkPage,
              DEFAULT_FRAMEWORK_PAGE_REFERENCE,
            ) as ApplicationPageReference
          }
          roleRuntime={{
            applicationId: runtimeShellApplicationId,
            topUnit: imApplication?.topUnit,
            draftPreview: routeContext.draftPreview,
            fetcher: runtimeFetch,
            gatewayExecutor,
            gatewayDownloader,
            fileLoader,
            params: runtimePageParams,
          }}
          imEnabled={imConfig.enabled}
          imPlacement={imConfig.placement}
          topUnit={imApplication?.topUnit}
          applicationId={runtimeShellApplicationId}
          applicationName={runtimeShellApplicationName}
          logoFileId={runtimeShellLogoFileId}
          currentPageId={runtimeShellPageId}
          onCurrentMenuNameChange={handleCurrentMenuNameChange}
          user={auth.state.user!}
          onLogout={logout}
          onLogin={requestLogin}
        >
          {renderMobileRouteCache(cachedMobileRouteEntry, 'enter')}
        </ApplicationRuntimeLayout>
      );
    }

    if (shouldRenderMobileExitingPage) {
      if (cachedMobilePreviousEntry) {
        if (directPageRoute) {
          return renderMobileRouteCache(cachedMobilePreviousEntry, 'exit');
        }

        return (
          <ApplicationRuntimeLayout
            configuration={applicationPreload.application?.appSetUp}
            key={`${runtimeShellApplicationId}:${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}`}
            frameworkPage={
              defaultUnconfiguredPageReference(
                applicationPreload.application?.appSetUp?.frameworkPage,
                DEFAULT_FRAMEWORK_PAGE_REFERENCE,
              ) as ApplicationPageReference
            }
            roleRuntime={{
              applicationId: runtimeShellApplicationId,
              topUnit: imApplication?.topUnit,
              draftPreview: routeContext.draftPreview,
              fetcher: runtimeFetch,
              gatewayExecutor,
              gatewayDownloader,
              fileLoader,
              params: runtimePageParams,
            }}
            imEnabled={imConfig.enabled}
            imPlacement={imConfig.placement}
            topUnit={imApplication?.topUnit}
            applicationId={runtimeShellApplicationId}
            applicationName={runtimeShellApplicationName}
            logoFileId={runtimeShellLogoFileId}
            currentPageId={runtimeShellPageId}
            onCurrentMenuNameChange={handleCurrentMenuNameChange}
            user={auth.state.user!}
            onLogout={logout}
            onLogin={requestLogin}
          >
            {renderMobileRouteCache(cachedMobilePreviousEntry, 'exit')}
          </ApplicationRuntimeLayout>
        );
      }

      if (directPageRoute) {
        return renderRuntimePageShell('exit');
      }

      return (
        <ApplicationRuntimeLayout
          configuration={applicationPreload.application?.appSetUp}
          key={`${runtimeShellApplicationId}:${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}`}
          frameworkPage={
            defaultUnconfiguredPageReference(
              applicationPreload.application?.appSetUp?.frameworkPage,
              DEFAULT_FRAMEWORK_PAGE_REFERENCE,
            ) as ApplicationPageReference
          }
          roleRuntime={{
            applicationId: runtimeShellApplicationId,
            topUnit: imApplication?.topUnit,
            draftPreview: routeContext.draftPreview,
            fetcher: runtimeFetch,
            gatewayExecutor,
            gatewayDownloader,
            fileLoader,
            params: runtimePageParams,
          }}
          imEnabled={imConfig.enabled}
          imPlacement={imConfig.placement}
          topUnit={imApplication?.topUnit}
          applicationId={runtimeShellApplicationId}
          applicationName={runtimeShellApplicationName}
          logoFileId={runtimeShellLogoFileId}
          currentPageId={runtimeShellPageId}
          onCurrentMenuNameChange={handleCurrentMenuNameChange}
          user={auth.state.user!}
          onLogout={logout}
          onLogin={requestLogin}
        >
          {renderRuntimePageShell('exit')}
        </ApplicationRuntimeLayout>
      );
    }

    if (directPageRoute) {
      return (
        <div className="runtime-direct-page-shell">
          <RuntimeSpin description={applicationsText('loadingPage')} />
        </div>
      );
    }

    return (
      <ApplicationRuntimeLayout
        configuration={applicationPreload.application?.appSetUp}
        key={`${runtimeShellApplicationId}:${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}`}
        frameworkPage={
          defaultUnconfiguredPageReference(
            applicationPreload.application?.appSetUp?.frameworkPage,
            DEFAULT_FRAMEWORK_PAGE_REFERENCE,
          ) as ApplicationPageReference
        }
        roleRuntime={{
          applicationId: runtimeShellApplicationId,
          topUnit: imApplication?.topUnit,
          draftPreview: routeContext.draftPreview,
          fetcher: runtimeFetch,
          gatewayExecutor,
          gatewayDownloader,
          fileLoader,
          params: runtimePageParams,
        }}
        imEnabled={imConfig.enabled}
        imPlacement={imConfig.placement}
        topUnit={imApplication?.topUnit}
        applicationId={runtimeShellApplicationId}
        applicationName={runtimeShellApplicationName}
        logoFileId={runtimeShellLogoFileId}
        currentPageId={runtimeShellPageId}
        onCurrentMenuNameChange={handleCurrentMenuNameChange}
        user={auth.state.user!}
        onLogout={logout}
        onLogin={requestLogin}
      >
        <RuntimeSpin description={applicationsText('loadingPage')} />
      </ApplicationRuntimeLayout>
    );
  }

  if (loadState.error || !loadState.page) {
    if (directPageRoute) {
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

    return (
      <ApplicationRuntimeLayout
        configuration={applicationPreload.application?.appSetUp}
        key={`${runtimeShellApplicationId}:${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}`}
        frameworkPage={
          defaultUnconfiguredPageReference(
            applicationPreload.application?.appSetUp?.frameworkPage,
            DEFAULT_FRAMEWORK_PAGE_REFERENCE,
          ) as ApplicationPageReference
        }
        roleRuntime={{
          applicationId: runtimeShellApplicationId,
          topUnit: imApplication?.topUnit,
          draftPreview: routeContext.draftPreview,
          fetcher: runtimeFetch,
          gatewayExecutor,
          gatewayDownloader,
          fileLoader,
          params: runtimePageParams,
        }}
        imEnabled={imConfig.enabled}
        imPlacement={imConfig.placement}
        topUnit={imApplication?.topUnit}
        applicationId={runtimeShellApplicationId}
        applicationName={runtimeShellApplicationName}
        logoFileId={runtimeShellLogoFileId}
        currentPageId={runtimeShellPageId}
        onCurrentMenuNameChange={handleCurrentMenuNameChange}
        user={auth.state.user!}
        onLogout={logout}
        onLogin={requestLogin}
      >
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
        </div>
      </ApplicationRuntimeLayout>
    );
  }

  if (currentMobilePageCacheEntry) {
    if (directPageRoute) {
      return renderMobileRouteCache(currentMobilePageCacheEntry, 'enter');
    }

    return (
      <ApplicationRuntimeLayout
        configuration={applicationPreload.application?.appSetUp}
        key={`${runtimeShellApplicationId}:${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}`}
        frameworkPage={
          defaultUnconfiguredPageReference(
            applicationPreload.application?.appSetUp?.frameworkPage,
            DEFAULT_FRAMEWORK_PAGE_REFERENCE,
          ) as ApplicationPageReference
        }
        roleRuntime={{
          applicationId: runtimeShellApplicationId,
          topUnit: imApplication?.topUnit,
          draftPreview: routeContext.draftPreview,
          fetcher: runtimeFetch,
          gatewayExecutor,
          gatewayDownloader,
          fileLoader,
          params: runtimePageParams,
        }}
        imEnabled={imConfig.enabled}
        imPlacement={imConfig.placement}
        topUnit={imApplication?.topUnit}
        applicationId={runtimeShellApplicationId}
        applicationName={runtimeShellApplicationName}
        logoFileId={runtimeShellLogoFileId}
        currentPageId={runtimeShellPageId}
        onCurrentMenuNameChange={handleCurrentMenuNameChange}
        user={auth.state.user!}
        onLogout={logout}
        onLogin={requestLogin}
      >
        {renderMobileRouteCache(currentMobilePageCacheEntry, 'enter')}
      </ApplicationRuntimeLayout>
    );
  }

  if (directPageRoute) {
    return renderRuntimePageShell('enter');
  }

  return (
    <ApplicationRuntimeLayout
      configuration={applicationPreload.application?.appSetUp}
      key={`${runtimeShellApplicationId}:${auth.state.user?.userCode ?? 'guest'}:${sessionRevision}`}
      frameworkPage={
        defaultUnconfiguredPageReference(
          applicationPreload.application?.appSetUp?.frameworkPage,
          DEFAULT_FRAMEWORK_PAGE_REFERENCE,
        ) as ApplicationPageReference
      }
      roleRuntime={{
        applicationId: runtimeShellApplicationId,
        topUnit: imApplication?.topUnit,
        draftPreview: routeContext.draftPreview,
        fetcher: runtimeFetch,
        gatewayExecutor,
        gatewayDownloader,
        fileLoader,
        params: runtimePageParams,
      }}
      imEnabled={imConfig.enabled}
      imPlacement={imConfig.placement}
      topUnit={imApplication?.topUnit}
      applicationId={runtimeShellApplicationId}
      applicationName={runtimeShellApplicationName}
      logoFileId={runtimeShellLogoFileId}
      currentPageId={runtimeShellPageId}
      onCurrentMenuNameChange={handleCurrentMenuNameChange}
      user={auth.state.user!}
      onLogout={logout}
      onLogin={requestLogin}
    >
      {renderRuntimePageShell('enter')}
    </ApplicationRuntimeLayout>
  );
}
