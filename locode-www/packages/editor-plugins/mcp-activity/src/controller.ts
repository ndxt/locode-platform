import { createDisplayError } from '@shenbi/i18n/core';
import { i18n } from './i18n';
import type {
  McpActivityEventV1,
  McpActivityTarget,
  McpActivityUpdateV1,
} from '@shenbi/locode-mcp-activity';

export type McpActivityFollowMode = 'smart' | 'off';
export type McpActivityTargetOutcome =
  | 'pending'
  | 'opened'
  | 'background'
  | 'conflict'
  | 'not-found'
  | 'failed';

export interface McpActivityStoredTarget {
  target: McpActivityTarget;
  outcome: McpActivityTargetOutcome;
  message?: string | undefined;
}

export interface McpActivityOperationRecord {
  operationId: string;
  eventId: string;
  phase: McpActivityEventV1['phase'];
  status: McpActivityEventV1['phase'] | 'conflict';
  toolName: string;
  occurredAt: string;
  updatedAt: number;
  startedAt?: number | undefined;
  targets: McpActivityStoredTarget[];
  primaryTargetId?: string | undefined;
  failure?: string | undefined;
  unread: boolean;
  source: 'mcp' | 'browser-agent';
}

export interface McpActivityControllerSnapshot {
  records: McpActivityOperationRecord[];
  unreadCount: number;
  followMode: McpActivityFollowMode;
}

export interface McpActivityNavigationResult {
  outcome: Exclude<McpActivityTargetOutcome, 'pending'>;
  message?: string | undefined;
  previewFileId?: string | undefined;
}

export type McpActivityNavigationIntent = 'automatic' | 'manual';

export interface McpActivityConflictComparison {
  title: string;
  handled?: boolean | undefined;
  localLabel?: string | undefined;
  remoteLabel?: string | undefined;
  language: string;
  local: string;
  remote: string;
}

export type McpActivityConflictResolution = 'keep-local' | 'accept-remote';

export interface McpBrowserWorkspaceChange {
  operation: 'write' | 'move' | 'mkdir';
  path: string;
  previousPath?: string | undefined;
  fileId?: string | undefined;
}

export interface McpActivityRuntime {
  syncWorkspace?: ((activity: McpActivityEventV1) => Promise<void>) | undefined;
  navigateTarget: (
    target: McpActivityTarget,
    options: {
      activate: boolean;
      activity: McpActivityEventV1;
      intent: McpActivityNavigationIntent;
      replacePreviewFileId?: string | undefined;
    },
  ) => Promise<McpActivityNavigationResult>;
  navigateBrowserWorkspaceChange?: (
    change: McpBrowserWorkspaceChange,
    options: { activate: boolean },
  ) => Promise<McpActivityNavigationResult>;
  readConflictComparison?: (
    target: McpActivityTarget,
    activity: McpActivityEventV1,
  ) => Promise<McpActivityConflictComparison>;
  resolveConflict?: (
    target: McpActivityTarget,
    resolution: McpActivityConflictResolution,
    activity: McpActivityEventV1,
  ) => Promise<McpActivityNavigationResult>;
  notify?: ((level: 'success' | 'warning' | 'error', message: string) => void) | undefined;
}

export interface CreateMcpActivityControllerOptions {
  applicationId: string;
  statusScope: string;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined;
  now?: (() => number) | undefined;
  canSmartFollow?: (() => boolean) | undefined;
  isNavigationOwner?: (() => boolean) | undefined;
  windowId?: string | undefined;
}

export interface RecordLocalActivityInput {
  operationId: string;
  toolName: string;
  targets?: McpActivityTarget[] | undefined;
  phase?: McpActivityEventV1['phase'] | undefined;
  failure?: string | undefined;
}

export interface McpActivityController {
  getSnapshot: () => McpActivityControllerSnapshot;
  getLastSequence: () => number;
  subscribe: (listener: () => void) => () => void;
  setRuntime: (runtime: McpActivityRuntime | undefined) => void;
  setCommandExecutor: (
    executor: ((commandId: string, payload?: unknown) => unknown | Promise<unknown>) | undefined,
  ) => void;
  executeCommand: (commandId: string, payload?: unknown) => Promise<unknown>;
  ingest: (activities: readonly McpActivityUpdateV1[]) => Promise<number>;
  openTarget: (operationId: string, targetId: string) => Promise<boolean>;
  compareConflict: (
    operationId: string,
    targetId: string,
  ) => Promise<McpActivityConflictComparison>;
  resolveConflict: (
    operationId: string,
    targetId: string,
    resolution: McpActivityConflictResolution,
  ) => Promise<boolean>;
  /** Reconcile only conflicts observed before a successful workspace recovery. */
  markFileConflictsResolved: (
    fileIds: readonly string[],
    observed: McpActivityControllerSnapshot,
  ) => void;
  ingestBrowserWorkspaceChange: (change: McpBrowserWorkspaceChange) => Promise<boolean>;
  recordLocalActivity: (input: RecordLocalActivityInput) => void;
  setFollowMode: (mode: McpActivityFollowMode) => void;
  markAllRead: () => void;
  clear: () => void;
  dispose: () => void;
}

const MAX_RECORDS = 100;
const RECORD_TTL_MS = 24 * 60 * 60 * 1_000;
const MAX_SEEN_EVENT_IDS = 300;
const SMART_FOLLOW_IDLE_MS = 2_000;

export function getMcpActivityStorageKey(applicationId: string, statusScope: string): string {
  return `locode.mcp.activity:${applicationId}:${statusScope}`;
}

export function readPersistedMcpActivitySequence(
  applicationId: string,
  statusScope: string,
  storage: Pick<Storage, 'getItem'> | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : undefined,
): number {
  if (!storage) return 0;
  try {
    const raw = storage.getItem(getMcpActivityStorageKey(applicationId, statusScope));
    if (!raw) return 0;
    const value = JSON.parse(raw) as { lastSequence?: unknown };
    return typeof value.lastSequence === 'number' &&
      Number.isSafeInteger(value.lastSequence) &&
      value.lastSequence >= 0
      ? value.lastSequence
      : 0;
  } catch {
    return 0;
  }
}

interface PersistedState {
  records: McpActivityOperationRecord[];
  followMode: McpActivityFollowMode;
  seenEventIds: string[];
  lastSequence: number;
}

function isBrowserInputFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return false;
  if (active.isContentEditable) return true;
  const tagName = active.tagName.toLowerCase();
  // The page canvas itself is an iframe. Treating every focused iframe as text input prevents MCP
  // from ever following a newly generated page while the user is merely viewing the canvas.
  return tagName === 'input' || tagName === 'textarea' || tagName === 'select';
}

function hasBlockingOverlay(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector(
      '[aria-modal="true"], .ant-modal-wrap:not([style*="display: none"]), body.is-dragging',
    ),
  );
}

function defaultCanSmartFollow(lastInteractionAt: number, now: number): boolean {
  if (typeof document === 'undefined') return true;
  // Activating a Locode editor tab does not focus the browser window. While Locode is hidden or
  // unfocused, prepare the latest completed resource so it is already active when the user returns.
  if (document.visibilityState !== 'visible') return true;
  if (typeof document.hasFocus === 'function' && !document.hasFocus()) return true;
  if (now - lastInteractionAt < SMART_FOLLOW_IDLE_MS) return false;
  return !isBrowserInputFocused() && !hasBlockingOverlay();
}

function cloneRecord(record: McpActivityOperationRecord): McpActivityOperationRecord {
  return {
    ...record,
    targets: record.targets.map((item) => ({ ...item, target: { ...item.target } })),
  };
}

function parsePersistedState(raw: string | null, now: number): PersistedState | undefined {
  if (!raw) return undefined;
  try {
    const value = JSON.parse(raw) as Partial<PersistedState>;
    const records = Array.isArray(value.records)
      ? value.records
          .filter(
            (item): item is McpActivityOperationRecord =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof item.operationId === 'string' &&
              typeof item.updatedAt === 'number' &&
              now - item.updatedAt <= RECORD_TTL_MS &&
              Array.isArray(item.targets),
          )
          .slice(0, MAX_RECORDS)
      : [];
    return {
      records,
      followMode: value.followMode === 'off' ? 'off' : 'smart',
      seenEventIds: Array.isArray(value.seenEventIds)
        ? value.seenEventIds
            .filter((item): item is string => typeof item === 'string')
            .slice(-MAX_SEEN_EVENT_IDS)
        : [],
      lastSequence:
        typeof value.lastSequence === 'number' && Number.isFinite(value.lastSequence)
          ? value.lastSequence
          : 0,
    };
  } catch {
    return undefined;
  }
}

function resolvePrimaryTarget(activity: McpActivityEventV1): McpActivityTarget | undefined {
  if (activity.primaryTargetId) {
    const explicit = activity.targets.find(
      (target) => target.targetId === activity.primaryTargetId,
    );
    if (explicit) return explicit;
  }
  return [...activity.targets]
    .reverse()
    .find((target) => target.kind !== 'workspace-node' || target.action !== 'deleted');
}

function inferBrowserFileSurface(
  path: string,
): Extract<McpActivityTarget, { kind: 'file' }>['surface'] | undefined {
  const lowerPath = path.toLowerCase();
  if (lowerPath.endsWith('.mobile.json')) return 'mobile';
  if (lowerPath.endsWith('.api.json')) return 'api';
  if (lowerPath.endsWith('.flow.json')) return 'flow';
  if (lowerPath.endsWith('.page.tsx')) return 'react-page';
  if (lowerPath.endsWith('.page.json')) return 'page';
  return undefined;
}

export function createMcpActivityController(
  options: CreateMcpActivityControllerOptions,
): McpActivityController {
  const now = options.now ?? Date.now;
  const storage =
    options.storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  const storageKey = getMcpActivityStorageKey(options.applicationId, options.statusScope);
  let persistedRaw: string | null;
  try {
    persistedRaw = storage?.getItem(storageKey) ?? null;
  } catch {
    persistedRaw = null;
  }
  const persisted = parsePersistedState(persistedRaw, now());
  let records = persisted?.records.map(cloneRecord) ?? [];
  let followMode = persisted?.followMode ?? 'smart';
  let seenEventIds = persisted?.seenEventIds ?? [];
  let seenEventIdSet = new Set(seenEventIds);
  let lastSequence = persisted?.lastSequence ?? 0;
  let runtime: McpActivityRuntime | undefined;
  let commandExecutor:
    | ((commandId: string, payload?: unknown) => unknown | Promise<unknown>)
    | undefined;
  const commandExecutorWaiters = new Set<() => void>();
  let ingestTail: Promise<void> = Promise.resolve();
  let automaticPreviewFileId: string | undefined;
  let disposed = false;
  let lastInteractionAt = 0;
  let pointerInteractionActive = false;
  const listeners = new Set<() => void>();
  const windowId = options.windowId ?? Math.random().toString(36).slice(2);
  const channelName = `locode-mcp-activity:${options.applicationId}:${options.statusScope}`;
  const peers = new Map<
    string,
    { visible: boolean; focused: boolean; interactedAt: number; seenAt: number }
  >();
  const channel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(channelName) : undefined;

  const buildSnapshot = (): McpActivityControllerSnapshot => ({
    records: records.map(cloneRecord),
    unreadCount: records.filter((record) => record.unread).length,
    followMode,
  });
  let snapshot = buildSnapshot();
  const getSnapshot = (): McpActivityControllerSnapshot => snapshot;

  const persist = () => {
    if (!storage) return;
    try {
      storage.setItem(
        storageKey,
        JSON.stringify({
          records,
          followMode,
          seenEventIds,
          lastSequence,
        } satisfies PersistedState),
      );
    } catch {
      // Persistence is best-effort (private mode and quota errors must not break navigation).
    }
  };

  const emit = () => {
    snapshot = buildSnapshot();
    persist();
    for (const listener of listeners) listener();
  };

  const presence = () => ({
    type: 'presence' as const,
    windowId,
    visible: typeof document === 'undefined' || document.visibilityState === 'visible',
    focused: typeof document === 'undefined' || document.hasFocus(),
    interactedAt: lastInteractionAt,
    seenAt: now(),
  });

  const broadcastPresence = () => channel?.postMessage(presence());
  let lastPresenceReplyAt = 0;
  const noteInteraction = () => {
    lastInteractionAt = now();
    broadcastPresence();
  };
  const notePointerInteractionStart = () => {
    pointerInteractionActive = true;
    noteInteraction();
  };
  const notePointerInteractionEnd = () => {
    pointerInteractionActive = false;
    noteInteraction();
  };
  const handleChannelMessage = (event: MessageEvent) => {
    const value = event.data as Partial<ReturnType<typeof presence>> | undefined;
    if (value?.type !== 'presence' || !value.windowId || value.windowId === windowId) return;
    peers.set(value.windowId, {
      visible: value.visible === true,
      focused: value.focused === true,
      interactedAt: typeof value.interactedAt === 'number' ? value.interactedAt : 0,
      seenAt: typeof value.seenAt === 'number' ? value.seenAt : now(),
    });
    if (now() - lastPresenceReplyAt > 500) {
      lastPresenceReplyAt = now();
      broadcastPresence();
    }
  };
  let presenceTimer: ReturnType<typeof setInterval> | undefined;
  if (channel) {
    channel.addEventListener('message', handleChannelMessage);
    broadcastPresence();
    presenceTimer = setInterval(broadcastPresence, 2_000);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', notePointerInteractionStart, true);
    window.addEventListener('pointerup', notePointerInteractionEnd, true);
    window.addEventListener('pointercancel', notePointerInteractionEnd, true);
    window.addEventListener('keydown', noteInteraction, true);
    window.addEventListener('focus', broadcastPresence);
    window.addEventListener('blur', broadcastPresence);
    document.addEventListener('visibilitychange', broadcastPresence);
  }

  const isNavigationOwner = () => {
    if (options.isNavigationOwner) return options.isNavigationOwner();
    const timestamp = now();
    const candidates = [
      presence(),
      ...[...peers.entries()]
        .filter(([, peer]) => timestamp - peer.seenAt < 6_000)
        .map(([peerWindowId, peer]) => ({
          windowId: peerWindowId,
          type: 'presence' as const,
          ...peer,
        })),
    ];
    // Always elect one live window so completed operations can still open their resources in the
    // background. Visibility/focus only decide which window owns navigation; canActivate keeps
    // foreground switching behind the stricter smart-follow guards below.
    candidates.sort((left, right) => {
      if (left.visible !== right.visible) return left.visible ? -1 : 1;
      if (left.focused !== right.focused) return left.focused ? -1 : 1;
      if (left.interactedAt !== right.interactedAt) return right.interactedAt - left.interactedAt;
      return left.windowId.localeCompare(right.windowId);
    });
    return candidates[0]?.windowId === windowId;
  };

  const canActivate = () => {
    if (followMode === 'off' || !isNavigationOwner()) return false;
    if (pointerInteractionActive) return false;
    return options.canSmartFollow
      ? options.canSmartFollow()
      : defaultCanSmartFollow(lastInteractionAt, now());
  };

  const updateTargetOutcome = (
    operationId: string,
    targetId: string,
    result: McpActivityNavigationResult,
  ) => {
    records = records.map((record) => {
      if (record.operationId !== operationId) return record;
      const targets = record.targets.map((item) =>
        item.target.targetId === targetId
          ? {
              ...item,
              outcome: result.outcome,
              ...(result.message ? { message: result.message } : {}),
            }
          : item,
      );
      const hasConflict = targets.some((item) => item.outcome === 'conflict');
      return {
        ...record,
        targets,
        status: hasConflict ? 'conflict' : record.phase,
        updatedAt: now(),
      };
    });
    emit();
  };

  const navigateActivity = async (activity: McpActivityUpdateV1) => {
    if (!runtime || activity.phase !== 'succeeded') return;
    try {
      await runtime.syncWorkspace?.(activity);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : i18n.t('errors.sync', { ns: 'pluginMcpActivity' });
      for (const target of activity.targets) {
        updateTargetOutcome(activity.operationId, target.targetId, {
          outcome: 'failed',
          message,
        });
      }
      runtime.notify?.(
        'error',
        i18n.t('notice.syncFailed', { ns: 'pluginMcpActivity', message: message }),
      );
      return;
    }
    // Every window keeps its local workspace and activity history current. Only the elected owner
    // performs UI navigation/toasts, so one MCP operation cannot fan out tabs. An unfocused owner
    // still opens targets in the background; canActivate separately guards foreground switching.
    if (!isNavigationOwner()) return;
    const primary = resolvePrimaryTarget(activity);
    const activatePrimary = canActivate();
    const targets = activity.targets.filter((target) => target.targetId !== primary?.targetId);
    if (primary) targets.push(primary);
    let conflictCount = 0;
    let failureCount = 0;
    for (const target of targets) {
      const activate = target.targetId === primary?.targetId && activatePrimary;
      const canUseAutomaticPreview = target.kind === 'file' || target.kind === 'workspace-node';
      let result: McpActivityNavigationResult;
      try {
        result = await runtime.navigateTarget(target, {
          activate,
          activity,
          intent: 'automatic',
          ...(canUseAutomaticPreview && automaticPreviewFileId
            ? { replacePreviewFileId: automaticPreviewFileId }
            : {}),
        });
      } catch (error) {
        result = {
          outcome: 'failed',
          message: error instanceof Error ? error.message : String(error),
        };
      }
      if (canUseAutomaticPreview && result.previewFileId) {
        automaticPreviewFileId = result.previewFileId;
      }
      if (result.outcome === 'conflict') conflictCount += 1;
      if (result.outcome === 'failed' || result.outcome === 'not-found') failureCount += 1;
      updateTargetOutcome(activity.operationId, target.targetId, result);
    }
    const count = activity.targets.length;
    if (conflictCount > 0) {
      runtime.notify?.(
        'warning',
        i18n.t('notice.conflicts', {
          ns: 'pluginMcpActivity',
          count: count,
          conflicts: conflictCount,
        }),
      );
    } else if (failureCount > 0) {
      runtime.notify?.(
        'warning',
        i18n.t('notice.unavailable', { ns: 'pluginMcpActivity', count: failureCount }),
      );
    } else {
      runtime.notify?.(
        'success',
        activatePrimary
          ? i18n.t('notice.updated', { ns: 'pluginMcpActivity', count: count })
          : i18n.t('notice.completed', { ns: 'pluginMcpActivity', count: count }),
      );
    }
  };

  const addOrUpdateRecord = (activity: McpActivityEventV1, source: 'mcp' | 'browser-agent') => {
    const existing = records.find((record) => record.operationId === activity.operationId);
    const targetStateById = new Map(existing?.targets.map((item) => [item.target.targetId, item]));
    const next: McpActivityOperationRecord = {
      operationId: activity.operationId,
      eventId: activity.eventId,
      phase: activity.phase,
      status: activity.phase,
      toolName: activity.toolName,
      occurredAt: activity.occurredAt,
      updatedAt: now(),
      ...(activity.phase === 'started'
        ? { startedAt: now() }
        : existing?.startedAt
          ? { startedAt: existing.startedAt }
          : {}),
      targets: activity.targets.map(
        (target) => targetStateById.get(target.targetId) ?? { target, outcome: 'pending' },
      ),
      ...(activity.primaryTargetId ? { primaryTargetId: activity.primaryTargetId } : {}),
      ...(activity.failure ? { failure: activity.failure.message } : {}),
      unread: true,
      source,
    };
    records = [next, ...records.filter((record) => record.operationId !== next.operationId)]
      .filter((record) => now() - record.updatedAt <= RECORD_TTL_MS)
      .slice(0, MAX_RECORDS);
    emit();
  };

  return {
    getSnapshot,
    getLastSequence: () => lastSequence,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setRuntime: (nextRuntime) => {
      runtime = nextRuntime;
    },
    setCommandExecutor: (nextExecutor) => {
      commandExecutor = nextExecutor;
      if (nextExecutor) {
        for (const waiter of commandExecutorWaiters) waiter();
        commandExecutorWaiters.clear();
      }
    },
    executeCommand: async (commandId, payload) => {
      if (!commandExecutor) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            commandExecutorWaiters.delete(ready);
            resolve();
          }, 2_000);
          const ready = () => {
            clearTimeout(timer);
            resolve();
          };
          commandExecutorWaiters.add(ready);
        });
      }
      if (!commandExecutor)
        throw createDisplayError(() =>
          i18n.t('errors.workbenchNotReady', { ns: 'pluginMcpActivity' }),
        );
      return await commandExecutor(commandId, payload);
    },
    ingest: (activities) => {
      // WebSocket messages can extend the current React batch while an earlier batch is still
      // synchronizing. Serialize controller ingestion so navigation remains sequence-ordered and
      // the later batch cannot acknowledge completion before the earlier one has finished.
      const task = ingestTail.then(async () => {
        let accepted = 0;
        for (const activity of [...activities].sort(
          (left, right) => left.sequence - right.sequence,
        )) {
          if (
            activity.applicationId !== options.applicationId ||
            activity.statusScope !== options.statusScope ||
            activity.expiresAt <= now() ||
            seenEventIdSet.has(activity.eventId) ||
            activity.sequence <= lastSequence
          ) {
            continue;
          }
          accepted += 1;
          lastSequence = activity.sequence;
          seenEventIds.push(activity.eventId);
          if (seenEventIds.length > MAX_SEEN_EVENT_IDS) {
            seenEventIds = seenEventIds.slice(-MAX_SEEN_EVENT_IDS);
          }
          seenEventIdSet = new Set(seenEventIds);
          addOrUpdateRecord(activity, 'mcp');
          await navigateActivity(activity);
        }
        return accepted;
      });
      ingestTail = task.then(
        () => undefined,
        () => undefined,
      );
      return task;
    },
    openTarget: async (operationId, targetId) => {
      const record = records.find((item) => item.operationId === operationId);
      const storedTarget = record?.targets.find((item) => item.target.targetId === targetId);
      if (!runtime || !record || !storedTarget) return false;
      const activity: McpActivityEventV1 = {
        schemaVersion: 1,
        eventId: record.eventId,
        operationId: record.operationId,
        phase: record.phase,
        applicationId: options.applicationId,
        statusScope: options.statusScope,
        occurredAt: record.occurredAt,
        toolName: record.toolName,
        targets: record.targets.map((item) => item.target),
        primaryTargetId: targetId,
      };
      try {
        await runtime.syncWorkspace?.(activity);
      } catch (error) {
        updateTargetOutcome(operationId, targetId, {
          outcome: 'failed',
          message:
            error instanceof Error
              ? error.message
              : i18n.t('errors.sync', { ns: 'pluginMcpActivity' }),
        });
        return false;
      }
      const result = await runtime.navigateTarget(storedTarget.target, {
        activate: true,
        activity,
        intent: 'manual',
      });
      updateTargetOutcome(operationId, targetId, result);
      return result.outcome === 'opened' || result.outcome === 'background';
    },
    compareConflict: async (operationId, targetId) => {
      const record = records.find((item) => item.operationId === operationId);
      const storedTarget = record?.targets.find((item) => item.target.targetId === targetId);
      if (!runtime?.readConflictComparison || !record || !storedTarget) {
        throw createDisplayError(() =>
          i18n.t('errors.comparisonUnsupported', { ns: 'pluginMcpActivity' }),
        );
      }
      const activity: McpActivityEventV1 = {
        schemaVersion: 1,
        eventId: record.eventId,
        operationId: record.operationId,
        phase: record.phase,
        applicationId: options.applicationId,
        statusScope: options.statusScope,
        occurredAt: record.occurredAt,
        toolName: record.toolName,
        targets: record.targets.map((item) => item.target),
        primaryTargetId: targetId,
      };
      return await runtime.readConflictComparison(storedTarget.target, activity);
    },
    markFileConflictsResolved: (fileIds, observed) => {
      const recovered = new Set(fileIds);
      let changed = false;
      records = records.map((record) => {
        const previous = observed.records.find(
          (item) => item.operationId === record.operationId && item.eventId === record.eventId,
        );
        if (!previous) return record;
        const targets = record.targets.map((item) => {
          const target = item.target;
          const fileId =
            target.kind === 'file'
              ? target.fileId
              : target.kind === 'workspace-node'
                ? (target.fileId ?? target.nodeId)
                : undefined;
          if (
            !fileId ||
            !recovered.has(fileId) ||
            item.outcome !== 'conflict' ||
            !previous.targets.some(
              (observedTarget) =>
                observedTarget.target.targetId === target.targetId &&
                observedTarget.outcome === 'conflict',
            )
          )
            return item;
          changed = true;
          return {
            ...item,
            outcome: 'background' as const,
            message: i18n.t('notice.conflictResolved', { ns: 'pluginMcpActivity' }),
          };
        });
        return targets.some((item, index) => item !== record.targets[index])
          ? {
              ...record,
              targets,
              status: targets.some((item) => item.outcome === 'conflict')
                ? ('conflict' as const)
                : record.phase,
              updatedAt: now(),
            }
          : record;
      });
      if (changed) emit();
    },
    resolveConflict: async (operationId, targetId, resolution) => {
      const record = records.find((item) => item.operationId === operationId);
      const storedTarget = record?.targets.find((item) => item.target.targetId === targetId);
      if (!runtime?.resolveConflict || !record || !storedTarget) return false;
      const activity: McpActivityEventV1 = {
        schemaVersion: 1,
        eventId: record.eventId,
        operationId: record.operationId,
        phase: record.phase,
        applicationId: options.applicationId,
        statusScope: options.statusScope,
        occurredAt: record.occurredAt,
        toolName: record.toolName,
        targets: record.targets.map((item) => item.target),
        primaryTargetId: targetId,
      };
      const result = await runtime.resolveConflict(storedTarget.target, resolution, activity);
      if (records.find((item) => item.operationId === operationId)?.eventId === record.eventId)
        updateTargetOutcome(operationId, targetId, result);
      return result.outcome === 'opened' || result.outcome === 'background';
    },
    ingestBrowserWorkspaceChange: async (change) => {
      if (!runtime?.navigateBrowserWorkspaceChange) return false;
      const normalizedPath = change.path.trim();
      if (!normalizedPath) return false;
      const operationId = `browser:${change.operation}:${change.previousPath ?? ''}:${normalizedPath}`;
      const fileSurface = change.fileId ? inferBrowserFileSurface(normalizedPath) : undefined;
      const target: McpActivityTarget = fileSurface
        ? {
            targetId: `file:${change.fileId}`,
            kind: 'file',
            fileId: change.fileId!,
            surface: fileSurface,
            action: change.operation === 'move' ? 'moved' : 'updated',
            label: `Browser Agent ${change.operation === 'move' ? '移动' : '写入'} · ${normalizedPath}`,
          }
        : {
            targetId: `workspace:${normalizedPath}`,
            kind: 'workspace-node',
            action: change.operation === 'mkdir' ? 'mkdir' : 'moved',
            label: `Browser Agent ${change.operation === 'write' ? '写入' : change.operation === 'move' ? '移动' : '创建目录'} · ${normalizedPath}`,
            ...(change.fileId ? { fileId: change.fileId } : {}),
            path: normalizedPath,
          };
      const activity: McpActivityEventV1 = {
        schemaVersion: 1,
        eventId: `${operationId}:${now()}`,
        operationId,
        phase: 'succeeded',
        applicationId: options.applicationId,
        statusScope: options.statusScope,
        occurredAt: new Date(now()).toISOString(),
        toolName: 'Browser Agent',
        targets: [target],
        primaryTargetId: target.targetId,
      };
      addOrUpdateRecord(activity, 'browser-agent');
      // Browser Agent writes use the same single-window navigation rule as remote MCP activity.
      // Returning handled suppresses the legacy fallback while a hidden/non-owner tab only keeps
      // the activity record for later user navigation.
      if (!isNavigationOwner()) return true;
      const result = await runtime.navigateBrowserWorkspaceChange(change, {
        activate: canActivate(),
      });
      updateTargetOutcome(operationId, target.targetId, result);
      return (
        result.outcome === 'opened' ||
        result.outcome === 'background' ||
        result.outcome === 'conflict'
      );
    },
    recordLocalActivity: (input) => {
      const phase = input.phase ?? (input.failure ? 'failed' : 'succeeded');
      const activity: McpActivityEventV1 = {
        schemaVersion: 1,
        eventId: `${input.operationId}:${now()}`,
        operationId: input.operationId,
        phase,
        applicationId: options.applicationId,
        statusScope: options.statusScope,
        occurredAt: new Date(now()).toISOString(),
        toolName: input.toolName,
        targets: input.targets ?? [],
        ...(phase === 'failed' && input.failure ? { failure: { message: input.failure } } : {}),
      };
      addOrUpdateRecord(activity, 'browser-agent');
    },
    setFollowMode: (mode) => {
      if (followMode === mode) return;
      followMode = mode;
      emit();
    },
    markAllRead: () => {
      if (!records.some((record) => record.unread)) return;
      records = records.map((record) => ({ ...record, unread: false }));
      emit();
    },
    clear: () => {
      records = [];
      emit();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      runtime = undefined;
      commandExecutor = undefined;
      for (const waiter of commandExecutorWaiters) waiter();
      commandExecutorWaiters.clear();
      listeners.clear();
      if (channel) {
        channel.removeEventListener('message', handleChannelMessage);
        channel.close();
      }
      if (presenceTimer) clearInterval(presenceTimer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointerdown', notePointerInteractionStart, true);
        window.removeEventListener('pointerup', notePointerInteractionEnd, true);
        window.removeEventListener('pointercancel', notePointerInteractionEnd, true);
        window.removeEventListener('keydown', noteInteraction, true);
        window.removeEventListener('focus', broadcastPresence);
        window.removeEventListener('blur', broadcastPresence);
        document.removeEventListener('visibilitychange', broadcastPresence);
      }
    },
  };
}
