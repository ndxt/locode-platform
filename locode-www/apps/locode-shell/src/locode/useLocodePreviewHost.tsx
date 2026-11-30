import { buildPlatformPageUrl, platformBasePath } from '../../../documents/site-path';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { shellText, shellError } from './i18n';
import { resolveAgentApiPath } from '@local/claude-code-agent-locode-bridge';
import {
  IndexedDBFileSystemAdapter,
  type IdeHistoryOwner,
  type VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import {
  applicationImSettingsChanges,
  type ApplicationImSettingsSaved,
} from '@shenbi/editor-plugin-app-settings';
import { readPersistedMcpActivitySequence } from '@shenbi/editor-plugin-mcp-activity';
import type { CodexMcpStatus } from '@shenbi/editor-ui';
import type React from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  getOrCreateLocodeMcpStatusScope,
  regenerateLocodeMcpStatusScope,
} from '../../../preview/src/locode/codex-mcp-setup';
import { LocodeLoginBackground } from '../../../preview/src/locode/LocodeLoginBackground';
import { LocodeLoginDialog } from '../../../preview/src/locode/LocodeLoginDialog';
import { LocodeRecoverDialog } from '../../../preview/src/locode/LocodeRecoverDialog';
import { LocodeRegisterDialog } from '../../../preview/src/locode/LocodeRegisterDialog';
import { LocodeSetPassDialog } from '../../../preview/src/locode/LocodeSetPassDialog';
import type { ActiveProjectConfig } from '../../../preview/src/constants';
import { recordRecentProject } from '../../../preview/src/recent-project-history';
import type { LocodeApplicationListItem, LocodeTenantOption } from './application';
import {
  getLocodePersonalAppSet,
  listLocodeApplications,
  listLocodeUserTenants,
  saveLocodePersonalAppSet,
} from './application';
import { isPasswordExpiredError, useLocodeAuth } from './auth';
import { LocodeAuthUnavailable } from './LocodeAuthUnavailable';
import {
  getCachedUserCode,
  LocodeApiClient,
  resolveLocodeApiPrefix,
  resolveLocodeTenantRole,
} from './client';
import type { LocodeShellContext } from './context';
import { draftDigestMigration } from './draft-digest';
import type { LocodeExternalWorkspaceChange } from './external-workspace-change';
import {
  createLocodeMcpActivityBatch,
  readRealtimeMcpActivities,
  type LocodeMcpActivityBatch,
} from './mcp-realtime-activity';
import { ensureLocodeProjectBootstrap } from './project-bootstrap';
import type { LocodeApplicationDetail } from './store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';

interface LocodeDialogOptions {
  closable?: boolean;
  maskClosable?: boolean;
  maskContent?: React.ReactNode;
  maskStyle?: React.CSSProperties;
  panelStyle?: React.CSSProperties;
  showCloseButton?: boolean;
  maxWidth?: number;
  content: React.ReactNode;
}

interface UseLocodePreviewHostOptions {
  context: LocodeShellContext;
  custom: (options: LocodeDialogOptions) => void;
  closeCustom: () => void;
  notifyWarning: (message: string) => void;
  mcpStatusToken?: string | undefined;
}

type ImportMetaWithMcpStatusToken = ImportMeta & {
  env?: { VITE_LOCODE_MCP_STATUS_TOKEN?: string | undefined };
};

type LocodeAuthDialogView = 'login' | 'register' | 'forgot' | 'setPassword';
const LOCODE_LAST_SELECTED_TOP_UNIT_KEY = 'locode.lastSelectedTopUnit';
const LOCODE_MCP_CONNECTION_TTL_MS = 75_000;
const LOCODE_MCP_ACTIVITY_TTL_MS = 5_000;
const LOCODE_MCP_REALTIME_RECONNECT_MS = 3_000;
const LOCODE_MCP_REALTIME_UNAVAILABLE_RETRY_MS = 30_000;

interface RealtimeMcpClientState {
  client: Record<string, unknown>;
  receivedAt: number;
  activityReceivedAt?: number | undefined;
}

interface ParsedMcpConnectionClient {
  status: CodexMcpStatus;
  timestamp: number;
  activityTimestamp?: number | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseOptionalJsonRecord(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) {
    return value;
  }
  if (typeof value !== 'string' || !value.trim()) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function createDisconnectedCodexMcpStatus(): CodexMcpStatus {
  return { connected: false, active: false };
}

function selectCodexMcpStatus(recentClients: ParsedMcpConnectionClient[]): CodexMcpStatus {
  recentClients.sort((left, right) => right.timestamp - left.timestamp);
  const activeClients = recentClients
    .filter((client) => client.status.active)
    .sort((left, right) => (right.activityTimestamp ?? 0) - (left.activityTimestamp ?? 0));
  return activeClients[0]?.status ?? recentClients[0]?.status ?? createDisconnectedCodexMcpStatus();
}

function createRealtimeMcpClientState(
  client: Record<string, unknown>,
  receivedAt: number,
  previous?: RealtimeMcpClientState,
): RealtimeMcpClientState {
  const lastToolName =
    typeof client.lastToolName === 'string' && client.lastToolName.trim()
      ? client.lastToolName.trim()
      : undefined;
  return {
    client,
    receivedAt,
    ...(client.active !== false && lastToolName
      ? { activityReceivedAt: receivedAt }
      : previous?.activityReceivedAt !== undefined
        ? { activityReceivedAt: previous.activityReceivedAt }
        : {}),
  };
}

function readRealtimeMcpClientsStatus(
  clients: Map<string, RealtimeMcpClientState>,
  now: number,
): CodexMcpStatus {
  const recentClients: ParsedMcpConnectionClient[] = [];
  clients.forEach((client, clientId) => {
    const parsed = readMcpConnectionClient(
      client.client,
      now,
      client.receivedAt,
      client.activityReceivedAt,
    );
    if (!parsed) {
      clients.delete(clientId);
      return;
    }
    recentClients.push(parsed);
  });
  return selectCodexMcpStatus(recentClients);
}

function readNextRealtimeMcpRefreshAt(
  clients: Map<string, RealtimeMcpClientState>,
  now: number,
): number {
  let nextRefreshAt = Number.POSITIVE_INFINITY;
  clients.forEach((state) => {
    const connectionRefreshAt = state.receivedAt + LOCODE_MCP_CONNECTION_TTL_MS + 50;
    if (connectionRefreshAt > now) {
      nextRefreshAt = Math.min(nextRefreshAt, connectionRefreshAt);
    }
    if (state.activityReceivedAt !== undefined) {
      const activityRefreshAt = state.activityReceivedAt + LOCODE_MCP_ACTIVITY_TTL_MS + 50;
      if (activityRefreshAt > now) {
        nextRefreshAt = Math.min(nextRefreshAt, activityRefreshAt);
      }
    }
  });
  return nextRefreshAt;
}

function readRealtimeMcpStatus(
  payload: unknown,
  expectedApplicationId: string,
  expectedStatusScope: string,
  now: number,
  clients: Map<string, RealtimeMcpClientState>,
): CodexMcpStatus | undefined {
  const message = parseOptionalJsonRecord(payload);
  if (message?.type === 'snapshot' && Array.isArray(message.clients)) {
    if (
      message.applicationId !== expectedApplicationId ||
      message.statusScope !== expectedStatusScope
    ) {
      return undefined;
    }
    clients.clear();
    message.clients.filter(isRecord).forEach((client, index) => {
      const clientId =
        typeof client.clientId === 'string' && client.clientId.trim()
          ? client.clientId.trim()
          : `client-${index}`;
      clients.set(clientId, createRealtimeMcpClientState(client, now));
    });
    return readRealtimeMcpClientsStatus(clients, now);
  }
  if (message?.type === 'status' && isRecord(message.status)) {
    if (
      message.status.applicationId !== expectedApplicationId ||
      message.status.statusScope !== expectedStatusScope
    ) {
      return undefined;
    }
    const clientId =
      typeof message.status.clientId === 'string' && message.status.clientId.trim()
        ? message.status.clientId.trim()
        : 'current';
    if (message.status.connected === false) {
      clients.delete(clientId);
    } else {
      clients.set(
        clientId,
        createRealtimeMcpClientState(message.status, now, clients.get(clientId)),
      );
    }
    return readRealtimeMcpClientsStatus(clients, now);
  }
  return undefined;
}

function readRealtimeWorkspaceChange(
  payload: unknown,
  expectedApplicationId: string,
  expectedStatusScope: string,
): LocodeExternalWorkspaceChange | undefined {
  const envelope = parseOptionalJsonRecord(payload);
  const message =
    envelope?.type === 'snapshot' ? parseOptionalJsonRecord(envelope.workspaceChange) : envelope;
  if (message?.type !== 'workspace-change') {
    return undefined;
  }
  const applicationId =
    typeof message.applicationId === 'string' ? message.applicationId.trim() : '';
  const statusScope = typeof message.statusScope === 'string' ? message.statusScope.trim() : '';
  const fileTreeUpdatedAt =
    typeof message.fileTreeUpdatedAt === 'string' ? message.fileTreeUpdatedAt.trim() : '';
  const fileTreeRevision =
    typeof message.fileTreeRevision === 'string' ? message.fileTreeRevision.trim() : '';
  const changeId = typeof message.changeId === 'string' ? message.changeId.trim() : '';
  if (
    !applicationId ||
    applicationId !== expectedApplicationId ||
    !statusScope ||
    statusScope !== expectedStatusScope ||
    !changeId
  ) {
    return undefined;
  }
  const detectedAt =
    typeof message.detectedAt === 'number' && Number.isFinite(message.detectedAt)
      ? message.detectedAt
      : Date.now();
  if (!fileTreeUpdatedAt || !fileTreeRevision) return undefined;
  return {
    applicationId,
    statusScope,
    source: 'locode-mcp-realtime',
    fileTreeUpdatedAt,
    fileTreeRevision,
    changeId,
    reason: 'file-tree-manifest-updated',
    detectedAt,
  };
}

function readMcpConnectionClient(
  value: unknown,
  now: number,
  receivedAt?: number,
  activityReceivedAt?: number,
): ParsedMcpConnectionClient | undefined {
  const client = parseOptionalJsonRecord(value);
  if (client?.connected === false) {
    return undefined;
  }
  const lastSeenAt = client?.lastSeenAt;
  const serverTimestamp = parseMcpTimestamp(lastSeenAt);
  const timestamp = Number.isFinite(receivedAt) ? receivedAt! : serverTimestamp;
  if (!Number.isFinite(timestamp) || now - timestamp > LOCODE_MCP_CONNECTION_TTL_MS) {
    return undefined;
  }
  const normalizedLastSeenAt =
    typeof lastSeenAt === 'string' && lastSeenAt.trim()
      ? lastSeenAt.trim()
      : new Date(Number.isFinite(serverTimestamp) ? serverTimestamp : timestamp).toISOString();
  const lastToolName =
    typeof client?.lastToolName === 'string' && client.lastToolName.trim()
      ? client.lastToolName.trim()
      : undefined;
  const serverActivityTimestamp = parseMcpTimestamp(client?.lastActivityAt);
  const activityTimestamp = Number.isFinite(activityReceivedAt)
    ? activityReceivedAt!
    : serverActivityTimestamp;
  const hasActivityTimestamp = Number.isFinite(activityTimestamp);
  const normalizedLastActivityAt =
    Number.isFinite(serverActivityTimestamp) &&
    typeof client?.lastActivityAt === 'string' &&
    client.lastActivityAt.trim()
      ? client.lastActivityAt.trim()
      : hasActivityTimestamp
        ? new Date(activityTimestamp).toISOString()
        : undefined;
  const activeAllowed = activityReceivedAt !== undefined || client?.active !== false;
  const isActive = Boolean(
    activeAllowed &&
    lastToolName &&
    (hasActivityTimestamp
      ? now - activityTimestamp <= LOCODE_MCP_ACTIVITY_TTL_MS
      : now - timestamp <= LOCODE_MCP_ACTIVITY_TTL_MS),
  );
  return {
    timestamp,
    ...(hasActivityTimestamp ? { activityTimestamp } : {}),
    status: {
      connected: true,
      active: isActive,
      lastSeenAt: normalizedLastSeenAt,
      ...(normalizedLastActivityAt ? { lastActivityAt: normalizedLastActivityAt } : {}),
      ...(lastToolName ? { lastToolName } : {}),
    },
  };
}

function parseMcpTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) return Date.parse(value);
  return Number.NaN;
}

export function resolveAgentWebSocketUrl(
  path: string,
  query: Record<string, string>,
): string | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  const url = new URL(resolveAgentApiPath(path), window.location.href);
  url.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  Object.entries(query).forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });
  return url.toString();
}

export function resolveAgentHttpUrl(path: string): string | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return new URL(resolveAgentApiPath(path), window.location.href).toString();
}

function normalizeTopUnit(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

function readLastSelectedTopUnit(userCode?: string): string | undefined {
  const user = userCode?.trim();
  if (!user || typeof localStorage === 'undefined') return undefined;
  return normalizeTopUnit(
    localStorage.getItem(`${LOCODE_LAST_SELECTED_TOP_UNIT_KEY}:${user}`) ?? undefined,
  );
}

function writeLastSelectedTopUnit(topUnit: string, userCode?: string): void {
  const user = userCode?.trim();
  const tenant = normalizeTopUnit(topUnit);
  if (!user || !tenant || typeof localStorage === 'undefined') return;
  localStorage.setItem(`${LOCODE_LAST_SELECTED_TOP_UNIT_KEY}:${user}`, tenant);
}

export function selectAvailableTopUnit(
  candidates: Array<string | undefined>,
  tenants: LocodeTenantOption[],
  options: { allowUnknownWhenNoTenants?: boolean } = {},
): string | undefined {
  const normalizedCandidates = candidates
    .map((candidate) => normalizeTopUnit(candidate))
    .filter((candidate): candidate is string => Boolean(candidate));
  if (tenants.length > 0) {
    return (
      normalizedCandidates.find((candidate) =>
        tenants.some((tenant) => tenant.topUnit === candidate),
      ) ?? tenants[0]?.topUnit
    );
  }
  return options.allowUnknownWhenNoTenants ? normalizedCandidates[0] : undefined;
}

export function prioritizeTenantOptions(
  tenants: LocodeTenantOption[],
  preferredTopUnit?: string,
): LocodeTenantOption[] {
  const normalizedPreferredTopUnit = normalizeTopUnit(preferredTopUnit);
  if (!normalizedPreferredTopUnit) {
    return tenants;
  }
  const preferredIndex = tenants.findIndex(
    (tenant) => tenant.topUnit === normalizedPreferredTopUnit,
  );
  if (preferredIndex <= 0) {
    return tenants;
  }
  const preferredTenant = tenants[preferredIndex];
  if (!preferredTenant) {
    return tenants;
  }
  return [
    preferredTenant,
    ...tenants.slice(0, preferredIndex),
    ...tenants.slice(preferredIndex + 1),
  ];
}

function requestedAuthView(): 'login' | 'register' {
  return window.location.hash === '#register' ? 'register' : 'login';
}

function readAuthReturnUrl(): URL | undefined {
  const { hash, origin, search } = window.location;
  if (hash !== '#login' && hash !== '#register') return;
  const redirect = new URLSearchParams(search).get('redirect');
  if (!redirect?.startsWith('/') || redirect.startsWith('//')) return;
  try {
    const target = new URL(redirect, origin);
    if (target.origin === origin && !target.pathname.startsWith('//')) return target;
  } catch {
    // A malformed return address falls back to the tenant workbench.
  }
}

function readWorkbenchReturnUrl(): URL | undefined {
  const url = new URL(window.location.href);
  const hostPath = platformBasePath(import.meta.env.BASE_URL);
  const adminPath = buildPlatformPageUrl('admin', hostPath);
  const idePath = buildPlatformPageUrl('ide', hostPath);
  const path = url.pathname.replace(/\/+$/, '');
  if (path !== idePath && !(path === adminPath && url.searchParams.has('topUnit'))) return;
  url.searchParams.delete('token');
  url.searchParams.delete('redirect');
  if (url.hash === '#login' || url.hash === '#register') url.hash = '';
  return url;
}

function cleanAuthPageUrl(view: LocodeAuthDialogView, returnUrl?: URL): void {
  const { pathname, search, hash } = window.location;
  const hostPath = platformBasePath(import.meta.env.BASE_URL);
  const params = returnUrl
    ? { redirect: returnUrl.pathname + returnUrl.search + returnUrl.hash }
    : undefined;
  const authPage = buildPlatformPageUrl('admin', hostPath, params);
  const nextHash = view === 'register' ? '#register' : '#login';
  if (pathname + search + hash !== authPage + nextHash) {
    window.history.replaceState(null, '', authPage + nextHash);
  }
}

export interface LocodeProjectBootstrapState {
  status: 'idle' | 'loading' | 'ready';
  projectId?: string | undefined;
  urlProjectIdOverride?: string | null;
  project?: ActiveProjectConfig | undefined;
}

export interface LocodePreviewHostBindings {
  auth: ReturnType<typeof useLocodeAuth>;
  projectBootstrap: LocodeProjectBootstrapState;
  previewShellProps: {
    ideHistoryOwner?: IdeHistoryOwner | undefined;
    title?: string | undefined;
    subtitle?: string | undefined;
    userName?: string | undefined;
    userAvatarUrl?: string | undefined;
    vfsAdapter?: VirtualFileSystemAdapter | undefined;
    resolvedTopUnit?: string | undefined;
    resolvedApplicationTopUnit?: string | undefined;
    applicationSetup?: Record<string, unknown> | undefined;
    resolvedTenantName?: string | undefined;
    resolvedTenantRole?: string | undefined;
    resolvedTenantRoleName?: string | undefined;
    onLogout: () => void;
    backendApplications: LocodeApplicationListItem[];
    tenantOptions: LocodeTenantOption[];
    selectedTopUnit?: string | undefined;
    tenantApplicationsLoading: boolean;
    refreshApplicationDirectory: () => void;
    onSelectTenant: (topUnit: string) => Promise<void>;
    codexMcpStatus?: CodexMcpStatus | undefined;
    codexMcpConnected?: boolean | undefined;
    codexMcpStatusScope?: string | undefined;
    onRegenerateCodexMcpStatusScope?: (() => string | undefined) | undefined;
    externalWorkspaceChange?: LocodeExternalWorkspaceChange | undefined;
    externalMcpActivityBatch?: LocodeMcpActivityBatch | undefined;
    acknowledgeMcpActivityBatch?: ((batchId: string) => void) | undefined;
  };
}

export function useLocodePreviewHost({
  context,
  custom,
  closeCustom,
  notifyWarning,
  mcpStatusToken,
}: UseLocodePreviewHostOptions): LocodePreviewHostBindings {
  const auth = useLocodeAuth(context, { listenForAccountChange: true });
  const [authDialogView, setAuthDialogView] = useState<LocodeAuthDialogView>(requestedAuthView);
  const [authReturnUrl, setAuthReturnUrl] = useState(readAuthReturnUrl);
  const [prefilledLoginName, setPrefilledLoginName] = useState<string | undefined>(undefined);
  const [expiredLoginPayload, setExpiredLoginPayload] = useState<
    { username: string; password: string; reason?: string } | undefined
  >(undefined);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginDialogSession, setLoginDialogSession] = useState(0);
  const [loginCaptchaRefreshToken, setLoginCaptchaRefreshToken] = useState(0);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const refreshApplicationDirectory = useCallback(
    () => setCatalogRevision((value) => value + 1),
    [],
  );
  const [directoryResult, setDirectoryResult] = useState<{
    request: { userCode: string; topUnit: string; revision: number };
    applications: LocodeApplicationListItem[];
  }>();
  const [tenantOptions, setTenantOptions] = useState<LocodeTenantOption[]>([]);
  const [adminTopUnit, setAdminTopUnit] = useState<string | undefined>(undefined);
  const [projectCatalogSelection, setProjectCatalogSelection] = useState<{
    userCode: string;
    applicationId: string;
    topUnit: string;
  }>();
  const [tenantRole, setTenantRole] = useState<{
    scope: string;
    info: Awaited<ReturnType<typeof resolveLocodeTenantRole>>;
  }>();
  useCurrentLocale();
  const [loadedApplication, setLoadedApplication] = useState<{
    userCode: string;
    detail: LocodeApplicationDetail;
  }>();
  const [projectBootstrap, setProjectBootstrap] = useState<LocodeProjectBootstrapState>({
    status: 'idle',
  });
  const [externalWorkspaceChange, setExternalWorkspaceChange] = useState<
    LocodeExternalWorkspaceChange | undefined
  >(undefined);
  const [externalMcpActivityBatch, setExternalMcpActivityBatch] = useState<
    LocodeMcpActivityBatch | undefined
  >(undefined);
  const [codexMcpStatus, setCodexMcpStatus] = useState<CodexMcpStatus>(
    createDisconnectedCodexMcpStatus,
  );
  const [codexMcpStatusScope, setCodexMcpStatusScope] = useState<string | undefined>(undefined);
  const locodeClient = useMemo(() => new LocodeApiClient(), []);
  const previousAuthStatusRef = useRef(auth.state.status);
  const previousLdapLoadingRef = useRef(auth.ldapDirectoriesLoading);
  const workspaceUserCode = auth.state.user?.userCode?.trim();
  const verifiedHistoryUser =
    auth.state.status === 'authenticated' && !auth.state.user?.raw.devAuthBypass
      ? workspaceUserCode
      : undefined;
  const [ideHistoryOwner, setHistoryOwner] = useState<IdeHistoryOwner>();
  useLayoutEffect(() => {
    if (!verifiedHistoryUser) {
      setHistoryOwner(undefined);
      return;
    }
    let active = true;
    setHistoryOwner({
      environment: locodeClient.getApiScope(),
      userCode: verifiedHistoryUser,
      isCurrent: () => active && getCachedUserCode() === verifiedHistoryUser,
    });
    return () => {
      active = false;
    };
  }, [locodeClient, verifiedHistoryUser]);
  const resolvedApplicationId = useMemo(() => {
    if (context.applicationId) {
      return context.applicationId;
    }
    if (
      context.projectId &&
      context.projectId !== 'locode-shell' &&
      !context.projectId.startsWith('local-')
    ) {
      return context.projectId;
    }
    return undefined;
  }, [context.applicationId, context.projectId]);
  const bootstrappedApplication =
    loadedApplication &&
    loadedApplication.userCode === workspaceUserCode &&
    loadedApplication.detail.applicationId === resolvedApplicationId
      ? loadedApplication.detail
      : undefined;
  const resolvedApplicationTopUnit = bootstrappedApplication?.topUnit;
  useEffect(() => {
    if (!workspaceUserCode || !resolvedApplicationId || !resolvedApplicationTopUnit) return;
    const onSettingsSaved = (event: Event) => {
      const settings = (event as CustomEvent<ApplicationImSettingsSaved>).detail;
      if (
        settings.applicationId !== resolvedApplicationId ||
        settings.topUnit !== resolvedApplicationTopUnit ||
        settings.userCode !== workspaceUserCode
      ) {
        return;
      }
      setLoadedApplication((current) =>
        current?.detail.applicationId === settings.applicationId &&
        current.detail.topUnit === settings.topUnit &&
        current.userCode === settings.userCode
          ? { ...current, detail: { ...current.detail, appSetUp: settings.appSetUp } }
          : current,
      );
    };
    applicationImSettingsChanges.addEventListener('saved', onSettingsSaved);
    return () => applicationImSettingsChanges.removeEventListener('saved', onSettingsSaved);
  }, [resolvedApplicationId, resolvedApplicationTopUnit, workspaceUserCode]);
  const projectDirectoryTenant =
    projectCatalogSelection?.userCode === workspaceUserCode &&
    projectCatalogSelection?.applicationId === resolvedApplicationId
      ? projectCatalogSelection?.topUnit
      : undefined;
  const selectedTopUnit = resolvedApplicationId
    ? (projectDirectoryTenant ?? resolvedApplicationTopUnit)
    : adminTopUnit;
  const catalogRequest = useMemo(
    () =>
      auth.state.status === 'authenticated' && workspaceUserCode && selectedTopUnit
        ? { userCode: workspaceUserCode, topUnit: selectedTopUnit, revision: catalogRevision }
        : undefined,
    [auth.state.status, workspaceUserCode, selectedTopUnit, catalogRevision],
  );
  const directory = directoryResult?.request === catalogRequest ? directoryResult : undefined;
  const tenantApplicationsLoading = Boolean(catalogRequest && !directory);
  const selectedTenantName = tenantOptions.find(
    (tenant) => tenant.topUnit === selectedTopUnit,
  )?.tenantName;
  const backendApplications = useMemo(
    () =>
      (directory?.applications ?? []).map((application) => ({
        ...application,
        ...(!application.topUnit && selectedTopUnit ? { topUnit: selectedTopUnit } : {}),
        ...(!application.tenantName && selectedTenantName
          ? { tenantName: selectedTenantName }
          : {}),
      })),
    [directory, selectedTopUnit, selectedTenantName],
  );

  useEffect(() => {
    if (
      auth.state.status === 'unauthenticated' &&
      previousAuthStatusRef.current !== 'unauthenticated'
    ) {
      setAuthDialogView(requestedAuthView());
      setPrefilledLoginName(undefined);
      setExpiredLoginPayload(undefined);
      setLoginDialogSession((current) => current + 1);
    }
    previousAuthStatusRef.current = auth.state.status;
  }, [auth.state.status]);

  useEffect(() => {
    if (
      auth.state.status === 'unauthenticated' &&
      previousLdapLoadingRef.current &&
      !auth.ldapDirectoriesLoading
    ) {
      setLoginCaptchaRefreshToken((current) => current + 1);
    }
    previousLdapLoadingRef.current = auth.ldapDirectoriesLoading;
  }, [auth.ldapDirectoriesLoading, auth.state.status]);

  const activeLocodeProjectId =
    projectBootstrap.projectId === resolvedApplicationId ? projectBootstrap.projectId : undefined;
  const matchedApplicationId = activeLocodeProjectId ?? resolvedApplicationId;
  const matchedBackendApplication = useMemo(
    () =>
      backendApplications.find(
        (application) => application.applicationId === matchedApplicationId,
      ),
    [matchedApplicationId, backendApplications],
  );
  const orderedTenantOptions = useMemo(
    () => prioritizeTenantOptions(tenantOptions, selectedTopUnit),
    [selectedTopUnit, tenantOptions],
  );
  const resolvedTopUnit = resolvedApplicationId ? resolvedApplicationTopUnit : selectedTopUnit;
  const resolvedTenantName = resolvedApplicationId
    ? bootstrappedApplication?.tenantName
    : selectedTenantName;
  const workspaceScopeKey = useMemo(() => {
    const topUnit = resolvedTopUnit?.trim();
    return auth.state.status === 'authenticated' && topUnit && workspaceUserCode
      ? `tenant:${topUnit}|user:${workspaceUserCode}`
      : undefined;
  }, [auth.state.status, workspaceUserCode, resolvedTopUnit]);
  const currentTenantRole = tenantRole?.scope === workspaceScopeKey ? tenantRole?.info : undefined;
  const resolvedTenantRole = currentTenantRole?.roleCode;
  const resolvedTenantRoleName = currentTenantRole?.roleName ?? resolvedTenantRole;
  const workspaceVfsKey =
    activeLocodeProjectId && workspaceScopeKey
      ? `${activeLocodeProjectId}\u0000${workspaceScopeKey}`
      : undefined;
  const [workspaceVfsState, setWorkspaceVfsState] = useState<{
    key: string;
    adapter: LocodeSyncedVfsAdapter;
  }>();
  useEffect(() => {
    if (!activeLocodeProjectId || !workspaceScopeKey || !workspaceVfsKey) {
      setWorkspaceVfsState(undefined);
      return;
    }
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: activeLocodeProjectId,
      client: locodeClient,
      baseVfs: new IndexedDBFileSystemAdapter({
        scopeKey: workspaceScopeKey,
        syncDigestMigration: draftDigestMigration,
      }),
      getTopUnit: () => resolvedTopUnit,
      getUserCode: () => workspaceUserCode,
      scopeKey: workspaceScopeKey,
    });
    setWorkspaceVfsState({ key: workspaceVfsKey, adapter });
    return () => adapter.dispose();
  }, [
    activeLocodeProjectId,
    locodeClient,
    resolvedTopUnit,
    workspaceUserCode,
    workspaceScopeKey,
    workspaceVfsKey,
  ]);
  const locodeVfsAdapter =
    workspaceVfsState && workspaceVfsState.key === workspaceVfsKey
      ? workspaceVfsState.adapter
      : undefined;

  useEffect(() => {
    if (!workspaceScopeKey || !resolvedTopUnit || !workspaceUserCode) {
      setTenantRole(undefined);
      return;
    }
    let cancelled = false;
    void resolveLocodeTenantRole(locodeClient, {
      userCode: workspaceUserCode,
      topUnit: resolvedTopUnit,
    })
      .then((info) => {
        if (!cancelled) setTenantRole({ scope: workspaceScopeKey, info });
      })
      .catch(() => {
        if (!cancelled) setTenantRole(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceScopeKey, workspaceUserCode, resolvedTopUnit, locodeClient]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      setTenantOptions([]);
      setProjectCatalogSelection(undefined);
      setAdminTopUnit(undefined);
      setDirectoryResult(undefined);
      return;
    }

    let cancelled = false;
    void (async () => {
      const [appSetResult, tenantsResult] = await Promise.allSettled([
        getLocodePersonalAppSet(locodeClient),
        listLocodeUserTenants(locodeClient),
      ]);
      if (cancelled) {
        return;
      }

      const tenants = tenantsResult.status === 'fulfilled' ? tenantsResult.value : [];
      const appSetTopUnit =
        appSetResult.status === 'fulfilled' ? appSetResult.value.topUnit : undefined;
      const lastSelectedTopUnit = readLastSelectedTopUnit(auth.state.user?.userCode);
      const workbenchTopUnit =
        !context.applicationId?.trim() && !context.projectId?.trim()
          ? context.bootstrapTopUnit
          : undefined;
      const preferredTenantCandidates = [workbenchTopUnit, lastSelectedTopUnit, appSetTopUnit];
      const fallbackTopUnit =
        selectAvailableTopUnit(preferredTenantCandidates, tenants, {
          allowUnknownWhenNoTenants: tenantsResult.status !== 'fulfilled',
        }) ?? tenants[0]?.topUnit;

      if (appSetResult.status === 'rejected' || tenantsResult.status === 'rejected') {
        notifyWarning(
          shellText('messages.failedToLoadTenantPreferencesOrList'),
        );
      }

      setTenantOptions(tenants);
      setAdminTopUnit((previous) => {
        return (
          selectAvailableTopUnit([previous, ...preferredTenantCandidates], tenants, {
            allowUnknownWhenNoTenants: tenantsResult.status !== 'fulfilled',
          }) ?? fallbackTopUnit
        );
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [
    auth.state.status,
    auth.state.user?.userCode,
    context.applicationId,
    context.bootstrapTopUnit,
    context.projectId,
    locodeClient,
    notifyWarning,
  ]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      return;
    }
    const refreshTenantOptions = () => {
      void listLocodeUserTenants(locodeClient)
        .then((tenants) => {
          setTenantOptions(tenants);
          setAdminTopUnit((previous) => {
            return selectAvailableTopUnit(
              [previous, readLastSelectedTopUnit(auth.state.user?.userCode)],
              tenants,
            );
          });
        })
        .catch(() => {
          notifyWarning(shellText('messages.failedToLoadTheTenantList'));
        });
    };
    window.addEventListener('locode:tenant-list-changed', refreshTenantOptions);
    return () => {
      window.removeEventListener('locode:tenant-list-changed', refreshTenantOptions);
    };
  }, [auth.state.status, auth.state.user?.userCode, locodeClient, notifyWarning]);

  const handleSelectTenant = useCallback(
    async (topUnit: string) => {
      const nextTopUnit = topUnit.trim();
      if (!nextTopUnit || nextTopUnit === selectedTopUnit) {
        return;
      }
      if (resolvedApplicationId) {
        if (workspaceUserCode) {
          setProjectCatalogSelection({
            applicationId: resolvedApplicationId,
            userCode: workspaceUserCode,
            topUnit: nextTopUnit,
          });
        }
        return;
      }
      setAdminTopUnit(nextTopUnit);
      writeLastSelectedTopUnit(nextTopUnit, auth.state.user?.userCode);
      try {
        await saveLocodePersonalAppSet(locodeClient, { topUnit: nextTopUnit });
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? shellText('messages.failedToSaveTenantPreferencesParameter', {
                value1: error.message,
              })
            : shellText('messages.failedToSaveTenantPreferences'),
        );
      }
    },
    [
      auth.state.user?.userCode,
      locodeClient,
      notifyWarning,
      resolvedApplicationId,
      selectedTopUnit,
      workspaceUserCode,
    ],
  );

  // A session change revalidates the route in an existing tab. Only the user
  // who opened that route gets a recent-project entry on successful bootstrap.
  const projectVisit = useRef<{
    applicationId: string;
    userCode?: string;
    recorded: boolean;
  } | undefined>(undefined);
  useEffect(() => {
    if (projectVisit.current?.applicationId !== resolvedApplicationId) {
      projectVisit.current = resolvedApplicationId
        ? { applicationId: resolvedApplicationId, recorded: false }
        : undefined;
    }
    if (auth.state.status !== 'authenticated') {
      setLoadedApplication(undefined);
      setProjectBootstrap({ status: 'idle' });
      return;
    }
    if (!resolvedApplicationId) {
      setLoadedApplication(undefined);
      setProjectBootstrap({ status: 'ready', urlProjectIdOverride: null });
      return;
    }
    const visit = projectVisit.current;
    if (visit && !visit.userCode && verifiedHistoryUser) visit.userCode = verifiedHistoryUser;
    if (verifiedHistoryUser && ideHistoryOwner?.userCode !== verifiedHistoryUser) return;
    let cancelled = false;
    setProjectBootstrap({ status: 'loading' });
    void ensureLocodeProjectBootstrap(locodeClient, {
      applicationId: resolvedApplicationId,
    })
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (result.status === 'missing' || !result.project) {
          setLoadedApplication(undefined);
          setProjectBootstrap({ status: 'ready', urlProjectIdOverride: null });
          notifyWarning(shellText('messages.theProjectDoesNotExistOrAccessIsDenied'));
          return;
        }
        if (
          result.application &&
          visit &&
          !visit.recorded &&
          ideHistoryOwner?.isCurrent() &&
          visit.userCode === ideHistoryOwner.userCode
        ) {
          recordRecentProject(ideHistoryOwner, result.application);
          visit.recorded = true;
        }
        setLoadedApplication(
          result.application && workspaceUserCode
            ? { userCode: workspaceUserCode, detail: result.application }
            : undefined,
        );
        setProjectBootstrap({
          status: 'ready',
          projectId: result.project.id ?? result.project.vfsProjectId,
          project: result.project,
        });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setLoadedApplication(undefined);
        setProjectBootstrap({ status: 'ready', urlProjectIdOverride: null });
        notifyWarning(
          error instanceof Error && error.message
            ? shellText('messages.projectInitializationFailedParameter', { value1: error.message })
            : shellText('messages.projectInitializationFailed'),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [
    auth.state.status,
    ideHistoryOwner,
    locodeClient,
    notifyWarning,
    resolvedApplicationId,
    verifiedHistoryUser,
    workspaceUserCode,
  ]);

  useEffect(() => {
    const userCode = auth.state.user?.userCode?.trim();
    if (auth.state.status !== 'authenticated' || !userCode) {
      setCodexMcpStatusScope(undefined);
      setExternalWorkspaceChange(undefined);
      setExternalMcpActivityBatch(undefined);
      setCodexMcpStatus(createDisconnectedCodexMcpStatus());
      return;
    }
    const nextScope = getOrCreateLocodeMcpStatusScope({
      applicationId: activeLocodeProjectId,
      userCode,
    });
    setCodexMcpStatusScope(nextScope);
    setCodexMcpStatus(createDisconnectedCodexMcpStatus());
  }, [activeLocodeProjectId, auth.state.status, auth.state.user?.userCode]);

  const regenerateCodexMcpStatusScope = useCallback(() => {
    const userCode = auth.state.user?.userCode?.trim();
    if (auth.state.status !== 'authenticated' || !userCode) {
      return undefined;
    }
    const nextScope = regenerateLocodeMcpStatusScope({
      applicationId: activeLocodeProjectId,
      userCode,
    });
    setCodexMcpStatusScope(nextScope);
    setCodexMcpStatus(createDisconnectedCodexMcpStatus());
    return nextScope;
  }, [activeLocodeProjectId, auth.state.status, auth.state.user?.userCode]);

  const acknowledgeMcpActivityBatch = useCallback((batchId: string) => {
    setExternalMcpActivityBatch((current) => (current?.batchId === batchId ? undefined : current));
  }, []);

  useEffect(() => {
    if (auth.state.status !== 'authenticated' || !activeLocodeProjectId || !codexMcpStatusScope) {
      setExternalWorkspaceChange(undefined);
      setExternalMcpActivityBatch(undefined);
      setCodexMcpStatus(createDisconnectedCodexMcpStatus());
      return;
    }
    setExternalWorkspaceChange(undefined);
    setExternalMcpActivityBatch(undefined);
    const initialUrl = resolveAgentWebSocketUrl('/api/agent/mcp/status/ws', {
      applicationId: activeLocodeProjectId,
      statusScope: codexMcpStatusScope,
    });
    const healthUrl = resolveAgentHttpUrl('/api/agent/health');
    if (!initialUrl || !healthUrl || typeof WebSocket === 'undefined') {
      return;
    }

    let cancelled = false;
    let socket: WebSocket | undefined;
    let socketGeneration = 0;
    let reconnectTimer: number | undefined;
    let refreshTimer: number | undefined;
    const statusToken =
      mcpStatusToken?.trim() ||
      (import.meta as ImportMetaWithMcpStatusToken).env?.VITE_LOCODE_MCP_STATUS_TOKEN?.trim();

    const clearStatusRefresh = () => {
      if (refreshTimer !== undefined) {
        window.clearTimeout(refreshTimer);
        refreshTimer = undefined;
      }
    };

    const scheduleStatusRefresh = (
      clients: Map<string, RealtimeMcpClientState>,
      generation: number,
    ) => {
      clearStatusRefresh();
      if (cancelled || generation !== socketGeneration) {
        return;
      }
      const now = Date.now();
      const nextRefreshAt = readNextRealtimeMcpRefreshAt(clients, now);
      if (!Number.isFinite(nextRefreshAt)) {
        return;
      }
      refreshTimer = window.setTimeout(
        () => {
          if (cancelled || generation !== socketGeneration) {
            return;
          }
          const nextStatus = readRealtimeMcpClientsStatus(clients, Date.now());
          setCodexMcpStatus(nextStatus);
          scheduleStatusRefresh(clients, generation);
        },
        Math.max(0, nextRefreshAt - now),
      );
    };

    const scheduleReconnect = (delayMs: number) => {
      if (cancelled) {
        return;
      }
      if (reconnectTimer !== undefined) {
        window.clearTimeout(reconnectTimer);
      }
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = undefined;
        void connect();
      }, delayMs);
    };

    const isAgentApiAvailable = async () => {
      if (typeof fetch !== 'function') {
        return true;
      }
      try {
        const response = await fetch(healthUrl, {
          method: 'GET',
          cache: 'no-store',
        });
        return response.ok;
      } catch {
        return false;
      }
    };

    const connect = async () => {
      if (cancelled) {
        return;
      }
      if (!(await isAgentApiAvailable())) {
        scheduleReconnect(LOCODE_MCP_REALTIME_UNAVAILABLE_RETRY_MS);
        return;
      }
      if (cancelled) {
        return;
      }
      let opened = false;
      const afterSequence = readPersistedMcpActivitySequence(
        activeLocodeProjectId,
        codexMcpStatusScope,
      );
      const socketUrl = resolveAgentWebSocketUrl('/api/agent/mcp/status/ws', {
        applicationId: activeLocodeProjectId,
        statusScope: codexMcpStatusScope,
        ...(afterSequence > 0 ? { afterSequence: String(afterSequence) } : {}),
      });
      if (!socketUrl) return;
      const generation = ++socketGeneration;
      const realtimeMcpClients = new Map<string, RealtimeMcpClientState>();
      clearStatusRefresh();
      setCodexMcpStatus(createDisconnectedCodexMcpStatus());
      const currentSocket = new WebSocket(socketUrl);
      socket = currentSocket;
      const isCurrentSocket = () =>
        !cancelled && generation === socketGeneration && socket === currentSocket;

      currentSocket.onopen = () => {
        if (!isCurrentSocket()) {
          return;
        }
        opened = true;
        if (statusToken && typeof currentSocket.send === 'function') {
          currentSocket.send(JSON.stringify({ type: 'auth', token: statusToken }));
        }
      };
      currentSocket.onmessage = (event) => {
        if (!isCurrentSocket()) {
          return;
        }
        try {
          const payload = JSON.parse(String(event.data)) as unknown;
          const status = readRealtimeMcpStatus(
            payload,
            activeLocodeProjectId,
            codexMcpStatusScope,
            Date.now(),
            realtimeMcpClients,
          );
          if (status) {
            setCodexMcpStatus(status);
            scheduleStatusRefresh(realtimeMcpClients, generation);
          }
          const workspaceChange = readRealtimeWorkspaceChange(
            payload,
            activeLocodeProjectId,
            codexMcpStatusScope,
          );
          if (workspaceChange) {
            setExternalWorkspaceChange(workspaceChange);
          }
          const activities = readRealtimeMcpActivities(
            payload,
            activeLocodeProjectId,
            codexMcpStatusScope,
          );
          const activityBatch = createLocodeMcpActivityBatch(activities);
          if (activityBatch) {
            setExternalMcpActivityBatch((current) => {
              if (!current) return activityBatch;
              const byEventId = new Map(
                [...current.activities, ...activityBatch.activities].map((activity) => [
                  activity.eventId,
                  activity,
                ]),
              );
              return createLocodeMcpActivityBatch(
                [...byEventId.values()].sort((left, right) => left.sequence - right.sequence),
                activityBatch.receivedAt,
              );
            });
          }
        } catch {
          // Ignore malformed realtime messages; MCP status will decay by TTL.
        }
      };
      currentSocket.onerror = () => {
        if (isCurrentSocket()) {
          currentSocket.close();
        }
      };
      currentSocket.onclose = () => {
        if (!isCurrentSocket()) {
          return;
        }
        socket = undefined;
        realtimeMcpClients.clear();
        clearStatusRefresh();
        setCodexMcpStatus(createDisconnectedCodexMcpStatus());
        scheduleReconnect(
          opened ? LOCODE_MCP_REALTIME_RECONNECT_MS : LOCODE_MCP_REALTIME_UNAVAILABLE_RETRY_MS,
        );
      };
    };

    void connect();
    return () => {
      cancelled = true;
      socketGeneration += 1;
      if (reconnectTimer !== undefined) {
        window.clearTimeout(reconnectTimer);
      }
      clearStatusRefresh();
      socket?.close();
    };
  }, [activeLocodeProjectId, auth.state.status, codexMcpStatusScope, mcpStatusToken]);

  useEffect(() => {
    if (!catalogRequest) return;
    let cancelled = false;
    void listLocodeApplications(locodeClient, {
      topUnit: catalogRequest.topUnit,
      involved: true,
    })
      .then((applications) => {
        if (!cancelled) {
          setDirectoryResult({ request: catalogRequest, applications });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setDirectoryResult({ request: catalogRequest, applications: [] });
          notifyWarning(
            error instanceof Error && error.message
              ? shellText('messages.failedToLoadTheProjectListParameter', { value1: error.message })
              : shellText('messages.failedToLoadTheProjectList'),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [catalogRequest, locodeClient, notifyWarning]);

  useEffect(() => {
    if (auth.state.status === 'unavailable') {
      custom({
        closable: false,
        maskClosable: false,
        showCloseButton: false,
        content: (
          <LocodeAuthUnavailable
            error={auth.state.error}
            onRetry={() => {
              closeCustom();
              void auth.refreshSession();
            }}
          />
        ),
      });
      return;
    }
    if (auth.state.status === 'unauthenticated') {
      const returnUrl = authReturnUrl ?? readWorkbenchReturnUrl();
      if (returnUrl && !authReturnUrl) setAuthReturnUrl(returnUrl);
      cleanAuthPageUrl(authDialogView, returnUrl);
      custom({
        closable: false,
        maskClosable: false,
        maskContent: <LocodeLoginBackground />,
        maskStyle: {
          background: '#eaf0f8',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
        },
        panelStyle: {
          background: 'transparent',
          border: 'none',
          borderRadius: 12,
          boxShadow: 'none',
        },
        showCloseButton: false,
        maxWidth: 400,
        content:
          authDialogView === 'register' ? (
            <LocodeRegisterDialog
              key={`${loginDialogSession}-register`}
              open
              onRefreshVerifyCaptcha={auth.loadFreshCaptcha}
              onSendVerifyCode={auth.sendVerifyCode}
              onSubmit={auth.register}
              onReturnToLogin={(options) => {
                setPrefilledLoginName(options?.loginName);
                setAuthDialogView('login');
              }}
            />
          ) : authDialogView === 'forgot' ? (
            <LocodeRecoverDialog
              key={`${loginDialogSession}-forgot`}
              open
              onRefreshVerifyCaptcha={auth.loadFreshCaptcha}
              onSendVerifyCode={auth.sendVerifyCode}
              onSubmit={auth.resetPassword}
              onReturnToLogin={() => {
                setAuthDialogView('login');
              }}
            />
          ) : authDialogView === 'setPassword' && expiredLoginPayload ? (
            <LocodeSetPassDialog
              key={`${loginDialogSession}-set-password`}
              open
              initialUsername={expiredLoginPayload.username}
              noticeMessage={expiredLoginPayload.reason}
              onRefreshCaptcha={auth.loadCaptcha}
              onSuccess={(options) => {
                setPrefilledLoginName(options?.loginName ?? expiredLoginPayload.username);
                setExpiredLoginPayload(undefined);
                setAuthDialogView('login');
              }}
              onReturnToLogin={(options) => {
                setPrefilledLoginName(options?.loginName ?? expiredLoginPayload.username);
                setExpiredLoginPayload(undefined);
                setAuthDialogView('login');
              }}
            />
          ) : (
            <LocodeLoginDialog
              captchaEnabled={auth.captchaEnabled}
              loginConfigLoading={auth.loginConfigLoading}
              key={`${loginDialogSession}-login`}
              open
              refreshSeed={loginCaptchaRefreshToken}
              loading={loginSubmitting}
              initialUsername={prefilledLoginName}
              onRefreshCaptcha={auth.loadCaptcha}
              ldapDirectories={auth.ldapDirectories}
              ldapDirectoriesLoading={auth.ldapDirectoriesLoading}
              onOpenRegister={() => {
                setAuthDialogView('register');
              }}
              onOpenForgotPassword={() => {
                setAuthDialogView('forgot');
              }}
              onSubmit={async (payload) => {
                setLoginSubmitting(true);
                try {
                  let success = false;
                  try {
                    success = await auth.login(payload);
                  } catch (error) {
                    if (isPasswordExpiredError(error)) {
                      notifyWarning(
                        error instanceof Error && error.message
                          ? error.message
                          : shellText('messages.thePasswordExpiredSetANewPassword'),
                      );
                      setPrefilledLoginName(payload.username);
                      setExpiredLoginPayload({
                        username: payload.username,
                        password: payload.password,
                        ...(error instanceof Error && error.message
                          ? { reason: error.message }
                          : {}),
                      });
                      setAuthDialogView('setPassword');
                      return;
                    }
                    throw error;
                  }
                  if (!success) {
                    throw shellError(() =>
                      shellText('messages.loginFailedCheckTheAccountDetailsAndTryAgain'),
                    );
                  }
                } finally {
                  setLoginSubmitting(false);
                }
              }}
            />
          ),
      });
      return;
    }
    if (auth.state.status === 'authenticated') {
      closeCustom();
      if (authReturnUrl) {
        window.location.replace(authReturnUrl.href);
      } else if (window.location.hash === '#login' || window.location.hash === '#register') {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
  }, [
    auth.ldapDirectories,
    auth.ldapDirectoriesLoading,
    auth.captchaEnabled,
    auth.loginConfigLoading,
    auth.loadCaptcha,
    auth.login,
    auth.state.status,
    auth.state.error,
    auth.refreshSession,
    closeCustom,
    custom,
    auth.loadFreshCaptcha,
    auth.register,
    auth.resetPassword,
    auth.sendVerifyCode,
    authDialogView,
    authReturnUrl,
    loginCaptchaRefreshToken,
    loginDialogSession,
    loginSubmitting,
    prefilledLoginName,
  ]);

  return {
    auth,
    projectBootstrap,
    previewShellProps: {
      ideHistoryOwner,
      ...(context.appName ||
      bootstrappedApplication?.appName ||
      matchedBackendApplication?.appName ||
      activeLocodeProjectId
        ? {
            title:
              context.appName ||
              bootstrappedApplication?.appName ||
              matchedBackendApplication?.appName ||
              activeLocodeProjectId,
          }
        : {}),
      ...(context.moduleName || context.resourceTypeLabel
        ? { subtitle: context.moduleName || context.resourceTypeLabel }
        : {}),
      ...(auth.state.user?.displayName ? { userName: auth.state.user.displayName } : {}),
      ...(auth.state.user?.avatarUrl
        ? {
            userAvatarUrl: `${resolveLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(auth.state.user.avatarUrl)}`,
          }
        : {}),
      ...(locodeVfsAdapter ? { vfsAdapter: locodeVfsAdapter } : {}),
      ...(resolvedTopUnit ? { resolvedTopUnit } : {}),
      ...(resolvedApplicationTopUnit ? { resolvedApplicationTopUnit } : {}),
      applicationSetup: bootstrappedApplication?.appSetUp,
      ...(resolvedTenantName ? { resolvedTenantName } : {}),
      ...(resolvedTenantRole ? { resolvedTenantRole } : {}),
      ...(resolvedTenantRoleName ? { resolvedTenantRoleName } : {}),
      onLogout: () => {
        void auth.logout();
      },
      backendApplications,
      tenantOptions: orderedTenantOptions,
      ...(selectedTopUnit ? { selectedTopUnit } : {}),
      tenantApplicationsLoading,
      refreshApplicationDirectory,
      onSelectTenant: handleSelectTenant,
      codexMcpStatus,
      codexMcpConnected: codexMcpStatus.connected,
      ...(codexMcpStatusScope ? { codexMcpStatusScope } : {}),
      onRegenerateCodexMcpStatusScope: regenerateCodexMcpStatusScope,
      ...(externalWorkspaceChange ? { externalWorkspaceChange } : {}),
      ...(externalMcpActivityBatch ? { externalMcpActivityBatch } : {}),
      acknowledgeMcpActivityBatch,
    },
  };
}
