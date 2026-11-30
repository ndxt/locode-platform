import { useDisplayMessageState } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import React from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Dropdown,
  Empty,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from 'antd';
import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { VERSION_NAVIGATION_ITEMS, type VersionSection } from './version-navigation';
import {
  PROJECT_VERSION_COMMANDS as COMMANDS,
  releaseRejection,
  versionImportRebindDiagnostic,
  versionImportUpdateKeys,
  versionRecord,
  versionRows,
  versionString,
  type VersionRecord,
  type VersionSelection,
} from './version-commands';
import { ALL_VERSION_CONTENT, VersionSelectionView } from './VersionSelection';
import {
  describeVersionSource,
  VersionDiagnostics,
  versionSourceObjectKey,
} from './VersionDiagnostics';
import { VersionImportSessionPanel } from './VersionImportSessionPanel';
import { ProjectKnowledgeSubmission } from './ProjectKnowledgeSubmission';
import { TemplateApplicationButton } from './TemplateApplicationButton';
import { VersionImportSkipActions, importActionObjects } from './VersionImportSkipActions';
import { VersionImportDetails } from './VersionImportDetails';
import { VersionRoleGrantSkips } from './VersionImportRoles';
import { ImportCatalogSummary } from './VersionImportReview';
import { gitConfigurationChanges } from './settings-workbench-commands';
import {
  VersionImportRetention,
  versionImportRetentionObject,
  versionImportRetentionCategoryLabel,
} from './VersionImportRetention';
import './version-style.css';
type Plan = {
  kind: 'snapshot' | 'release' | 'import' | 'export' | 'restore' | 'sync';
  data: VersionRecord;
  updateKeys?: VersionRecord[];
  confirmedUpdateKeys?: VersionRecord[];
  designSkippedObjectKeys?: VersionRecord[];
  replan?: (keys: VersionRecord[], skippedObjectKeys?: VersionRecord[]) => Promise<VersionRecord>;
  source?: VersionRecord;
  targets?: VersionRecord;
  selection?: VersionSelection;
};
type Invoke = (command: string, payload?: unknown) => Promise<unknown>;
const OPERATION_NAMES: Record<string, string> = {
  get LOCAL_CORRUPT() {
    return i18n.t('operations.corruptLocalState', { ns: 'pluginAppSettings' });
  },
  get LOCAL_QUARANTINED() {
    return i18n.t('operations.quarantinedState', { ns: 'pluginAppSettings' });
  },
  get RECOVERY_AVAILABLE() {
    return i18n.t('operations.serverReviewState', { ns: 'pluginAppSettings' });
  },
  get LOCAL_INACCESSIBLE() {
    return i18n.t('operations.localTrackingUnavailable', { ns: 'pluginAppSettings' });
  },
  get ABANDONED() {
    return i18n.t('operations.abandoned', { ns: 'pluginAppSettings' });
  },
  get SUCCEEDED() {
    return i18n.t('operations.succeeded', { ns: 'pluginAppSettings' });
  },
  get RUNNING() {
    return i18n.t('operations.running', { ns: 'pluginAppSettings' });
  },
  get FAILED() {
    return i18n.t('operations.failed', { ns: 'pluginAppSettings' });
  },
  get NEEDS_REVIEW() {
    return i18n.t('operations.needsReview', { ns: 'pluginAppSettings' });
  },
};
const ACTION_NAMES: Record<string, string> = {
  get SKIP() {
    return i18n.t('actions.skip', { ns: 'pluginAppSettings' });
  },
  get CREATE() {
    return i18n.t('actions.create', { ns: 'pluginAppSettings' });
  },
  get UPDATE() {
    return i18n.t('actions.update', { ns: 'pluginAppSettings' });
  },
  get REUSE() {
    return i18n.t('actions.reuse', { ns: 'pluginAppSettings' });
  },
  get KEEP_TARGET() {
    return i18n.t('actions.keepTarget', { ns: 'pluginAppSettings' });
  },
  get REMOVE() {
    return i18n.t('delete', { ns: 'common' });
  },
};
const GIT_CHANGE_NAMES: Record<string, string> = {
  get ADD() {
    return i18n.t('actions.create', { ns: 'pluginAppSettings' });
  },
  get MODIFY() {
    return i18n.t('actions.modify', { ns: 'pluginAppSettings' });
  },
  get DELETE() {
    return i18n.t('delete', { ns: 'common' });
  },
  get RENAME() {
    return i18n.t('rename', { ns: 'common' });
  },
  get COPY() {
    return i18n.t('actions.copy', { ns: 'pluginAppSettings' });
  },
};
function sameNativeKey(left: VersionRecord, right: VersionRecord) {
  return (
    Object.keys(left).length === Object.keys(right).length &&
    Object.entries(left).every(([field, value]) => right[field] === value)
  );
}
function importSourceName(plan: Plan, key: VersionRecord) {
  return describeVersionSource(plan.source, key).name;
}
function importTargetName(plan: Plan, key: VersionRecord) {
  return (
    versionRows(plan.targets?.resources ?? []).find(
      (row) =>
        row.kind === key.kind && sameNativeKey(versionRecord(row.key), versionRecord(key.key)),
    )?.name || i18n.t('bindings.serverVerifiedTarget', { ns: 'pluginAppSettings' })
  );
}
function Counts({
  value,
  excludeKeepTarget = false,
}: {
  value: unknown;
  excludeKeepTarget?: boolean;
}) {
  useCurrentLocale();
  if (!value || typeof value !== 'object') return null;
  return (
    <Space wrap>
      {Object.entries(versionRecord(value))
        .filter(([key]) => !excludeKeepTarget || key !== 'KEEP_TARGET')
        .map(([key, count]) => (
          <Tag key={key}>
            {ACTION_NAMES[key] ??
              (key === 'objects'
                ? i18n.t('kinds.object', { ns: 'pluginAppSettings' })
                : key === 'files'
                  ? i18n.t('kinds.file', { ns: 'pluginAppSettings' })
                  : key)}
            ：{String(count)}
          </Tag>
        ))}
    </Space>
  );
}
function ExportPanel({ invoke, onPlan }: { invoke: Invoke; onPlan: (value: Plan) => void }) {
  useCurrentLocale();
  const [source, setSource] = React.useState<VersionRecord>();
  const [selection, setSelection] = React.useState<VersionSelection>(ALL_VERSION_CONTENT);
  const [sourceType, setSourceType] = React.useState<'CURRENT' | 'RELEASE'>('CURRENT');
  const [releases, setReleases] = React.useState<VersionRecord[]>([]);
  const [versionId, setVersionId] = React.useState<string>();
  const [error, setError] = useDisplayMessageState();
  const [busy, setBusy] = React.useState(false);
  const requestSequence = React.useRef(0);
  const request = async (task: (isCurrent: () => boolean) => Promise<void>) => {
    const sequence = ++requestSequence.current;
    const isCurrent = () => sequence === requestSequence.current;
    setBusy(true);
    setError(() => '');
    try {
      await task(isCurrent);
    } catch (failure) {
      if (isCurrent())
        setError(() =>
          failure instanceof Error
            ? failure.message
            : i18n.t('feedback.operationFailed', { ns: 'pluginAppSettings' }),
        );
    } finally {
      if (isCurrent()) setBusy(false);
    }
  };
  React.useEffect(() => {
    let current = true;
    void invoke(COMMANDS.releases)
      .then((value) => {
        if (current) setReleases(versionRows(value));
      })
      .catch((failure) => {
        if (current)
          setError(() =>
            failure instanceof Error
              ? failure.message
              : i18n.t('feedback.operationFailed', { ns: 'pluginAppSettings' }),
          );
      });
    return () => {
      current = false;
      requestSequence.current++;
    };
  }, [invoke, setError]);
  return (
    <Card title={i18n.t('package.exportDevelopment', { ns: 'pluginAppSettings' })}>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        {error && <Alert type="error" title={error} showIcon />}
        <p className="version-help">{i18n.t('package.exportHelp', { ns: 'pluginAppSettings' })}</p>
        <Space wrap>
          <Select
            value={sourceType}
            disabled={busy}
            onChange={(value) => {
              setSourceType(value);
              setSource(undefined);
            }}
            options={[
              {
                label: i18n.t('package.currentDevelopment', { ns: 'pluginAppSettings' }),
                value: 'CURRENT',
              },
              {
                label: i18n.t('package.releasedVersion', { ns: 'pluginAppSettings' }),
                value: 'RELEASE',
              },
            ]}
          />
          {sourceType === 'RELEASE' && (
            <Select
              placeholder={i18n.t('package.selectRelease', { ns: 'pluginAppSettings' })}
              value={versionId}
              disabled={busy}
              onChange={(value) => {
                setVersionId(value);
                setSource(undefined);
              }}
              style={{ minWidth: 180 }}
              options={releases
                .filter((row) => row.state === 'RELEASED')
                .map((row) => ({
                  label: versionString(row.versionLabel),
                  value: versionString(row.versionId),
                }))}
            />
          )}
          <Button
            loading={busy}
            disabled={sourceType === 'RELEASE' && !versionId}
            onClick={() =>
              void request(async (isCurrent) => {
                setSource(undefined);
                setSelection(ALL_VERSION_CONTENT);
                const value = versionRecord(
                  await invoke(COMMANDS.source, {
                    sourceType,
                    ...(sourceType === 'RELEASE' ? { versionId } : {}),
                  }),
                );
                if (isCurrent()) setSource(value);
              })
            }
          >
            {i18n.t('package.readContent', { ns: 'pluginAppSettings' })}
          </Button>
        </Space>
        {source && (
          <>
            <Counts value={source.counts} />
            <VersionSelectionView source={source} selection={selection} onChange={setSelection} />
            <VersionDiagnostics
              value={versionRecord(source.coverage ?? {}).diagnostics}
              source={source}
              sourceOnly
            />
            <Button
              type="primary"
              loading={busy}
              disabled={
                selection.mode === 'SELECTED' &&
                !selection.nodeIds.length &&
                !selection.objectKeys.length
              }
              onClick={() =>
                void request(async (isCurrent) => {
                  const data = versionRecord(
                    await invoke(COMMANDS.exportPlan, {
                      sourceType,
                      selection,
                      ...(sourceType === 'CURRENT'
                        ? { sourceRevision: source.sourceRevision }
                        : { versionId }),
                    }),
                  );
                  if (isCurrent()) onPlan({ kind: 'export', data, source });
                })
              }
            >
              {i18n.t('package.previewExport', { ns: 'pluginAppSettings' })}
            </Button>
          </>
        )}
      </Space>
    </Card>
  );
}
export function VersionWorkbenchView({
  pluginContext,
  section: tab,
  active = true,
  initialTemplateId,
  initialPreparedSource,
}: {
  pluginContext: PluginContext;
  section: VersionSection;
  active?: boolean;
  initialTemplateId?: string | undefined;
  initialPreparedSource?: VersionRecord | undefined;
}) {
  useCurrentLocale();
  const [modal, modalContextHolder] = Modal.useModal();
  const commands = React.useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const invoke = React.useCallback<Invoke>(
    async (id, payload) => {
      if (!commands?.execute)
        throw createDisplayError(() =>
          i18n.t('version.hostServiceMissing', { ns: 'pluginAppSettings' }),
        );
      return commands.execute(id, payload);
    },
    [commands],
  );
  const appId = pluginContext.backend?.applicationId ?? '';
  const scope = React.useMemo(() => ({ appId, invoke }), [appId, invoke]);
  const activeScope = React.useRef(scope);
  activeScope.current = scope;
  const retentionScope = React.useRef({ scope, id: 0 });
  if (retentionScope.current.scope !== scope)
    retentionScope.current = { scope, id: retentionScope.current.id + 1 };
  const activeSection = VERSION_NAVIGATION_ITEMS.find((item) => item.id === tab)!;
  const SectionIcon = activeSection.icon;
  const [remoteEnabled, setRemoteEnabled] = React.useState<boolean>();
  const gitConfigurationChange = React.useRef(0);
  React.useEffect(() => {
    if (tab !== 'git' && tab !== 'releases') return;
    const onSaved = (event: Event) => {
      gitConfigurationChange.current++;
      setRemoteEnabled((event as CustomEvent<boolean>).detail);
    };
    gitConfigurationChanges.addEventListener(appId, onSaved);
    return () => gitConfigurationChanges.removeEventListener(appId, onSaved);
  }, [appId, tab]);
  const [history, setHistory] = React.useState<VersionRecord[]>([]);
  const [releases, setReleases] = React.useState<VersionRecord[]>([]);
  const [plan, setPlan] = React.useState<Plan>();
  const [selectedUpdates, setSelectedUpdates] = React.useState<VersionRecord[]>([]);
  const [selectedSkips, setSelectedSkips] = React.useState<VersionRecord[]>([]);
  const skipSelectionDirty =
    plan?.kind === 'import' &&
    JSON.stringify(selectedSkips) !==
      JSON.stringify(versionRows(plan.data.skippedObjectKeys ?? []));
  const rebindKeys =
    plan?.kind === 'import'
      ? (plan.updateKeys ?? []).filter((key) =>
          versionImportRebindDiagnostic(plan.source, plan.data, key),
        )
      : [];
  const [restoreConfirmed, setRestoreConfirmed] = React.useState(false);
  const [operation, setOperation] = React.useState<VersionRecord>();
  const operationResult = versionRecord(operation?.result ?? {});
  const operationId = versionString(operation?.operationId);
  const operationSessionId = versionString(operationResult.sessionId);
  const activeOperationId = React.useRef(operationId);
  activeOperationId.current = operationId;
  const loadOperationRetention = React.useCallback(async () => {
    if (!operationSessionId || !operationId)
      throw createDisplayError(() =>
        i18n.t('retention.sessionMissing', { ns: 'pluginAppSettings' }),
      );
    const session = versionRecord(
      await invoke(COMMANDS.importSession, { sessionId: operationSessionId }),
    );
    if (activeScope.current !== scope || activeOperationId.current !== operationId)
      throw createDisplayError(() => i18n.t('retention.scopeChanged', { ns: 'pluginAppSettings' }));
    if (
      session.sessionId !== operationSessionId ||
      versionRecord(session.operation ?? {}).operationId !== operationId
    )
      throw createDisplayError(() =>
        i18n.t('retention.operationMismatch', { ns: 'pluginAppSettings' }),
      );
    return versionRecord(session.importReport).retention;
  }, [operationSessionId, operationId, invoke, scope]);
  const [serverRecords, setServerRecords] = React.useState<VersionRecord[]>([]);
  const blockingOperation = Boolean(
    operation && !['SUCCEEDED', 'ABANDONED'].includes(versionString(operation.state)),
  );
  const finishedOperation = React.useRef<{ scope: typeof scope; operationId: string } | undefined>(
    undefined,
  );
  const operationTrackingFinished = Boolean(
    operation &&
    finishedOperation.current?.scope === scope &&
    finishedOperation.current.operationId === operation.operationId,
  );
  const versionOperationSucceeded =
    operation?.state === 'SUCCEEDED' &&
    ['SNAPSHOT', 'RELEASE'].includes(versionString(operation.operationType));
  const [error, setError] = useDisplayMessageState();
  const gitPage = tab === 'git' || tab === 'releases';
  const [busy, setBusy] = React.useState(false);
  const [label, setLabel] = React.useState('');
  const versionLabel = label.trim();
  const [previewKind, setPreviewKind] = React.useState<'snapshot' | 'release'>();
  const [note, setNote] = React.useState('');
  const releasePreviewOpen = previewKind === 'release';
  const readingPreview = busy && Boolean(previewKind) && !plan;
  const previewLocked = Boolean(previewKind) && busy && !readingPreview;
  const [syncSkippedRefs, setSyncSkippedRefs] = React.useState<string[]>([]);
  const [commit, setCommit] = React.useState<VersionRecord>();
  const [filePath, setFilePath] = React.useState<string>();
  const [fileText, setFileText] = React.useState('');
  const [oldCommit, setOldCommit] = React.useState<string>();
  const [newCommit, setNewCommit] = React.useState<string>();
  const [diff, setDiff] = React.useState<{
    oldCommit: string;
    newCommit: string;
    changes: VersionRecord[];
  }>();
  const [diffFile, setDiffFile] = React.useState<{
    oldPath: string;
    newPath: string;
    oldText: string;
    newText: string;
  }>();
  const requestSequence = React.useRef(0);
  const fileRequestSequence = React.useRef(0);
  React.useEffect(() => {
    setSelectedUpdates([]);
    setSelectedSkips(versionRows(plan?.data.skippedObjectKeys ?? []));
    setRestoreConfirmed(false);
  }, [plan?.data.planId]);
  const working = async (task: (isCurrent: () => boolean) => Promise<void>) => {
    const sequence = ++requestSequence.current;
    const isCurrent = () => activeScope.current === scope && sequence === requestSequence.current;
    setBusy(true);
    setError(() => '');
    try {
      await task(isCurrent);
    } catch (failure) {
      if (isCurrent()) {
        if (releaseRejection(failure) === 'RELEASE_PLAN_STALE') setPlan(undefined);
        setError(() =>
          failure instanceof Error
            ? failure.message
            : i18n.t('feedback.operationFailed', { ns: 'pluginAppSettings' }),
        );
      }
    } finally {
      if (isCurrent()) setBusy(false);
    }
  };
  const loadReleases = async (isCurrent: () => boolean) => {
    const rows = versionRows(await invoke(COMMANDS.releases));
    if (isCurrent()) setReleases(rows);
  };
  const loadHistory = async (isCurrent: () => boolean) => {
    const rows = versionRows(await invoke(COMMANDS.history));
    if (isCurrent()) setHistory(rows);
  };
  const showOperation = async (result: VersionRecord, isCurrent: () => boolean) => {
    if (!isCurrent()) return;
    setOperation(result);
    if (result.state !== 'SUCCEEDED') return;
    if (tab === 'git' && result.operationType === 'SNAPSHOT') await loadHistory(isCurrent);
    if (tab === 'releases' && result.operationType === 'RELEASE') await loadReleases(isCurrent);
  };
  const finishSucceededOperation = async (isCurrent: () => boolean) => {
    if (!isCurrent() || blockingOperation) return false;
    if (!operation || operationTrackingFinished) return true;
    const result = versionRecord(await invoke(COMMANDS.dismiss));
    if (!isCurrent()) return false;
    if (result.dismissed !== true)
      throw createDisplayError(() =>
        i18n.t('version.invalidResponse', { ns: 'pluginAppSettings' }),
      );
    finishedOperation.current = { scope, operationId: versionString(operation.operationId) };
    return true;
  };
  const refresh = () =>
    working(async (isCurrent) => {
      if (gitPage) setRemoteEnabled(undefined);
      const pending = await invoke(COMMANDS.pending);
      if (!isCurrent()) return;
      if (pending) setOperation(versionRecord(pending));
      if (gitPage) {
        const lastConfigChange = gitConfigurationChange.current;
        const results = await Promise.allSettled([
          invoke(COMMANDS.status).then((value) => {
            if (isCurrent() && lastConfigChange === gitConfigurationChange.current) {
              const { enabled } = versionRecord(value);
              setRemoteEnabled(typeof enabled === 'boolean' ? enabled : undefined);
            }
          }),
          tab === 'git' ? loadHistory(isCurrent) : loadReleases(isCurrent),
        ]);
        if (!isCurrent()) return;
        const failures = results.filter((result) => result.status === 'rejected');
        if (failures.length)
          throw new Error(
            failures
              .map(({ reason }) =>
                reason instanceof Error
                  ? reason.message
                  : i18n.t('feedback.operationFailed', { ns: 'pluginAppSettings' }),
              )
              .join('\n'),
          );
      }
    });
  const reloadWorkspace = () =>
    working(async (isCurrent) => {
      if (!appId || blockingOperation) return;
      try {
        if (!(await finishSucceededOperation(isCurrent))) return;
        await invoke(COMMANDS.reloadWorkspace);
      } catch (failure) {
        throw createDisplayError(() =>
          i18n.t('version.reloadFailed', {
            ns: 'pluginAppSettings',
            reason:
              failure instanceof Error
                ? failure.message
                : i18n.t('version.checkConnection', { ns: 'pluginAppSettings' }),
          }),
        );
      }
    });
  React.useEffect(() => {
    setRemoteEnabled(undefined);
    setHistory([]);
    setReleases([]);
    setPlan(undefined);
    setPreviewKind(undefined);
    setLabel('');
    setNote('');
    setOperation(undefined);
    setCommit(undefined);
    setFileText('');
    setOldCommit(undefined);
    setNewCommit(undefined);
    setDiff(undefined);
    setDiffFile(undefined);
    void refresh();
    return () => {
      requestSequence.current++;
      fileRequestSequence.current++;
    };
    // Commands and application identify one workbench session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId, invoke, tab]);
  const readPreview = (kind: 'snapshot' | 'release') =>
    working(async (isCurrent) => {
      const data = versionRecord(
        await invoke(kind === 'release' ? COMMANDS.releasePlan : COMMANDS.snapshotPlan),
      );
      const counts = versionRecord(data.counts);
      if (
        !versionString(data.planId) ||
        typeof data.canExecute !== 'boolean' ||
        !Number.isSafeInteger(counts.objects) ||
        !Number.isSafeInteger(counts.files)
      )
        throw createDisplayError(() =>
          i18n.t('version.invalidResponse', { ns: 'pluginAppSettings' }),
        );
      if (isCurrent()) setPlan({ kind, data });
    });
  const openPreview = (kind: 'snapshot' | 'release') => {
    setPlan(undefined);
    setPreviewKind(kind);
    if (kind === 'snapshot') setNote('');
    void readPreview(kind);
  };
  const downloadPreview = (planId: unknown) =>
    working(async (isCurrent) => {
      try {
        await invoke(COMMANDS.download, {
          kind: releasePreviewOpen ? 'release-preview' : 'snapshot',
          id: planId,
        });
      } catch (failure) {
        if (isCurrent() && !releasePreviewOpen) setPlan(undefined);
        throw failure;
      }
    });
  const downloadVersion = (kind: 'commit' | 'release', id: unknown) =>
    working(async () => {
      await invoke(COMMANDS.download, { kind, id });
    });
  const openRestorePlan = (sourceCommitId: unknown) =>
    working(async (isCurrent) => {
      const data = versionRecord(await invoke(COMMANDS.restorePlan, { sourceCommitId }));
      if (isCurrent()) setPlan({ kind: 'restore', data });
    });
  const openSyncPlan = (skippedRefs?: string[]) =>
    working(async (isCurrent) => {
      const data = versionRecord(
        await invoke(COMMANDS.syncPlan, skippedRefs === undefined ? undefined : { skippedRefs }),
      );
      if (!isCurrent()) return;
      setSyncSkippedRefs(Array.isArray(data.skippedRefs) ? data.skippedRefs.map(String) : []);
      setPlan({ kind: 'sync', data });
    });
  const openReleaseRestorePlan = (versionId: unknown) =>
    working(async (isCurrent) => {
      const data = versionRecord(await invoke(COMMANDS.restorePlan, { versionId }));
      if (isCurrent()) setPlan({ kind: 'restore', data });
    });
  const compareCommits = () =>
    working(async () => {
      if (!oldCommit || !newCommit) return;
      setDiffFile(undefined);
      setDiff({
        oldCommit,
        newCommit,
        changes: versionRows(await invoke(COMMANDS.diff, { oldCommit, newCommit })),
      });
    });
  const openDiffFile = (change: VersionRecord) =>
    working(async () => {
      if (!diff) return;
      const oldPath = versionString(change.oldPath);
      const newPath = versionString(change.newPath);
      const sequence = ++fileRequestSequence.current;
      setDiffFile(undefined);
      const read = async (commitId: string, path: string) =>
        !path || path === '/dev/null'
          ? ''
          : versionString(versionRecord(await invoke(COMMANDS.file, { commitId, path })).text);
      const [oldText, newText] = await Promise.all([
        read(diff.oldCommit, oldPath),
        read(diff.newCommit, newPath),
      ]);
      if (sequence === fileRequestSequence.current)
        setDiffFile({ oldPath, newPath, oldText, newText });
    });
  const executePlan = () =>
    working(async (isCurrent) => {
      if (!plan || plan.data.canExecute === false || skipSelectionDirty) return;
      if (plan.kind === 'restore' && (!restoreConfirmed || plan.data.canExecute !== true)) return;
      if (plan.kind === 'export') {
        await invoke(COMMANDS.download, { kind: 'export', id: plan.data.planId });
        if (isCurrent()) setPlan(undefined);
        return;
      }
      if (plan.kind === 'release' && !versionLabel) return;
      if (!(await finishSucceededOperation(isCurrent)) || !isCurrent()) return;
      const command =
        plan.kind === 'snapshot'
          ? COMMANDS.snapshot
          : plan.kind === 'sync'
            ? COMMANDS.sync
            : plan.kind === 'release'
              ? COMMANDS.release
              : plan.kind === 'restore'
                ? COMMANDS.restore
                : COMMANDS.import;
      let result: VersionRecord;
      try {
        result = versionRecord(
          await invoke(command, {
            plan: plan.data,
            ...(plan.kind === 'release' ? { versionLabel } : {}),
            ...(plan.kind === 'snapshot' || plan.kind === 'release' ? { note } : {}),
          }),
        );
      } catch (failure) {
        if (plan.kind === 'restore') {
          // The POST may have committed before the host failed to replace its
          // cache. Read its original tracking receipt; never send another restore.
          const checked = await invoke(COMMANDS.pending)
            .then((value) => (value == null ? undefined : versionRecord(value)))
            .catch(() => undefined);
          const tracking = checked?.tracking as { command?: VersionRecord } | undefined;
          if (
            isCurrent() &&
            checked?.operationType === 'RESTORE' &&
            checked.dbApplied === true &&
            typeof tracking?.command?.planId === 'string' &&
            typeof tracking.command.fingerprint === 'string' &&
            tracking?.command?.planId === plan.data.planId &&
            tracking.command.fingerprint === plan.data.fingerprint
          ) {
            setPlan(undefined);
            await showOperation(checked, isCurrent);
            throw createDisplayError(() =>
              i18n.t('version.restoreWorkspacePending', {
                ns: 'pluginAppSettings',
                reason: failure instanceof Error ? failure.message : String(failure),
              }),
            );
          }
        }
        throw failure;
      }
      if (!isCurrent()) return;
      setPlan(undefined);
      setPreviewKind(undefined);
      await showOperation(result, isCurrent);
    });
  const gitActions = (
    <Space wrap>
      <Button
        disabled={busy}
        onClick={() => void invoke('workbench.openView', { viewId: 'settings' })}
      >
        {i18n.t('git.configuration', { ns: 'pluginAppSettings' })}
      </Button>
      <Button
        disabled={remoteEnabled !== true || busy || blockingOperation}
        onClick={() => void openSyncPlan()}
      >
        {i18n.t('git.manualSync', { ns: 'pluginAppSettings' })}
      </Button>
    </Space>
  );
  const gitDescription = (
    <>
      <Space wrap>
        <Tag>
          {remoteEnabled === true
            ? i18n.t('git.remoteSyncEnabled', { ns: 'pluginAppSettings' })
            : remoteEnabled === false
              ? i18n.t('git.local', { ns: 'pluginAppSettings' })
              : i18n.t('git.statusUnknown', { ns: 'pluginAppSettings' })}
        </Tag>
        <span>{tab === 'git' ? 'development' : 'release'}</span>
      </Space>
      <p className="version-help">
        {i18n.t(tab === 'git' ? 'git.fullSnapshotHelp' : 'release.publishHelp', {
          ns: 'pluginAppSettings',
        })}
      </p>
      <p className="version-help">{i18n.t('git.remotePushHelp', { ns: 'pluginAppSettings' })}</p>
    </>
  );
  const body = (
    <>
      {error && !previewKind && <Alert showIcon type="error" title={error} />}
      <Alert
        showIcon
        type="info"
        title={i18n.t('version.context', { ns: 'pluginAppSettings' })}
        description={i18n.t('version.contextHelp', { ns: 'pluginAppSettings' })}
      />
      {serverRecords.length > 0 && (
        <Card size="small" title={i18n.t('operations.serverRecords', { ns: 'pluginAppSettings' })}>
          <Space orientation="vertical">
            {serverRecords.map((row) => (
              <Space key={versionString(row.operationId)} wrap>
                <span>{`${versionString(row.operationType)} · ${versionString(row.state)} · ${versionString(row.phase)} · ${versionString(row.operationId)}`}</span>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void working(async (isCurrent) => {
                      await showOperation(
                        versionRecord(
                          await invoke(COMMANDS.resumeTracking, { operationId: row.operationId }),
                        ),
                        isCurrent,
                      );
                    })
                  }
                >
                  {i18n.t('operations.resumeTracking', { ns: 'pluginAppSettings' })}
                </Button>
              </Space>
            ))}
          </Space>
        </Card>
      )}
      {operation && (
        <Card
          size="small"
          title={
            versionOperationSucceeded
              ? undefined
              : i18n.t('operations.result', { ns: 'pluginAppSettings' })
          }
        >
          <Space direction="vertical" style={{ width: '100%' }}>
            <Space wrap>
              <Tag
                color={
                  operation.state === 'SUCCEEDED'
                    ? 'success'
                    : operation.state === 'FAILED'
                      ? 'error'
                      : 'warning'
                }
              >
                {versionOperationSucceeded
                  ? i18n.t(
                      operation.operationType === 'SNAPSHOT'
                        ? 'operations.saveSucceeded'
                        : 'operations.releaseSucceeded',
                      { ns: 'pluginAppSettings' },
                    )
                  : (OPERATION_NAMES[versionString(operation.state)] ??
                    i18n.t('operations.pendingQuery', { ns: 'pluginAppSettings' }))}
              </Tag>
              {!versionOperationSucceeded && <span>{operationId}</span>}
              {operation.syncStatus === 'DB_APPLIED_GIT_PENDING' && (
                <Tag color="warning">
                  {operation.changed === false
                    ? i18n.t('operations.unchangedGitPending', { ns: 'pluginAppSettings' })
                    : i18n.t('operations.restoredGitPending', { ns: 'pluginAppSettings' })}
                </Tag>
              )}
              {operation.dbApplied === true && operation.changed === false && (
                <Tag>
                  {i18n.t('operations.receiptVerifiedUnchanged', { ns: 'pluginAppSettings' })}
                </Tag>
              )}
              {!versionOperationSucceeded && (
                <Counts
                  value={operationResult.counts}
                  excludeKeepTarget={operation.operationType === 'IMPORT'}
                />
              )}
            </Space>
            {versionOperationSucceeded && (
              <details key={operationId} className="version-operation-details">
                <summary>{i18n.t('operations.details', { ns: 'pluginAppSettings' })}</summary>
                <span>{i18n.t('operations.identifier', { ns: 'pluginAppSettings' })}：</span>
                <code>{operationId}</code>
                <div>
                  <Counts value={operationResult.counts} />
                </div>
              </details>
            )}
            {operation.operationType === 'IMPORT' && (
              <VersionImportRetention
                key={`${retentionScope.current.id}:${operationId}`}
                value={operationResult.retention}
                loadDetails={loadOperationRetention}
              />
            )}
            {Boolean(operation.error) && (
              <Alert type="warning" title={versionString(versionRecord(operation.error).detail)} />
            )}
            {operation.dbApplied === true &&
              !['SUCCEEDED', 'ABANDONED'].includes(versionString(operation.state)) && (
                <Alert
                  type="info"
                  showIcon
                  title={
                    operation.operationType === 'RESTORE'
                      ? i18n.t('operations.restoreGitPendingHelp', { ns: 'pluginAppSettings' })
                      : i18n.t('operations.databaseCommittedHelp', { ns: 'pluginAppSettings' })
                  }
                />
              )}
            {operation.state === 'UNKNOWN' && (
              <Alert
                type="warning"
                showIcon
                title={i18n.t('operations.unknownResultHelp', { ns: 'pluginAppSettings' })}
              />
            )}
            {operation.state === 'LOCAL_INACCESSIBLE' && (
              <Alert
                type="warning"
                showIcon
                title={i18n.t('operations.localTrackingUnavailableHelp', {
                  ns: 'pluginAppSettings',
                })}
              />
            )}
            {operation.state === 'ABANDONED' && (
              <Alert
                type="warning"
                showIcon
                title={i18n.t(
                  operation.operationType === 'GIT_SYNC'
                    ? 'git.manualSyncAbandonedHelp'
                    : 'operations.gitSyncAbandonedHelp',
                  { ns: 'pluginAppSettings' },
                )}
              />
            )}
            <Space>
              {['LOCAL_CORRUPT', 'LOCAL_QUARANTINED'].includes(versionString(operation.state)) && (
                <Space orientation="vertical">
                  <Alert
                    type="warning"
                    title={i18n.t('operations.corruptTrackingHelp', { ns: 'pluginAppSettings' })}
                  />
                  {operation.state === 'LOCAL_CORRUPT' ? (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        modal.confirm({
                          title: i18n.t('operations.isolateTracking', { ns: 'pluginAppSettings' }),
                          content: i18n.t('operations.isolateTrackingHelp', {
                            ns: 'pluginAppSettings',
                          }),
                          onOk: () =>
                            working(async (isCurrent) => {
                              await showOperation(
                                versionRecord(
                                  await invoke(COMMANDS.isolateCorruptTracking, {
                                    raw: operation.raw,
                                    confirmIsolate: true,
                                  }),
                                ),
                                isCurrent,
                              );
                              setServerRecords(
                                versionRows(await invoke(COMMANDS.serverOperations)),
                              );
                            }),
                        })
                      }
                    >
                      {i18n.t('operations.isolateTracking', { ns: 'pluginAppSettings' })}
                    </Button>
                  ) : (
                    <Button
                      danger
                      disabled={busy}
                      onClick={() => {
                        const originalReset = versionRecord(
                          versionRecord(operation.evidence ?? {}).resetCommand ?? {},
                        );
                        let reason = versionString(originalReset.reason);
                        modal.confirm({
                          title: i18n.t('operations.resetTracking', { ns: 'pluginAppSettings' }),
                          content: (
                            <Space orientation="vertical">
                              <span>
                                {i18n.t('operations.resetTrackingHelp', {
                                  ns: 'pluginAppSettings',
                                })}
                              </span>
                              <Input
                                aria-label={i18n.t('operations.resetReason', {
                                  ns: 'pluginAppSettings',
                                })}
                                defaultValue={reason}
                                disabled={Boolean(originalReset.idempotencyKey)}
                                onChange={(event) => {
                                  reason = event.target.value;
                                }}
                              />
                            </Space>
                          ),
                          onOk: () =>
                            working(async () => {
                              await invoke(COMMANDS.resetTracking, { reason: reason.trim() });
                            }),
                        });
                      }}
                    >
                      {i18n.t('operations.resetTracking', { ns: 'pluginAppSettings' })}
                    </Button>
                  )}
                </Space>
              )}
              {operation.state === 'UNKNOWN' && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    modal.confirm({
                      title: i18n.t('operations.resolveUnknown', { ns: 'pluginAppSettings' }),
                      content: i18n.t('operations.resolveUnknownHelp', { ns: 'pluginAppSettings' }),
                      onOk: () =>
                        working(async (isCurrent) => {
                          const result = versionRecord(await invoke(COMMANDS.resolveTracking));
                          if (result.trackingEnded === true) setOperation(undefined);
                          else await showOperation(result, isCurrent);
                        }),
                    })
                  }
                >
                  {i18n.t('operations.resolveUnknown', { ns: 'pluginAppSettings' })}
                </Button>
              )}
              {operation.canReconcile === true && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    modal.confirm({
                      title: i18n.t('operations.reconcile', { ns: 'pluginAppSettings' }),
                      content: i18n.t('operations.reconcileHelp', { ns: 'pluginAppSettings' }),
                      onOk: () =>
                        working(async (isCurrent) => {
                          await showOperation(
                            versionRecord(
                              await invoke(COMMANDS.reconcileOperation, {
                                operationId: operation.operationId,
                                expectedState: operation.state,
                                expectedPhase: operation.phase,
                              }),
                            ),
                            isCurrent,
                          );
                        }),
                    })
                  }
                >
                  {i18n.t('operations.reconcile', { ns: 'pluginAppSettings' })}
                </Button>
              )}
              {(!versionOperationSucceeded || Boolean(error)) &&
                ['SUCCEEDED', 'ABANDONED'].includes(versionString(operation.state)) && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void working(async () => {
                        await invoke(COMMANDS.finishAndReload);
                      })
                    }
                  >
                    {i18n.t('operations.finishAndReload', { ns: 'pluginAppSettings' })}
                  </Button>
                )}
              {operation.canEndLocalTracking === true &&
                operation.state === 'LOCAL_INACCESSIBLE' && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      modal.confirm({
                        title: i18n.t('operations.endLocalTracking', { ns: 'pluginAppSettings' }),
                        content: i18n.t('operations.endLocalTrackingHelp', {
                          ns: 'pluginAppSettings',
                        }),
                        okText: i18n.t('operations.confirmEndLocalTracking', {
                          ns: 'pluginAppSettings',
                        }),
                        cancelText: i18n.t('operations.keepVerifying', { ns: 'pluginAppSettings' }),
                        onOk: async () =>
                          working(async (isCurrent) => {
                            const result = versionRecord(
                              await invoke(COMMANDS.endLocalTracking, {
                                idempotencyKey: operation.idempotencyKey,
                                confirmEndLocalTracking: true,
                              }),
                            );
                            if (!isCurrent()) return;
                            if (result.trackingEnded !== true)
                              throw createDisplayError(() =>
                                i18n.t('version.invalidResponse', { ns: 'pluginAppSettings' }),
                              );
                            setOperation(undefined);
                          }),
                      })
                    }
                  >
                    {i18n.t('operations.endLocalTracking', { ns: 'pluginAppSettings' })}
                  </Button>
                )}
              {(!versionOperationSucceeded || Boolean(error)) && (
                <Button
                  disabled={busy || operationTrackingFinished}
                  onClick={() =>
                    void working(async (isCurrent) =>
                      showOperation(versionRecord(await invoke(COMMANDS.recover)), isCurrent),
                    )
                  }
                >
                  {i18n.t('operations.verifyOriginal', { ns: 'pluginAppSettings' })}
                </Button>
              )}
              {operation.canRetry === true && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void working(async (isCurrent) =>
                      showOperation(
                        versionRecord(
                          await invoke(COMMANDS.retry, { operationId: operation.operationId }),
                        ),
                        isCurrent,
                      ),
                    )
                  }
                >
                  {i18n.t('operations.retryOriginal', { ns: 'pluginAppSettings' })}
                </Button>
              )}
              {operation.canAbandonManualSync === true && (
                <Button
                  danger
                  disabled={busy}
                  onClick={() =>
                    modal.confirm({
                      title: i18n.t('git.stopManualSync', { ns: 'pluginAppSettings' }),
                      content: i18n.t('git.stopManualSyncHelp', { ns: 'pluginAppSettings' }),
                      okText: i18n.t('git.confirmStopManualSync', { ns: 'pluginAppSettings' }),
                      cancelText: i18n.t('operations.keepVerifying', { ns: 'pluginAppSettings' }),
                      onOk: async () =>
                        working(async (isCurrent) => {
                          const result = versionRecord(
                            await invoke(COMMANDS.abandonManualSync, {
                              operationId: operation.operationId,
                              confirmStopSync: true,
                            }),
                          );
                          if (!isCurrent()) return;
                          finishedOperation.current = {
                            scope,
                            operationId: versionString(result.operationId),
                          };
                          await showOperation(result, isCurrent);
                        }),
                    })
                  }
                >
                  {i18n.t('git.stopManualSync', { ns: 'pluginAppSettings' })}
                </Button>
              )}
              {operation.canAbandonGitSync === true && (
                <Button
                  danger
                  disabled={busy}
                  onClick={() =>
                    modal.confirm({
                      title: i18n.t('operations.abandonGitSync', { ns: 'pluginAppSettings' }),
                      content: i18n.t('operations.abandonGitSyncHelp', { ns: 'pluginAppSettings' }),
                      okText: i18n.t('operations.confirmAbandonGitSync', {
                        ns: 'pluginAppSettings',
                      }),
                      cancelText: i18n.t('operations.keepVerifying', { ns: 'pluginAppSettings' }),
                      onOk: async () =>
                        working(async (isCurrent) => {
                          const result = versionRecord(
                            await invoke(COMMANDS.abandonGitSync, {
                              operationId: operation.operationId,
                              confirmStopGitSync: true,
                            }),
                          );
                          if (!isCurrent()) return;
                          finishedOperation.current = {
                            scope,
                            operationId: versionString(result.operationId),
                          };
                          await showOperation(result, isCurrent);
                        }),
                    })
                  }
                >
                  {i18n.t('operations.abandonGitSync', { ns: 'pluginAppSettings' })}
                </Button>
              )}
              {['SUCCEEDED', 'ABANDONED'].includes(versionString(operation.state)) && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void working(async (isCurrent) => {
                      if (!(await finishSucceededOperation(isCurrent))) return;
                      setOperation(undefined);
                      if (tab === 'releases') await loadReleases(isCurrent);
                    })
                  }
                >
                  {i18n.t('operations.finish', { ns: 'pluginAppSettings' })}
                </Button>
              )}
              {operation.state === 'FAILED' &&
                operation.dbApplied === false &&
                operation.canAbandonGitSync !== true &&
                operation.operationType !== 'GIT_SYNC' && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      modal.confirm({
                        get title() {
                          return i18n.t('operations.endFailedTitle', { ns: 'pluginAppSettings' });
                        },
                        get content() {
                          return i18n.t('operations.endFailedHelp', { ns: 'pluginAppSettings' });
                        },
                        get okText() {
                          return i18n.t('operations.endTracking', { ns: 'pluginAppSettings' });
                        },
                        get cancelText() {
                          return i18n.t('operations.keepVerifying', { ns: 'pluginAppSettings' });
                        },
                        onOk: async () =>
                          working(async () => {
                            await invoke(COMMANDS.dismiss, {
                              operationId: operation.operationId,
                              acknowledgedFailure: true,
                            });
                            setOperation(undefined);
                          }),
                      })
                    }
                  >
                    {i18n.t('operations.endFailed', { ns: 'pluginAppSettings' })}
                  </Button>
                )}
            </Space>
          </Space>
        </Card>
      )}
      {tab === 'git' && (
        <Card
          title={i18n.t('git.developmentSnapshot', { ns: 'pluginAppSettings' })}
          extra={gitActions}
        >
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            {gitDescription}
            <Button
              type="primary"
              disabled={busy || blockingOperation}
              onClick={() => openPreview('snapshot')}
            >
              {i18n.t('git.previewAndSave', { ns: 'pluginAppSettings' })}
            </Button>
            <Table
              rowKey="commitId"
              size="small"
              scroll={{ x: 700 }}
              pagination={{ pageSize: 10 }}
              dataSource={history}
              columns={[
                {
                  get title() {
                    return i18n.t('git.commit', { ns: 'pluginAppSettings' });
                  },
                  dataIndex: 'commitId',
                  width: 108,
                  render: (value) => <code>{versionString(value).slice(0, 10)}</code>,
                },
                {
                  get title() {
                    return i18n.t('version.description', { ns: 'pluginAppSettings' });
                  },
                  dataIndex: 'message',
                  ellipsis: true,
                },
                {
                  get title() {
                    return i18n.t('git.commitTime', { ns: 'pluginAppSettings' });
                  },
                  dataIndex: 'commitTime',
                  width: 160,
                },
                {
                  get title() {
                    return i18n.t('git.commitAuthor', { ns: 'pluginAppSettings' });
                  },
                  dataIndex: 'authorName',
                  width: 84,
                  ellipsis: true,
                },
                {
                  get title() {
                    return i18n.t('version.rowActions', { ns: 'pluginAppSettings' });
                  },
                  width: 216,
                  render: (_, row) => (
                    <Space>
                      <Button
                        type="link"
                        size="small"
                        disabled={busy}
                        onClick={() =>
                          void working(async () => {
                            setFileText('');
                            setFilePath(undefined);
                            setCommit(
                              versionRecord(
                                await invoke(COMMANDS.commit, { commitId: row.commitId }),
                              ),
                            );
                          })
                        }
                      >
                        {i18n.t('version.view', { ns: 'pluginAppSettings' })}
                      </Button>
                      <Button
                        type="link"
                        size="small"
                        disabled={busy}
                        onClick={() => void downloadVersion('commit', row.commitId)}
                      >
                        {i18n.t('release.download', { ns: 'pluginAppSettings' })}
                      </Button>
                      <Button
                        type="link"
                        size="small"
                        disabled={busy || blockingOperation || row.packageScope === 'PARTIAL'}
                        title={
                          row.packageScope === 'PARTIAL'
                            ? i18n.t('version.partialRestoreHelp', {
                                ns: 'pluginAppSettings',
                              })
                            : undefined
                        }
                        onClick={() => void openRestorePlan(row.commitId)}
                      >
                        {i18n.t('version.previewRestore', { ns: 'pluginAppSettings' })}
                      </Button>
                    </Space>
                  ),
                },
              ]}
            />
            <Space wrap>
              <Select
                aria-label={i18n.t('git.compareOldCommit', { ns: 'pluginAppSettings' })}
                placeholder={i18n.t('git.oldCommit', { ns: 'pluginAppSettings' })}
                style={{ minWidth: 220 }}
                value={oldCommit}
                onChange={setOldCommit}
                options={history.map((row) => ({
                  value: versionString(row.commitId),
                  label: `${versionString(row.commitId).slice(0, 10)} ${versionString(row.message)}`,
                }))}
              />
              <Select
                aria-label={i18n.t('git.compareNewCommit', { ns: 'pluginAppSettings' })}
                placeholder={i18n.t('git.newCommit', { ns: 'pluginAppSettings' })}
                style={{ minWidth: 220 }}
                value={newCommit}
                onChange={setNewCommit}
                options={history.map((row) => ({
                  value: versionString(row.commitId),
                  label: `${versionString(row.commitId).slice(0, 10)} ${versionString(row.message)}`,
                }))}
              />
              <Button
                disabled={busy || !oldCommit || !newCommit || oldCommit === newCommit}
                onClick={() => void compareCommits()}
              >
                {i18n.t('git.compareCommits', { ns: 'pluginAppSettings' })}
              </Button>
            </Space>
            {diff && (
              <Table
                aria-label={i18n.t('git.fileChanges', { ns: 'pluginAppSettings' })}
                rowKey={(row) => `${String(row.oldPath)}:${String(row.newPath)}`}
                size="small"
                pagination={{ pageSize: 10 }}
                dataSource={diff.changes}
                columns={[
                  {
                    get title() {
                      return i18n.t('git.change', { ns: 'pluginAppSettings' });
                    },
                    render: (_, row) =>
                      GIT_CHANGE_NAMES[versionString(row.changeType)] ??
                      versionString(row.changeType),
                  },
                  {
                    get title() {
                      return i18n.t('git.oldFile', { ns: 'pluginAppSettings' });
                    },
                    dataIndex: 'oldPath',
                  },
                  {
                    get title() {
                      return i18n.t('git.newFile', { ns: 'pluginAppSettings' });
                    },
                    dataIndex: 'newPath',
                  },
                  {
                    get title() {
                      return i18n.t('version.source', { ns: 'pluginAppSettings' });
                    },
                    render: (_, row) => (
                      <Button type="link" disabled={busy} onClick={() => void openDiffFile(row)}>
                        {i18n.t('git.viewContentDiff', { ns: 'pluginAppSettings' })}
                      </Button>
                    ),
                  },
                ]}
              />
            )}
          </Space>
        </Card>
      )}
      {tab === 'releases' && (
        <Card
          title={i18n.t('release.applicationVersions', { ns: 'pluginAppSettings' })}
          extra={gitActions}
        >
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            {gitDescription}
            <ProjectKnowledgeSubmission
              key={JSON.stringify([appId, pluginContext.backend?.userCode])}
              applicationId={appId}
              active={active}
              currentUserCode={pluginContext.backend?.userCode?.trim()}
              disabled={busy || blockingOperation}
              invoke={invoke}
            >
              <Button
                type="primary"
                disabled={busy || blockingOperation}
                onClick={() => openPreview('release')}
              >
                {i18n.t('release.preview', { ns: 'pluginAppSettings' })}
              </Button>
              <TemplateApplicationButton
                key={appId}
                invoke={invoke}
                disabled={busy || blockingOperation}
                currentUserCode={pluginContext.backend?.userCode?.trim()}
              />
            </ProjectKnowledgeSubmission>
            <Table
              rowKey="versionId"
              size="small"
              scroll={{ x: 640 }}
              pagination={{ pageSize: 10 }}
              dataSource={releases}
              columns={[
                {
                  get title() {
                    return i18n.t('release.version', { ns: 'pluginAppSettings' });
                  },
                  dataIndex: 'versionLabel',
                  render: (value) => (
                    <Typography.Text style={{ width: '100%' }} ellipsis={{ tooltip: true }}>
                      {versionString(value)}
                    </Typography.Text>
                  ),
                },
                {
                  get title() {
                    return i18n.t('version.description', { ns: 'pluginAppSettings' });
                  },
                  dataIndex: 'note',
                  ellipsis: true,
                },
                {
                  get title() {
                    return i18n.t('release.publishedAt', { ns: 'pluginAppSettings' });
                  },
                  dataIndex: 'releasedAt',
                },
                {
                  get title() {
                    return i18n.t('release.status', { ns: 'pluginAppSettings' });
                  },
                  dataIndex: 'state',
                  width: 86,
                  render: (value) => (
                    <Tag style={{ whiteSpace: 'normal' }}>
                      {value === 'RELEASED'
                        ? i18n.t('release.published', { ns: 'pluginAppSettings' })
                        : value === 'FAILED'
                          ? i18n.t('operations.failed', { ns: 'pluginAppSettings' })
                          : i18n.t('release.pendingSync', { ns: 'pluginAppSettings' })}
                    </Tag>
                  ),
                },
                {
                  get title() {
                    return i18n.t('version.rowActions', { ns: 'pluginAppSettings' });
                  },
                  width: 216,
                  render: (_, row) => (
                    <Space>
                      <Button
                        type="link"
                        size="small"
                        disabled={busy || row.state !== 'RELEASED'}
                        onClick={() => void downloadVersion('release', row.versionId)}
                      >
                        {i18n.t('release.download', { ns: 'pluginAppSettings' })}
                      </Button>
                      <Button
                        type="link"
                        size="small"
                        disabled={busy || blockingOperation || row.state !== 'RELEASED'}
                        onClick={() => void openReleaseRestorePlan(row.versionId)}
                      >
                        {i18n.t('version.previewReleaseRestore', { ns: 'pluginAppSettings' })}
                      </Button>
                    </Space>
                  ),
                },
              ]}
            />
          </Space>
        </Card>
      )}
      {tab === 'export' && <ExportPanel key={`${appId}-export`} invoke={invoke} onPlan={setPlan} />}
      {tab === 'import' && (
        <VersionImportSessionPanel
          key={`${appId}-import`}
          invoke={invoke}
          onPlan={setPlan}
          onInvalidatePlan={() => setPlan(undefined)}
          initialTemplateId={initialTemplateId}
          initialPreparedSource={initialPreparedSource}
          operation={operation}
          onAbandon={(result) => {
            if (
              result.abandonmentVerified === true &&
              result.abandonedOperationId === operation?.operationId
            )
              setOperation(undefined);
          }}
          beforeWrite={() => finishSucceededOperation(() => activeScope.current === scope)}
          onOperation={(result) => showOperation(result, () => activeScope.current === scope)}
        />
      )}
    </>
  );
  const recoveryActions = [
    {
      key: 'checkServer',
      label: i18n.t('operations.checkServer', { ns: 'pluginAppSettings' }),
      disabled: busy,
      onClick: () =>
        void working(async (isCurrent) => {
          const records = versionRows(await invoke(COMMANDS.serverOperations));
          if (!isCurrent()) return;
          setServerRecords(records);
          if (records.length && !operation) setOperation({ state: 'RECOVERY_AVAILABLE' });
          if (!records.length && operation?.state === 'RECOVERY_AVAILABLE') setOperation(undefined);
        }),
    },
    {
      key: 'reloadWorkspace',
      label: i18n.t('version.reloadWorkspace', { ns: 'pluginAppSettings' }),
      disabled: !appId || busy || blockingOperation,
      onClick: () => void reloadWorkspace(),
    },
  ];
  return (
    <main className="version-workbench">
      {modalContextHolder}
      <header className="version-workbench__header">
        <div>
          <SectionIcon size={20} />
          <h1>{activeSection.label}</h1>
        </div>
        <Space wrap>
          <Button
            className="version-workbench__cancel-wait"
            disabled={!busy}
            onClick={() =>
              void invoke(COMMANDS.cancelPendingWait)
                .then((value) => {
                  const result = versionRecord(value);
                  setError(() =>
                    i18n.t(
                      result.cancelled === true
                        ? 'operations.waitCancelled'
                        : 'operations.noCancellableWait',
                      { ns: 'pluginAppSettings' },
                    ),
                  );
                })
                .catch((failure) =>
                  setError(() => (failure instanceof Error ? failure.message : String(failure))),
                )
            }
          >
            {i18n.t('operations.cancelWait', { ns: 'pluginAppSettings' })}
          </Button>
          {gitPage && (
            <Button icon={<RefreshCw size={14} />} loading={busy} onClick={() => void refresh()}>
              {i18n.t('refresh', { ns: 'common' })}
            </Button>
          )}
          <Dropdown
            key={`${appId}:${tab}`}
            trigger={['click']}
            placement="bottomRight"
            menu={{ items: recoveryActions }}
            destroyOnHidden
          >
            <Button aria-haspopup="menu">
              {i18n.t('operations.troubleshoot', { ns: 'pluginAppSettings' })}
              <ChevronDown size={14} aria-hidden="true" />
            </Button>
          </Dropdown>
        </Space>
      </header>
      {!appId ? (
        <Empty description={i18n.t('version.selectProject', { ns: 'pluginAppSettings' })} />
      ) : (
        <Spin spinning={busy}>{body}</Spin>
      )}
      <Modal
        mask={{ closable: false }}
        open={Boolean(previewKind || plan)}
        title={
          releasePreviewOpen
            ? i18n.t('release.previewTitle', { ns: 'pluginAppSettings' })
            : plan?.kind === 'sync'
              ? i18n.t('git.syncPreview', { ns: 'pluginAppSettings' })
              : plan?.kind === 'export'
                ? i18n.t('package.exportPreview', { ns: 'pluginAppSettings' })
                : plan?.kind === 'import'
                  ? i18n.t('package.importPreview', { ns: 'pluginAppSettings' })
                  : plan?.kind === 'restore'
                    ? i18n.t('version.restorePreview', { ns: 'pluginAppSettings' })
                    : i18n.t('git.savePreview', { ns: 'pluginAppSettings' })
        }
        onCancel={() => {
          if (readingPreview) {
            // Ignore a pending read when its preview is dismissed.
            requestSequence.current++;
            setBusy(false);
          }
          setPlan(undefined);
          setPreviewKind(undefined);
        }}
        closable={!previewLocked}
        keyboard={!previewLocked}
        cancelButtonProps={{ disabled: previewLocked }}
        okText={
          releasePreviewOpen
            ? i18n.t('release.confirmPublish', { ns: 'pluginAppSettings' })
            : plan?.kind === 'sync'
              ? i18n.t('git.confirmSync', { ns: 'pluginAppSettings' })
              : plan?.kind === 'export'
                ? i18n.t('package.downloadZip', { ns: 'pluginAppSettings' })
                : plan?.kind === 'import'
                  ? i18n.t('package.confirmAdd', { ns: 'pluginAppSettings' })
                  : plan?.kind === 'restore'
                    ? i18n.t('version.confirmFullRestore', { ns: 'pluginAppSettings' })
                    : i18n.t('git.confirmSave', { ns: 'pluginAppSettings' })
        }
        onOk={() => void executePlan()}
        confirmLoading={busy && !readingPreview}
        okButtonProps={{
          disabled:
            !plan ||
            (releasePreviewOpen && !versionLabel) ||
            plan?.data.canExecute === false ||
            skipSelectionDirty ||
            (plan?.kind === 'restore' && (!restoreConfirmed || plan.data.canExecute !== true)) ||
            (blockingOperation && plan?.kind !== 'export'),
        }}
        width={720}
      >
        {previewKind && (
          <Form layout="vertical" component="div">
            <Alert
              showIcon
              type="info"
              style={{ marginBottom: 16 }}
              title={i18n.t(releasePreviewOpen ? 'release.publishHelp' : 'git.savePreviewHelp', {
                ns: 'pluginAppSettings',
              })}
            />
            {error && (
              <Alert
                showIcon
                type="error"
                title={error}
                action={
                  !plan && (
                    <Button size="small" onClick={() => void readPreview(previewKind)}>
                      {i18n.t('version.retryPreview', { ns: 'pluginAppSettings' })}
                    </Button>
                  )
                }
              />
            )}
            {releasePreviewOpen && (
              <Form.Item
                label={i18n.t('release.version', { ns: 'pluginAppSettings' })}
                htmlFor="release-version-label"
                required
              >
                <Input
                  id="release-version-label"
                  placeholder={i18n.t('release.versionName', { ns: 'pluginAppSettings' })}
                  value={label}
                  disabled={previewLocked}
                  onChange={(event) => {
                    setLabel(event.target.value);
                    if (plan) setError(() => '');
                  }}
                  maxLength={200}
                />
              </Form.Item>
            )}
            <Form.Item
              label={i18n.t(releasePreviewOpen ? 'release.note' : 'git.saveMessage', {
                ns: 'pluginAppSettings',
              })}
              htmlFor={`${previewKind}-note`}
            >
              <Input.TextArea
                id={`${previewKind}-note`}
                placeholder={i18n.t(
                  releasePreviewOpen ? 'release.notePlaceholder' : 'git.saveMessagePlaceholder',
                  {
                    ns: 'pluginAppSettings',
                  },
                )}
                value={note}
                disabled={previewLocked}
                onChange={(event) => {
                  setNote(event.target.value);
                  if (releasePreviewOpen && plan) setError(() => '');
                }}
                maxLength={2000}
                showCount
                rows={4}
              />
            </Form.Item>
          </Form>
        )}
        {plan && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Counts
              value={plan.data.changeCounts ?? plan.data.counts}
              excludeKeepTarget={plan.kind === 'import'}
            />
            {previewKind && (
              <Button disabled={busy} onClick={() => void downloadPreview(plan.data.planId)}>
                {i18n.t('git.downloadPreviewArchive', { ns: 'pluginAppSettings' })}
              </Button>
            )}
            {plan.kind === 'import' && (
              <>
                <VersionImportRetention value={plan.data.retention} source={plan.source} />
                <ImportCatalogSummary actions={plan.data.actions} />
              </>
            )}
            {plan.kind === 'sync' && (
              <>
                <Alert
                  type="info"
                  showIcon
                  title={i18n.t('git.syncHelp', { ns: 'pluginAppSettings' })}
                />
                <Alert
                  type="warning"
                  showIcon
                  title={i18n.t('git.syncConflictHelp', { ns: 'pluginAppSettings' })}
                />
                <Table
                  size="small"
                  rowKey={(row) => versionString(row.ref)}
                  pagination={false}
                  dataSource={versionRows(plan.data.rows ?? [])}
                  rowSelection={{
                    selectedRowKeys: syncSkippedRefs,
                    onChange: (keys) => {
                      setSyncSkippedRefs(keys.map(String));
                      setPlan({ ...plan, data: { ...plan.data, canExecute: false } });
                    },
                  }}
                  columns={[
                    { title: i18n.t('git.syncRef', { ns: 'pluginAppSettings' }), dataIndex: 'ref' },
                    {
                      title: i18n.t('git.syncKind', { ns: 'pluginAppSettings' }),
                      dataIndex: 'kind',
                    },
                    {
                      title: i18n.t('git.syncAction', { ns: 'pluginAppSettings' }),
                      dataIndex: 'action',
                    },
                    {
                      title: i18n.t('git.syncLocal', { ns: 'pluginAppSettings' }),
                      dataIndex: 'localObjectId',
                      ellipsis: true,
                    },
                    {
                      title: i18n.t('git.syncRemote', { ns: 'pluginAppSettings' }),
                      dataIndex: 'remoteObjectId',
                      ellipsis: true,
                    },
                    {
                      title: i18n.t('git.syncReason', { ns: 'pluginAppSettings' }),
                      dataIndex: 'reason',
                    },
                  ]}
                />
                <Button disabled={busy} onClick={() => void openSyncPlan(syncSkippedRefs)}>
                  {i18n.t('git.replanSync', { ns: 'pluginAppSettings' })}
                </Button>
              </>
            )}
            {plan.kind === 'import' && (
              <Alert
                type="info"
                title={i18n.t('package.addOnlyHelp', { ns: 'pluginAppSettings' })}
                showIcon
              />
            )}
            {plan.kind === 'restore' && (
              <>
                <Alert
                  type="warning"
                  showIcon
                  title={i18n.t(
                    plan.data.sourceType === 'RELEASE'
                      ? 'version.releaseRestoreHelp'
                      : 'version.fullRestoreHelp',
                    { ns: 'pluginAppSettings' },
                  )}
                  description={i18n.t('version.restoreReviewHelp', { ns: 'pluginAppSettings' })}
                />
                {plan.data.sourceType === 'RELEASE' && (
                  <span>
                    {i18n.t('version.sourceTagPrefix', { ns: 'pluginAppSettings' })}
                    <code>{versionString(plan.data.sourceTagName)}</code>
                  </span>
                )}
                <span>
                  {i18n.t('version.sourceCommitPrefix', { ns: 'pluginAppSettings' })}
                  <code>{versionString(plan.data.sourceCommitId)}</code>
                </span>
                <span>
                  {i18n.t('version.sourceSummaryPrefix', { ns: 'pluginAppSettings' })}
                  <code>{versionString(plan.data.contentDigest)}</code>
                </span>
                <span>
                  {i18n.t('version.protectionSummaryPrefix', { ns: 'pluginAppSettings' })}
                  <code>{versionString(plan.data.protectionContentDigest)}</code>
                </span>
                <Table
                  size="small"
                  pagination={{ pageSize: 8 }}
                  rowKey={(row) => JSON.stringify(row.objectKey)}
                  dataSource={versionRows(plan.data.changes ?? [])}
                  columns={[
                    {
                      get title() {
                        return i18n.t('version.nativeKeyObject', { ns: 'pluginAppSettings' });
                      },
                      render: (_, row) => {
                        const key = versionRecord(row.objectKey);
                        return `${versionString(key.kind)} / ${JSON.stringify(key.key)}`;
                      },
                    },
                    {
                      get title() {
                        return i18n.t('version.restoreAction', { ns: 'pluginAppSettings' });
                      },
                      render: (_, row) =>
                        ACTION_NAMES[versionString(row.decision)] ?? versionString(row.decision),
                    },
                  ]}
                />
                <Checkbox
                  checked={restoreConfirmed}
                  onChange={(event) => setRestoreConfirmed(event.target.checked)}
                >
                  {i18n.t('version.confirmReviewedRestore', { ns: 'pluginAppSettings' })}
                </Checkbox>
              </>
            )}
            <VersionDiagnostics
              value={plan.data.diagnostics}
              source={plan.source}
              canExecute={plan.data.canExecute}
              collapseInfo={plan.kind === 'import'}
              retention={plan.kind === 'import' ? plan.data.retention : undefined}
            />
            {plan.kind === 'import' && Boolean(plan.updateKeys?.length) && (
              <>
                {plan.updateKeys!.length > rebindKeys.length && (
                  <Alert
                    type="warning"
                    showIcon
                    title={i18n.t('package.updatesReviewHelp', { ns: 'pluginAppSettings' })}
                  />
                )}
                {rebindKeys.length > 0 && (
                  <Alert
                    type="warning"
                    showIcon
                    title={i18n.t('package.rebindingsReviewHelp', { ns: 'pluginAppSettings' })}
                  />
                )}
                <Space wrap>
                  <Button
                    disabled={busy || selectedUpdates.length === plan.updateKeys!.length}
                    onClick={() => setSelectedUpdates([...(plan.updateKeys ?? [])])}
                  >
                    {i18n.t('package.selectAllConfirmations', { ns: 'pluginAppSettings' })}
                  </Button>
                  <Button
                    disabled={busy || !selectedUpdates.length}
                    onClick={() => setSelectedUpdates([])}
                  >
                    {i18n.t('package.clearConfirmations', { ns: 'pluginAppSettings' })}
                  </Button>
                  <span>
                    {i18n.t('package.confirmationSelectionCount', {
                      ns: 'pluginAppSettings',
                      selected: selectedUpdates.length,
                      total: plan.updateKeys!.length,
                    })}
                  </span>
                </Space>
                {plan.updateKeys?.map((key) => {
                  const rebind = versionImportRebindDiagnostic(plan.source, plan.data, key);
                  const description = describeVersionSource(plan.source, key);
                  return (
                    <Space key={JSON.stringify(key)} orientation="vertical">
                      <Checkbox
                        checked={selectedUpdates.includes(key)}
                        onChange={(event) =>
                          setSelectedUpdates((previous) =>
                            event.target.checked
                              ? [...previous, key]
                              : previous.filter((value) => value !== key),
                          )
                        }
                      >
                        {i18n.t(
                          rebind
                            ? description.fileEntry
                              ? 'actions.rebindFileEntry'
                              : 'actions.rebindObject'
                            : 'actions.updateObject',
                          {
                            ns: 'pluginAppSettings',
                            name: importSourceName(plan, key),
                          },
                        )}
                      </Checkbox>
                      {rebind && (
                        <span>
                          {i18n.t('package.rebindingTargets', {
                            ns: 'pluginAppSettings',
                            previous: JSON.stringify(rebind.previousTargetKey),
                            target: JSON.stringify(rebind.targetKey),
                          })}
                        </span>
                      )}
                    </Space>
                  );
                })}
                <Button
                  disabled={!selectedUpdates.length || busy}
                  onClick={() =>
                    void working(async () => {
                      if (!plan.replan) return;
                      const confirmedUpdateKeys = [
                        ...(plan.confirmedUpdateKeys ?? []).filter(
                          (key) => !plan.updateKeys?.some((pending) => sameNativeKey(key, pending)),
                        ),
                        ...selectedUpdates,
                      ];
                      const data = await plan.replan(confirmedUpdateKeys, selectedSkips);
                      setPlan({
                        ...plan,
                        data,
                        confirmedUpdateKeys,
                        updateKeys: versionImportUpdateKeys(plan.source!, data),
                      });
                      setSelectedUpdates([]);
                    })
                  }
                >
                  {i18n.t(
                    rebindKeys.length
                      ? rebindKeys.length === plan.updateKeys!.length
                        ? 'package.confirmRebindings'
                        : 'package.confirmImportChangesAndPlan'
                      : 'package.confirmUpdatesAndPlan',
                    { ns: 'pluginAppSettings' },
                  )}
                </Button>
              </>
            )}
            {plan.kind === 'import' && (
              <>
                {plan.source && (
                  <VersionRoleGrantSkips
                    source={plan.source}
                    selection={plan.selection ?? ALL_VERSION_CONTENT}
                    skipped={selectedSkips}
                    onChange={(keys) =>
                      setSelectedSkips([
                        ...keys,
                        ...(plan.designSkippedObjectKeys ?? []).filter(
                          (locked) => !keys.some((key) => sameNativeKey(locked, key)),
                        ),
                      ])
                    }
                    disabled={busy}
                  />
                )}
                {plan.source && (
                  <VersionImportSkipActions
                    source={plan.source}
                    objects={importActionObjects(plan.source, plan.data.actions)}
                    diagnostics={plan.data.diagnostics}
                    value={selectedSkips}
                    locked={plan.designSkippedObjectKeys ?? []}
                    disabled={busy}
                    onChange={setSelectedSkips}
                  />
                )}
                <Space wrap>
                  <Button onClick={() => setPlan(undefined)} disabled={busy}>
                    {i18n.t('importRoles.adjustBindings', { ns: 'pluginAppSettings' })}
                  </Button>
                  <Button
                    disabled={busy || !skipSelectionDirty}
                    onClick={() =>
                      void working(async () => {
                        if (!plan.replan) return;
                        const data = await plan.replan(
                          plan.confirmedUpdateKeys ?? [],
                          selectedSkips,
                        );
                        setPlan({
                          ...plan,
                          data,
                          updateKeys: versionImportUpdateKeys(plan.source!, data),
                        });
                      })
                    }
                  >
                    {i18n.t('package.replanSkips', { ns: 'pluginAppSettings' })}
                  </Button>
                </Space>
                {selectedSkips.length > 0 && (
                  <Alert
                    type="warning"
                    title={i18n.t('package.partialImportHelp', {
                      ns: 'pluginAppSettings',
                      count: selectedSkips.length,
                    })}
                  />
                )}
                <VersionImportDetails
                  title={i18n.t('package.objectDetails', {
                    ns: 'pluginAppSettings',
                    count: versionRows(plan.data.actions ?? []).length,
                  })}
                >
                  <Space orientation="vertical" style={{ width: '100%' }}>
                    <Alert
                      type="info"
                      title={i18n.t('package.skipHelp', { ns: 'pluginAppSettings' })}
                    />
                    <Table
                      size="small"
                      pagination={{
                        defaultPageSize: 8,
                        showSizeChanger: true,
                        pageSizeOptions: [8, 20, 50, 100],
                      }}
                      rowKey={(row) => JSON.stringify(row.sourceKey)}
                      dataSource={versionRows(plan.data.actions ?? [])}
                      columns={[
                        {
                          title: i18n.t('actions.skip', { ns: 'pluginAppSettings' }),
                          render: (_value, row) => {
                            const key = versionSourceObjectKey(
                              plan.source,
                              versionRecord(row.sourceKey),
                            );
                            if (
                              !key ||
                              ['file-node', 'directory'].includes(versionString(key.kind))
                            )
                              return null;
                            return (
                              <Checkbox
                                disabled={Boolean(
                                  plan.designSkippedObjectKeys?.some((locked) =>
                                    sameNativeKey(locked, key),
                                  ),
                                )}
                                aria-label={i18n.t('package.skipObject', {
                                  ns: 'pluginAppSettings',
                                  name: importSourceName(plan, key),
                                })}
                                checked={selectedSkips.some((selected) =>
                                  sameNativeKey(selected, key),
                                )}
                                onChange={(event) =>
                                  setSelectedSkips((previous) =>
                                    event.target.checked
                                      ? [...previous, key]
                                      : previous.filter(
                                          (selected) => !sameNativeKey(selected, key),
                                        ),
                                  )
                                }
                              />
                            );
                          },
                        },
                        {
                          get title() {
                            return i18n.t('package.sourceObject', { ns: 'pluginAppSettings' });
                          },
                          render: (_value, row) => {
                            const key = versionRecord(row.sourceKey);
                            return (
                              <Space orientation="vertical">
                                <span>{importSourceName(plan, key)}</span>
                                <details>
                                  <summary>
                                    {i18n.t('package.advancedObjectKey', {
                                      ns: 'pluginAppSettings',
                                    })}
                                  </summary>
                                  <code>{JSON.stringify(key)}</code>
                                </details>
                              </Space>
                            );
                          },
                        },
                        {
                          get title() {
                            return i18n.t('package.action', { ns: 'pluginAppSettings' });
                          },
                          render: (_value, row) =>
                            row.decision === 'KEEP_TARGET'
                              ? versionImportRetentionCategoryLabel(
                                  versionImportRetentionObject(
                                    plan.data.retention,
                                    versionRecord(row.sourceKey),
                                  )?.category,
                                )
                              : (ACTION_NAMES[versionString(row.decision)] ??
                                versionString(row.decision)),
                        },
                      ]}
                    />
                  </Space>
                </VersionImportDetails>
              </>
            )}
            {plan.kind === 'import' && Boolean(versionRows(plan.data.bindings ?? []).length) && (
              <VersionImportDetails
                title={i18n.t('package.mappingDetails', {
                  ns: 'pluginAppSettings',
                  count: versionRows(plan.data.bindings ?? []).length,
                })}
              >
                <p className="version-help">
                  {i18n.t('package.mappingInspectionHelp', { ns: 'pluginAppSettings' })}
                </p>
                <Table
                  size="small"
                  pagination={{
                    defaultPageSize: 8,
                    showSizeChanger: true,
                    pageSizeOptions: [8, 20, 50, 100],
                  }}
                  rowKey={(row) => JSON.stringify(row.source)}
                  dataSource={versionRows(plan.data.bindings ?? [])}
                  columns={[
                    {
                      get title() {
                        return i18n.t('package.finalReferences', { ns: 'pluginAppSettings' });
                      },
                      render: (_, row) => (
                        <Space orientation="vertical">
                          <span>
                            {importSourceName(plan, versionRecord(row.source))} →{' '}
                            {String(importTargetName(plan, versionRecord(row.target)))}
                          </span>
                          <details>
                            <summary>
                              {i18n.t('package.advancedBindingKey', { ns: 'pluginAppSettings' })}
                            </summary>
                            <code>
                              {JSON.stringify({ source: row.source, target: row.target })}
                            </code>
                          </details>
                        </Space>
                      ),
                    },
                    {
                      get title() {
                        return i18n.t('package.preflightAccess', { ns: 'pluginAppSettings' });
                      },
                      render: (_, row) =>
                        row.requiredAccess === 'W'
                          ? i18n.t('package.write', { ns: 'pluginAppSettings' })
                          : i18n.t('package.read', { ns: 'pluginAppSettings' }),
                    },
                  ]}
                />
              </VersionImportDetails>
            )}
            {releasePreviewOpen && versionLabel && <p className="version-help">V{versionLabel}</p>}
            {!previewKind && (
              <p className="version-help">
                {plan.kind === 'import'
                  ? i18n.t('package.referenceOnlyHelp', { ns: 'pluginAppSettings' })
                  : versionString(plan.data.tagName) || versionString(plan.data.branch)}
              </p>
            )}
          </Space>
        )}
      </Modal>
      <Modal
        mask={{ closable: false }}
        open={Boolean(diffFile)}
        title={i18n.t('git.contentComparison', { ns: 'pluginAppSettings' })}
        footer={null}
        width={1000}
        onCancel={() => {
          fileRequestSequence.current++;
          setDiffFile(undefined);
        }}
      >
        {diffFile && (
          <div
            style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}
          >
            <section
              aria-label={i18n.t('git.oldCommitContent', { ns: 'pluginAppSettings' })}
              style={{ minWidth: 0 }}
            >
              <strong>{diffFile.oldPath}</strong>
              <pre className="version-file-text">{diffFile.oldText}</pre>
            </section>
            <section
              aria-label={i18n.t('git.newCommitContent', { ns: 'pluginAppSettings' })}
              style={{ minWidth: 0 }}
            >
              <strong>{diffFile.newPath}</strong>
              <pre className="version-file-text">{diffFile.newText}</pre>
            </section>
          </div>
        )}
      </Modal>
      <Modal
        mask={{ closable: false }}
        open={Boolean(commit)}
        title={i18n.t('git.commitFiles', { ns: 'pluginAppSettings' })}
        footer={null}
        onCancel={() => {
          fileRequestSequence.current++;
          setCommit(undefined);
        }}
        width={900}
      >
        {commit && (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Select
              showSearch
              getPopupContainer={(trigger) => trigger.parentElement!}
              value={filePath}
              placeholder={i18n.t('git.selectFile', { ns: 'pluginAppSettings' })}
              style={{ width: '100%' }}
              options={versionRows(versionRecord(commit.manifest).files ?? []).map((row) => ({
                value: versionString(row.path),
                label: versionString(row.path),
              }))}
              onChange={(path) => {
                const sequence = ++fileRequestSequence.current;
                setFilePath(path);
                setFileText('');
                void working(async () => {
                  const result = versionRecord(
                    await invoke(COMMANDS.file, { commitId: commit.commitId, path }),
                  );
                  if (sequence === fileRequestSequence.current)
                    setFileText(versionString(result.text));
                });
              }}
            />
            <pre className="version-file-text">{fileText}</pre>
          </Space>
        )}
      </Modal>
    </main>
  );
}
