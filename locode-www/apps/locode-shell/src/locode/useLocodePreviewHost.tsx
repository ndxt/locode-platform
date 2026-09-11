import { draftDigestMigration } from './draft-digest';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { IndexedDBFileSystemAdapter, type VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { resolveAgentApiPath } from '@local/claude-code-agent-locode-bridge';
import type { CodexMcpStatus } from '@shenbi/editor-ui';
import { readPersistedMcpActivitySequence } from '@shenbi/editor-plugin-mcp-activity';
import type { ActiveProjectConfig } from '../../../preview/src/constants';
import {
  getOrCreateLocodeMcpStatusScope,
  regenerateLocodeMcpStatusScope,
} from '../../../preview/src/locode/codex-mcp-setup';
import { loadProjectList, upsertProjectInList } from '../../../preview/src/project-registry';
import type { LocodeShellContext } from './context';
import { LocodeLoginBackground } from '../../../preview/src/locode/LocodeLoginBackground';
import { LocodeLoginDialog } from '../../../preview/src/locode/LocodeLoginDialog';
import { LocodeRecoverDialog } from '../../../preview/src/locode/LocodeRecoverDialog';
import { LocodeRegisterDialog } from '../../../preview/src/locode/LocodeRegisterDialog';
import { LocodeSetPassDialog } from '../../../preview/src/locode/LocodeSetPassDialog';
import { isPasswordExpiredError, useLocodeAuth } from './auth';
import {
  createAndHydrateLocodeApplication,
  ensureLocodeInternalModules,
  getLocodeApplicationDetail,
  getLocodePersonalAppSet,
  listLocodeApplications,
  listLocodeUserTenants,
  saveLocodePersonalAppSet,
} from './application';
import type { LocodeApplicationListItem, LocodeTenantOption } from './application';
import { LocodeApiClient, resolveLocodeTenantRole, resolveLocodeApiPrefix } from './client';
import { ensureLocodeProjectBootstrap } from './project-bootstrap';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { LocodeApplicationDetail } from './store';
import type { LocodeExternalWorkspaceChange } from './external-workspace-change';
import {
  createLocodeMcpActivityBatch,
  readRealtimeMcpActivities,
  type LocodeMcpActivityBatch,
} from './mcp-realtime-activity';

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
const LOCODE_POST_LOGIN_TOP_UNIT_KEY = 'locode.postLoginTopUnit';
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
  const reason =
    message.reason === 'application-map-updated'
      ? 'application-map-updated'
      : 'file-tree-manifest-updated';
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
  if (reason === 'application-map-updated') {
    const applicationMapRevision = message.applicationMapRevision;
    if (typeof applicationMapRevision !== 'number' || !Number.isInteger(applicationMapRevision)) {
      return undefined;
    }
    return {
      applicationId,
      statusScope,
      source: 'locode-mcp-realtime',
      changeId,
      reason,
      applicationMapRevision,
      detectedAt,
    };
  }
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

function readPostLoginTopUnit(): string | undefined {
  if (typeof sessionStorage === 'undefined') {
    return undefined;
  }
  return normalizeTopUnit(sessionStorage.getItem(LOCODE_POST_LOGIN_TOP_UNIT_KEY) ?? undefined);
}

function writePostLoginTopUnit(topUnit: string): void {
  if (typeof sessionStorage === 'undefined') {
    return;
  }
  const normalizedTopUnit = normalizeTopUnit(topUnit);
  if (!normalizedTopUnit) {
    return;
  }
  sessionStorage.setItem(LOCODE_POST_LOGIN_TOP_UNIT_KEY, normalizedTopUnit);
}

function clearPostLoginTopUnit(): void {
  if (typeof sessionStorage === 'undefined') {
    return;
  }
  sessionStorage.removeItem(LOCODE_POST_LOGIN_TOP_UNIT_KEY);
}

function readLastSelectedTopUnit(userCode?: string): string | undefined {
  if (typeof localStorage === 'undefined') {
    return undefined;
  }
  const normalizedUserCode = normalizeTopUnit(userCode);
  if (normalizedUserCode) {
    const userValue = normalizeTopUnit(
      localStorage.getItem(`${LOCODE_LAST_SELECTED_TOP_UNIT_KEY}:${normalizedUserCode}`) ??
        undefined,
    );
    if (userValue) {
      return userValue;
    }
  }
  return normalizeTopUnit(localStorage.getItem(LOCODE_LAST_SELECTED_TOP_UNIT_KEY) ?? undefined);
}

function writeLastSelectedTopUnit(topUnit: string, userCode?: string): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  const normalizedTopUnit = normalizeTopUnit(topUnit);
  if (!normalizedTopUnit) {
    return;
  }
  localStorage.setItem(LOCODE_LAST_SELECTED_TOP_UNIT_KEY, normalizedTopUnit);
  const normalizedUserCode = normalizeTopUnit(userCode);
  if (normalizedUserCode) {
    localStorage.setItem(
      `${LOCODE_LAST_SELECTED_TOP_UNIT_KEY}:${normalizedUserCode}`,
      normalizedTopUnit,
    );
  }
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

function isPlatformAdminUser(
  user?: { loginName?: string; userCode?: string } | undefined,
): boolean {
  return user?.loginName === 'admin' || user?.userCode === 'admin';
}

function buildLocodeAdminRedirectUrl(
  pathname: string,
  search: string,
  topUnit?: string,
  hash = '',
): string {
  const currentSearch = search ? (search.startsWith('?') ? search : `?${search}`) : '';
  const currentParams = new URLSearchParams(currentSearch);
  const nextParams = new URLSearchParams();
  const normalizedTopUnit = normalizeTopUnit(topUnit);
  if (normalizedTopUnit) {
    nextParams.set('topUnit', normalizedTopUnit);
  }
  for (const [key, value] of currentParams.entries()) {
    if (
      key === 'id' ||
      key === 'applicationId' ||
      key === 'token' ||
      key === 'unit' ||
      key === 'topUnit' ||
      key === 'mode'
    ) {
      continue;
    }
    nextParams.append(key, value);
  }
  const nextSearch = nextParams.toString();
  return `${pathname}${nextSearch ? `?${nextSearch}` : ''}${hash}`;
}

function redirectToLocodeUrl(url: string): void {
  window.history.replaceState(null, '', url);
  try {
    window.location.reload();
  } catch {
    // jsdom throws "Not implemented: navigation" — safe to ignore in tests.
  }
}

function stripAuthPageUrlParams(): void {
  if (typeof window === 'undefined' || !window.location.search) {
    return;
  }
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
}

export interface LocodeProjectBootstrapState {
  status: 'idle' | 'loading' | 'ready';
  projectId?: string | undefined;
  urlProjectIdOverride?: string | null;
}

export interface LocodePreviewHostBindings {
  auth: ReturnType<typeof useLocodeAuth>;
  projectBootstrap: LocodeProjectBootstrapState;
  previewShellProps: {
    title?: string | undefined;
    subtitle?: string | undefined;
    userName?: string | undefined;
    userAvatarUrl?: string | undefined;
    vfsAdapter?: VirtualFileSystemAdapter | undefined;
    resolvedTopUnit?: string | undefined;
    resolvedTenantName?: string | undefined;
    resolvedTenantRole?: string | undefined;
    resolvedTenantRoleName?: string | undefined;
    onLogout: () => void;
    onCreateProject: (config: ActiveProjectConfig) => Promise<ActiveProjectConfig>;
    backendApplications: LocodeApplicationListItem[];
    tenantOptions: LocodeTenantOption[];
    selectedTopUnit?: string | undefined;
    tenantApplicationsLoading: boolean;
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
  const auth = useLocodeAuth(context);
  const [authDialogView, setAuthDialogView] = useState<LocodeAuthDialogView>('login');
  const [prefilledLoginName, setPrefilledLoginName] = useState<string | undefined>(undefined);
  const [expiredLoginPayload, setExpiredLoginPayload] = useState<
    { username: string; password: string; reason?: string } | undefined
  >(undefined);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginDialogSession, setLoginDialogSession] = useState(0);
  const [loginCaptchaRefreshToken, setLoginCaptchaRefreshToken] = useState(0);
  const [backendApplications, setBackendApplications] = useState<LocodeApplicationListItem[]>([]);
  const [applicationCache, setApplicationCache] = useState<
    Record<string, LocodeApplicationListItem[]>
  >({});
  const [tenantApplicationsLoading, setTenantApplicationsLoading] = useState(false);
  const [tenantOptions, setTenantOptions] = useState<LocodeTenantOption[]>([]);
  const [selectedTopUnit, setSelectedTopUnit] = useState<string | undefined>(undefined);
  const [resolvedTenantRole, setResolvedTenantRole] = useState<string | undefined>(undefined);
  const [resolvedTenantRoleName, setResolvedTenantRoleName] = useState<string | undefined>(
    undefined,
  );
  const [hydratedLocalApplications, setHydratedLocalApplications] = useState<
    LocodeApplicationListItem[]
  >([]);
  const [bootstrappedApplication, setBootstrappedApplication] = useState<
    LocodeApplicationDetail | undefined
  >(undefined);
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
  const latestTopUnitRef = useRef<string | undefined>(undefined);
  const latestUserCodeRef = useRef<string | undefined>(undefined);
  const previousAuthStatusRef = useRef(auth.state.status);
  const previousLdapLoadingRef = useRef(auth.ldapDirectoriesLoading);
  latestUserCodeRef.current = auth.state.user?.userCode;

  useEffect(() => {
    if (
      auth.state.status === 'unauthenticated' &&
      previousAuthStatusRef.current !== 'unauthenticated'
    ) {
      setAuthDialogView('login');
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

  const resolvedApplicationId = useMemo(() => {
    if (context.applicationId) {
      return context.applicationId;
    }
    if (
      context.projectId &&
      context.projectId !== 'locode-shell' &&
      !context.projectId.startsWith('local-') &&
      !context.projectId.startsWith('gitlab-')
    ) {
      return context.projectId;
    }
    return undefined;
  }, [context.applicationId, context.projectId]);
  const activeLocodeProjectId = projectBootstrap.projectId;
  const matchedApplicationId = activeLocodeProjectId ?? resolvedApplicationId;
  const knownBackendApplications = useMemo(() => {
    if (hydratedLocalApplications.length === 0) {
      return backendApplications;
    }
    const applicationsById = new Map<string, LocodeApplicationListItem>();
    const appendApplication = (application: LocodeApplicationListItem) => {
      if (!application.applicationId) {
        return;
      }
      const existing = applicationsById.get(application.applicationId);
      applicationsById.set(
        application.applicationId,
        existing
          ? {
              ...existing,
              ...application,
              topUnit: application.topUnit ?? existing.topUnit,
              tenantName: application.tenantName ?? existing.tenantName,
              raw: {
                ...existing.raw,
                ...application.raw,
              },
            }
          : application,
      );
    };
    hydratedLocalApplications.forEach(appendApplication);
    backendApplications.forEach(appendApplication);
    return Array.from(applicationsById.values());
  }, [backendApplications, hydratedLocalApplications]);
  const matchedBackendApplication = useMemo(
    () =>
      knownBackendApplications.find(
        (application) => application.applicationId === matchedApplicationId,
      ),
    [matchedApplicationId, knownBackendApplications],
  );
  const bootstrapFallbackTopUnit = auth.state.loginInfo?.topUnit ?? context.bootstrapTopUnit;
  const isSystemAdmin = isPlatformAdminUser(auth.state.user);
  const selectedTenantName = tenantOptions.find(
    (tenant) => tenant.topUnit === selectedTopUnit,
  )?.tenantName;
  const orderedTenantOptions = useMemo(
    () => prioritizeTenantOptions(tenantOptions, isSystemAdmin ? 'system' : selectedTopUnit),
    [isSystemAdmin, selectedTopUnit, tenantOptions],
  );
  const loginInfoTopUnit =
    auth.state.loginInfo?.topUnit && auth.state.loginInfo.topUnit !== 'system'
      ? auth.state.loginInfo.topUnit
      : undefined;
  const contextBootstrapTopUnit =
    context.bootstrapTopUnit && context.bootstrapTopUnit !== 'system'
      ? context.bootstrapTopUnit
      : undefined;
  const resolvedTopUnit =
    bootstrappedApplication?.topUnit ??
    matchedBackendApplication?.topUnit ??
    selectedTopUnit ??
    loginInfoTopUnit ??
    contextBootstrapTopUnit;
  const resolvedTenantName =
    bootstrappedApplication?.tenantName ??
    matchedBackendApplication?.tenantName ??
    selectedTenantName ??
    auth.state.loginInfo?.tenantName;
  const selectedTenantTopUnit = selectedTopUnit?.trim();
  const effectiveTenantTopUnit = selectedTenantTopUnit ?? resolvedTopUnit;
  const isWaitingForApplicationTopUnit = Boolean(
    resolvedApplicationId && projectBootstrap.status !== 'ready',
  );
  const applicationListTopUnit =
    selectedTopUnit ??
    (!isWaitingForApplicationTopUnit ? (loginInfoTopUnit ?? contextBootstrapTopUnit) : undefined);
  latestTopUnitRef.current = resolvedTopUnit;
  const workspaceScopeKey = useMemo(() => {
    const topUnit = isWaitingForApplicationTopUnit ? undefined : resolvedTopUnit?.trim();
    const userCode = auth.state.user?.userCode?.trim();
    return auth.state.status === 'authenticated' && topUnit && userCode
      ? `tenant:${topUnit}|user:${userCode}`
      : undefined;
  }, [
    auth.state.status,
    auth.state.user?.userCode,
    isWaitingForApplicationTopUnit,
    resolvedTopUnit,
  ]);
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
      getTopUnit: () => latestTopUnitRef.current,
      getUserCode: () => latestUserCodeRef.current,
      scopeKey: workspaceScopeKey,
      workspaceSyncV2: true,
    });
    setWorkspaceVfsState({ key: workspaceVfsKey, adapter });
    return () => adapter.dispose();
  }, [activeLocodeProjectId, locodeClient, workspaceScopeKey, workspaceVfsKey]);
  const locodeVfsAdapter =
    workspaceVfsState && workspaceVfsState.key === workspaceVfsKey
      ? workspaceVfsState.adapter
      : undefined;

  const redirectToAdminAfterLogin = useCallback(async () => {
    let targetTopUnit: string | undefined;
    try {
      const tenants = await listLocodeUserTenants(locodeClient);
      const availableTenants = tenants.filter((tenant) => tenant.topUnit !== 'system');
      targetTopUnit = selectAvailableTopUnit(
        [context.bootstrapTopUnit, readLastSelectedTopUnit(auth.state.user?.userCode)],
        availableTenants,
      );
    } catch {
      targetTopUnit = normalizeTopUnit(context.bootstrapTopUnit);
    }

    if (targetTopUnit) {
      writePostLoginTopUnit(targetTopUnit);
      writeLastSelectedTopUnit(targetTopUnit, auth.state.user?.userCode);
      try {
        await saveLocodePersonalAppSet(locodeClient, { topUnit: targetTopUnit });
      } catch {
        // Ignore persistence failures so login redirect still succeeds with the URL topUnit hint.
      }
    } else {
      clearPostLoginTopUnit();
    }

    closeCustom();
    redirectToLocodeUrl(
      buildLocodeAdminRedirectUrl(
        window.location.pathname,
        window.location.search,
        targetTopUnit,
        window.location.hash,
      ),
    );
  }, [auth.state.user?.userCode, closeCustom, context.bootstrapTopUnit, locodeClient]);

  useEffect(() => {
    const topUnit = effectiveTenantTopUnit?.trim();
    const userCode = auth.state.user?.userCode?.trim();
    if (!topUnit || !userCode || auth.state.status !== 'authenticated') {
      setResolvedTenantRole(undefined);
      setResolvedTenantRoleName(undefined);
      return;
    }
    let cancelled = false;
    void resolveLocodeTenantRole(locodeClient, { userCode, topUnit })
      .then((roleInfo) => {
        if (cancelled) {
          return;
        }
        setResolvedTenantRole(roleInfo?.roleCode);
        setResolvedTenantRoleName(roleInfo?.roleName ?? roleInfo?.roleCode);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setResolvedTenantRole(undefined);
        setResolvedTenantRoleName(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [auth.state.status, auth.state.user?.userCode, effectiveTenantTopUnit, locodeClient]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      setTenantOptions([]);
      setSelectedTopUnit(undefined);
      setApplicationCache({});
      setBackendApplications([]);
      setTenantApplicationsLoading(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      const postLoginTopUnit = readPostLoginTopUnit();
      if (postLoginTopUnit) {
        clearPostLoginTopUnit();
      }
      const [appSetResult, tenantsResult] = await Promise.allSettled([
        getLocodePersonalAppSet(locodeClient),
        listLocodeUserTenants(locodeClient),
      ]);
      if (cancelled) {
        return;
      }

      const tenants =
        tenantsResult.status === 'fulfilled'
          ? tenantsResult.value.filter((tenant) => isSystemAdmin || tenant.topUnit !== 'system')
          : [];
      const appSetTopUnit =
        appSetResult.status === 'fulfilled' ? appSetResult.value.topUnit : undefined;
      const lastSelectedTopUnit = readLastSelectedTopUnit(auth.state.user?.userCode);
      const loginTopUnit =
        auth.state.loginInfo?.topUnit && auth.state.loginInfo.topUnit !== 'system'
          ? auth.state.loginInfo.topUnit
          : undefined;
      const bootstrapTopUnit =
        context.bootstrapTopUnit && context.bootstrapTopUnit !== 'system'
          ? context.bootstrapTopUnit
          : undefined;
      const preferredTenantCandidates =
        appSetTopUnit === 'system'
          ? [postLoginTopUnit, lastSelectedTopUnit, loginTopUnit, bootstrapTopUnit, appSetTopUnit]
          : [postLoginTopUnit, lastSelectedTopUnit, appSetTopUnit, loginTopUnit, bootstrapTopUnit];
      const fallbackTopUnit =
        selectAvailableTopUnit(preferredTenantCandidates, tenants, {
          allowUnknownWhenNoTenants: tenantsResult.status !== 'fulfilled',
        }) ?? tenants[0]?.topUnit;

      if (appSetResult.status === 'rejected' || tenantsResult.status === 'rejected') {
        notifyWarning('租户偏好或租户列表加载失败，已使用当前登录租户继续');
      }

      setTenantOptions(tenants);
      setSelectedTopUnit((previous) => {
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
    auth.state.loginInfo?.topUnit,
    auth.state.status,
    auth.state.user?.userCode,
    context.bootstrapTopUnit,
    locodeClient,
    notifyWarning,
  ]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      return;
    }
    const refreshTenantOptions = () => {
      void listLocodeUserTenants(locodeClient)
        .then((result) => {
          const tenants = result.filter((tenant) => isSystemAdmin || tenant.topUnit !== 'system');
          setTenantOptions(tenants);
          setSelectedTopUnit((previous) => {
            return selectAvailableTopUnit(
              [previous, readLastSelectedTopUnit(auth.state.user?.userCode)],
              tenants,
            );
          });
        })
        .catch(() => {
          notifyWarning('租户列表加载失败。');
        });
    };
    window.addEventListener('locode:tenant-list-changed', refreshTenantOptions);
    return () => {
      window.removeEventListener('locode:tenant-list-changed', refreshTenantOptions);
    };
  }, [auth.state.status, auth.state.user?.userCode, isSystemAdmin, locodeClient, notifyWarning]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated' || !selectedTopUnit) {
      return;
    }
    writeLastSelectedTopUnit(selectedTopUnit, auth.state.user?.userCode);
  }, [auth.state.status, auth.state.user?.userCode, selectedTopUnit]);

  const handleSelectTenant = useCallback(
    async (topUnit: string) => {
      const nextTopUnit = topUnit.trim();
      if (!nextTopUnit || nextTopUnit === selectedTopUnit) {
        return;
      }
      setSelectedTopUnit(nextTopUnit);
      writeLastSelectedTopUnit(nextTopUnit, auth.state.user?.userCode);
      try {
        await saveLocodePersonalAppSet(locodeClient, { topUnit: nextTopUnit });
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? `租户偏好保存失败：${error.message}`
            : '租户偏好保存失败',
        );
      }
    },
    [auth.state.user?.userCode, locodeClient, notifyWarning, selectedTopUnit],
  );

  const handleCreateLocodeProject = useCallback(
    async (config: ActiveProjectConfig) => {
      try {
        const creationTopUnit = selectedTopUnit ?? resolvedTopUnit ?? auth.state.loginInfo?.topUnit;
        const createdApp = await createAndHydrateLocodeApplication(locodeClient, {
          appName: config.projectName,
          ...(creationTopUnit ? { topUnit: creationTopUnit } : {}),
          ...(auth.state.user?.userCode ? { creator: auth.state.user.userCode } : {}),
          createTime: new Date().toISOString(),
          ...(auth.state.user?.userCode ? { projectManager: auth.state.user.userCode } : {}),
        });
        const nextProjectId = createdApp.applicationId?.trim();
        return {
          ...config,
          ...(nextProjectId
            ? { id: nextProjectId, vfsProjectId: nextProjectId, applicationId: nextProjectId }
            : {}),
          ...(createdApp.topUnit ? { topUnit: createdApp.topUnit } : {}),
          ...(createdApp.tenantName ? { tenantName: createdApp.tenantName } : {}),
          ...(createdApp.appName ? { displayName: createdApp.appName } : {}),
        };
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? `应用创建失败，已保留本地项目：${error.message}`
            : '应用创建失败，已保留本地项目',
        );
        return config;
      }
    },
    [
      auth.state.loginInfo?.topUnit,
      auth.state.user?.userCode,
      locodeClient,
      notifyWarning,
      resolvedTopUnit,
      selectedTopUnit,
    ],
  );

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      setBootstrappedApplication(undefined);
      setProjectBootstrap({ status: 'idle' });
      return;
    }
    if (!resolvedApplicationId) {
      setBootstrappedApplication(undefined);
      setProjectBootstrap({ status: 'ready', urlProjectIdOverride: null });
      return;
    }
    let cancelled = false;
    setProjectBootstrap({ status: 'loading' });
    void ensureLocodeProjectBootstrap(locodeClient, {
      applicationId: resolvedApplicationId,
      ...(bootstrapFallbackTopUnit ? { fallbackTopUnit: bootstrapFallbackTopUnit } : {}),
    })
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (result.status === 'missing' || !result.project) {
          setBootstrappedApplication(undefined);
          setProjectBootstrap({ status: 'ready', urlProjectIdOverride: null });
          notifyWarning('项目不存在或无权限访问');
          return;
        }
        setBootstrappedApplication(result.application);
        setProjectBootstrap({
          status: 'ready',
          projectId: result.project.id ?? result.project.vfsProjectId,
        });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setBootstrappedApplication(undefined);
        setProjectBootstrap({ status: 'ready', urlProjectIdOverride: null });
        notifyWarning(
          error instanceof Error && error.message
            ? `项目初始化失败：${error.message}`
            : '项目初始化失败',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [
    bootstrapFallbackTopUnit,
    auth.state.status,
    locodeClient,
    notifyWarning,
    resolvedApplicationId,
  ]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated' || !activeLocodeProjectId) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await ensureLocodeInternalModules(locodeClient, {
          applicationId: activeLocodeProjectId,
          ...(resolvedTopUnit ? { topUnit: resolvedTopUnit } : {}),
          ...(auth.state.user?.userCode ? { creator: auth.state.user.userCode } : {}),
          createTime: new Date().toISOString(),
        });
      } catch (error) {
        if (!cancelled) {
          notifyWarning(
            error instanceof Error && error.message
              ? `内部模块初始化失败：${error.message}`
              : '内部模块初始化失败',
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    resolvedTopUnit,
    auth.state.status,
    auth.state.user?.userCode,
    activeLocodeProjectId,
    locodeClient,
    notifyWarning,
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
    if (auth.state.status !== 'authenticated' || !applicationListTopUnit) {
      setBackendApplications([]);
      setTenantApplicationsLoading(false);
      return;
    }
    const cachedApplications = applicationCache[applicationListTopUnit];
    if (cachedApplications) {
      setBackendApplications(
        cachedApplications.map((application) => ({
          ...application,
          ...(application.topUnit ? {} : { topUnit: applicationListTopUnit }),
          ...(application.tenantName || !selectedTenantName
            ? {}
            : { tenantName: selectedTenantName }),
        })),
      );
      setTenantApplicationsLoading(false);
      return;
    }
    let cancelled = false;
    setTenantApplicationsLoading(true);
    void listLocodeApplications(locodeClient, {
      topUnit: applicationListTopUnit,
      involved: true,
    })
      .then((applications) => {
        if (!cancelled) {
          const normalizedApplications = applications.map((application) => ({
            ...application,
            ...(application.topUnit ? {} : { topUnit: applicationListTopUnit }),
            ...(application.tenantName || !selectedTenantName
              ? {}
              : { tenantName: selectedTenantName }),
          }));
          setApplicationCache((previous) => ({
            ...previous,
            [applicationListTopUnit]: normalizedApplications,
          }));
          setBackendApplications(normalizedApplications);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setBackendApplications([]);
          notifyWarning(
            error instanceof Error && error.message
              ? `后台项目列表加载失败：${error.message}`
              : '后台项目列表加载失败',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setTenantApplicationsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    applicationCache,
    applicationListTopUnit,
    auth.state.status,
    locodeClient,
    notifyWarning,
    selectedTenantName,
  ]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      setHydratedLocalApplications([]);
      return;
    }
    let cancelled = false;
    const backendApplicationById = new Map(
      backendApplications
        .filter((application) => application.applicationId)
        .map((application) => [application.applicationId!, application]),
    );

    void (async () => {
      const localProjects = await loadProjectList();
      const seenApplicationIds = new Set<string>();
      const projectsToHydrate = localProjects.filter((project) => {
        const applicationId = project.applicationId?.trim();
        if (!applicationId || seenApplicationIds.has(applicationId)) {
          return false;
        }
        seenApplicationIds.add(applicationId);
        const backendApplication = backendApplicationById.get(applicationId);
        return !(
          (project.topUnit && project.tenantName) ||
          (backendApplication?.topUnit && backendApplication.tenantName)
        );
      });

      if (projectsToHydrate.length === 0) {
        if (!cancelled) {
          setHydratedLocalApplications([]);
        }
        return;
      }

      const hydratedApplications = await Promise.all(
        projectsToHydrate.map(async (project): Promise<LocodeApplicationListItem | undefined> => {
          const applicationId = project.applicationId;
          if (!applicationId) {
            return undefined;
          }
          try {
            const detail = await getLocodeApplicationDetail(locodeClient, applicationId);
            const resolvedApplicationId = detail.applicationId ?? applicationId;
            if (cancelled || (!detail.topUnit && !detail.tenantName)) {
              return undefined;
            }
            await upsertProjectInList({
              ...project,
              id: resolvedApplicationId,
              vfsProjectId: resolvedApplicationId,
              applicationId: resolvedApplicationId,
              ...(detail.topUnit ? { topUnit: detail.topUnit } : {}),
              ...(detail.tenantName ? { tenantName: detail.tenantName } : {}),
              ...(detail.appName
                ? { projectName: detail.appName, displayName: detail.appName }
                : {}),
              lastOpenedAt: project.lastOpenedAt,
            });
            const hydratedApplication: LocodeApplicationListItem = {
              ...detail,
              applicationId: resolvedApplicationId,
              ...(detail.appName ? { appName: detail.appName } : { appName: project.projectName }),
            };
            return hydratedApplication;
          } catch {
            return undefined;
          }
        }),
      );

      if (!cancelled) {
        setHydratedLocalApplications(
          hydratedApplications.filter((application): application is LocodeApplicationListItem =>
            Boolean(application),
          ),
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [auth.state.status, backendApplications, locodeClient]);

  useEffect(() => {
    if (auth.state.status === 'unauthenticated') {
      stripAuthPageUrlParams();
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
                          : '密码已过期，请重新设置密码',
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
                    throw new Error('登录失败，请检查账号信息后重试');
                  }
                  await redirectToAdminAfterLogin();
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
    }
  }, [
    auth.ldapDirectories,
    auth.ldapDirectoriesLoading,
    auth.loadCaptcha,
    auth.login,
    auth.state.status,
    closeCustom,
    custom,
    auth.loadFreshCaptcha,
    auth.register,
    auth.resetPassword,
    auth.sendVerifyCode,
    authDialogView,
    loginCaptchaRefreshToken,
    loginDialogSession,
    loginSubmitting,
    prefilledLoginName,
    redirectToAdminAfterLogin,
  ]);

  return {
    auth,
    projectBootstrap,
    previewShellProps: {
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
      ...(resolvedTenantName ? { resolvedTenantName } : {}),
      ...(resolvedTenantRole ? { resolvedTenantRole } : {}),
      ...(resolvedTenantRoleName ? { resolvedTenantRoleName } : {}),
      onLogout: () => {
        void auth.logout();
      },
      onCreateProject: handleCreateLocodeProject,
      backendApplications: knownBackendApplications,
      tenantOptions: orderedTenantOptions,
      ...(selectedTopUnit ? { selectedTopUnit } : {}),
      tenantApplicationsLoading,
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
