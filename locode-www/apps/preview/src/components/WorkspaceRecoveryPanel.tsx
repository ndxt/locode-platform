import { useDisplayMessageState, type DisplayMessage } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { previewText, usePreviewLocale } from '../frontend-i18n';
import {
  readWorkspaceConflictComparison,
  type ComparisonVfs,
} from '../workspace-conflict-comparison';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Collapse, Modal, Select, Space, Typography } from 'antd';
import type {
  FileContent,
  WorkspaceSyncDetails,
  WorkspaceSyncRecoveryBackup,
  WorkspaceSyncRecoveryOptions,
  WorkspaceSyncRecoveryPreview,
} from '@shenbi/editor-core';
import { LocodeApiClient } from '../../../locode-shell/src/locode/client';
import { getEditorCoreDisplayMessage, isWorkspaceSyncedDocType } from '@shenbi/editor-core';
import {
  listLocodeModules,
  type LocodeModuleInfo,
} from '../../../locode-shell/src/locode/application';
import {
  getReactPageRecoveryNodes,
  readWorkspaceRecoveryBackupVersion,
} from '../../../locode-shell/src/locode/workspace-react-recovery';

const serialize = (value: unknown) =>
  typeof value === 'string' ? value : JSON.stringify(value, null, 2);
const recoveryVersions = ['working', 'local', 'remote', 'base'] as const;
function download(name: string, value: unknown) {
  const url = URL.createObjectURL(
    new Blob([serialize(value)], { type: 'application/json;charset=utf-8' }),
  );
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  try {
    anchor.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function RecoveryBackupContents(props: {
  copy: WorkspaceSyncRecoveryBackup;
  busy: boolean;
  onRestore(fileId: string, version: (typeof recoveryVersions)[number]): void;
  onDownload(copy: WorkspaceSyncRecoveryBackup): void;
}) {
  const { copy, busy, onRestore, onDownload } = props;
  const nodes = copy.files.flatMap((file) => (file.node ? [file.node] : []));
  const ownedFiles = new Set(
    copy.files.flatMap((file) =>
      file.node?.docType === 'react-page'
        ? getReactPageRecoveryNodes(nodes, file.node)
            .filter((node) => node.id !== file.fileId)
            .map((node) => node.id)
        : [],
    ),
  );
  return (
    <>
      <Button onClick={() => onDownload(copy)}>
        {previewText('downloadCompleteRecoveryCopy')}
      </Button>
      {copy.files
        .filter((file) => !ownedFiles.has(file.fileId))
        .map((file) => {
          const versions = recoveryVersions.flatMap<{
            version: (typeof recoveryVersions)[number];
            file: WorkspaceSyncRecoveryBackup['files'][number];
            content: FileContent | undefined;
            error: string | undefined;
          }>((version) => {
            try {
              const resolved = readWorkspaceRecoveryBackupVersion(copy, file.fileId, version);
              if (resolved) return [{ version, ...resolved, error: undefined }];
              return file[version] === undefined
                ? []
                : [
                    {
                      version,
                      file,
                      content: file[version],
                      error: previewText('backupVersionIncomplete'),
                    },
                  ];
            } catch (cause) {
              return [
                {
                  version,
                  file,
                  content: undefined,
                  error: failureReason(cause),
                },
              ];
            }
          });
          if (!versions.length) return null;
          return (
            <div key={file.fileId} style={{ marginTop: 12 }}>
              <strong>{file.node?.name ?? file.fileId}</strong>
              {versions.map(({ version, file: resolvedFile, content, error }) => {
                const versionLabel =
                  version === 'working'
                    ? previewText('unsavedWorkingVersion')
                    : version === 'local'
                      ? previewText('localVersion')
                      : version === 'remote'
                        ? previewText('remoteVersion')
                        : previewText('commonBaseline');
                const restorable =
                  !error &&
                  resolvedFile.node?.type === 'file' &&
                  Boolean(resolvedFile.node.docType) &&
                  resolvedFile.node.docType !== 'react-page-module';
                return (
                  <div key={version}>
                    <details>
                      <summary>{versionLabel}</summary>
                      {content !== undefined && (
                        <pre style={{ maxHeight: 240, overflow: 'auto' }}>{serialize(content)}</pre>
                      )}
                    </details>
                    {error && <Typography.Paragraph type="warning">{error}</Typography.Paragraph>}
                    {restorable ? (
                      <Button
                        disabled={busy}
                        onClick={() => onRestore(resolvedFile.fileId, version)}
                      >
                        {previewText('recoveryWorkingCopy', { version: versionLabel })}
                      </Button>
                    ) : (
                      !error && (
                        <Typography.Paragraph type="secondary">
                          {previewText('backupMetadataOnlyDownload')}
                        </Typography.Paragraph>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
    </>
  );
}

interface BatchResult {
  resolvedFileIds: string[];
  skipped: Array<{ fileId: string; reason: string }>;
  failed: Array<{ fileId: string; reason: string }>;
  cancelled?: boolean;
}

interface FailureContext {
  step: DisplayMessage;
  files: DisplayMessage;
  nextStep: DisplayMessage;
  outcome: 'unchanged' | 'applied' | 'unknown';
  outcomeText?: DisplayMessage;
}
const display = (message: DisplayMessage) => (typeof message === 'function' ? message() : message);
const errorRecord = (cause: unknown): Record<string, unknown> | undefined =>
  cause !== null && typeof cause === 'object' ? (cause as Record<string, unknown>) : undefined;
const failureReason = (cause: unknown) =>
  getEditorCoreDisplayMessage(cause) ??
  (typeof errorRecord(cause)?.message === 'string'
    ? String(errorRecord(cause)!.message)
    : String(cause));

const recoveryFileIds = (details?: WorkspaceSyncDetails, retained: Iterable<string> = []) => [
  ...new Set([
    ...(details?.summary.blocked?.fileIds ?? []),
    ...(details?.fileIssues?.map((issue) => issue.fileId) ?? []),
    ...(details?.conflicts.map((item) => item.fileId) ?? []),
    ...(details?.operations.flatMap((item) => item.aggregateIds) ?? []),
    ...retained,
  ]),
];

/** One entry for failed publication, queued writes, conflicts and durable recovery copies. */
export function WorkspaceRecoveryPanel(props: {
  open: boolean;
  mode?: 'recovery' | 'save-conflict';
  projectId: string;
  applicationId?: string | undefined;
  fileId?: string | undefined;
  vfs: ComparisonVfs;
  getWorkingContent(fileId: string): FileContent | undefined;
  getWorkingFileIds?(): string[];
  onResolve(
    fileId: string,
    resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
    content?: FileContent | ((content: FileContent) => FileContent),
    expectedRemoteRevisions?: WorkspaceSyncRecoveryOptions['expectedRemoteRevisions'],
    preview?: WorkspaceSyncRecoveryPreview,
  ): Promise<boolean>;
  onResolveBatch?(
    fileIds: string[],
    resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
    previews?: WorkspaceSyncRecoveryPreview[],
  ): Promise<BatchResult>;
  onRetry(): Promise<void>;
  onClose(): void;
  onChanged(): void;
  onReload?(backup: WorkspaceSyncRecoveryBackup): void | Promise<void>;
  onOpenFile?(fileId: string): void | Promise<void>;
}) {
  usePreviewLocale();
  const { vfs, projectId, open, applicationId } = props;
  const saveConflict = props.mode === 'save-conflict';
  const [details, setDetails] = useState<WorkspaceSyncDetails>();
  const [files, setFiles] = useState<Array<{ value: string; label: string }>>([]);
  const [selected, setSelected] = useState<string>();
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [batchResult, setBatchResult] = useState<BatchResult>();
  const [copies, setCopies] = useState<WorkspaceSyncRecoveryBackup[]>([]);
  const [localExportContent, setLocalExportContent] = useState<FileContent>();
  const [remoteComparison, setComparison] =
    useState<Awaited<ReturnType<typeof readWorkspaceConflictComparison>>>();
  const [localVersions, setLocalVersions] = useState<
    Record<string, Awaited<ReturnType<typeof readWorkspaceConflictComparison>>>
  >({});
  const [batchPreviews, setBatchPreviews] = useState<
    Record<string, { preview?: WorkspaceSyncRecoveryPreview; error?: string }>
  >({});
  const [modules, setModules] = useState<LocodeModuleInfo[]>([]);
  const [moduleId, setModuleId] = useState<string>();
  const [error, setError] = useDisplayMessageState();
  const [failureContext, setFailureContext] = useState<FailureContext>();
  const [existingFileId, setExistingFileId] = useState<string>();
  const [notice, setNotice] = useDisplayMessageState();
  const [noticeType, setNoticeType] = useState<'success' | 'warning'>('success');
  const [busy, setBusy] = useState(false);
  const actionInFlight = useRef(false);
  const [revision, setRevision] = useState(0);
  const epoch = useRef(0);
  // Messages from an earlier inspection must not replace the result of a later user action.
  const feedbackVersion = useRef(0);
  const operationMessageActive = useRef(false);
  const recoveryController = useRef<AbortController | undefined>(undefined);
  const backupSectionRef = useRef<HTMLDivElement>(null);
  const failureRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) failureRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [error]);
  const fileNames = (ids: readonly string[] = selected ? [selected] : []): string =>
    ids.length
      ? ids
          .map((id) => files.find((file) => file.value === id)?.label ?? id)
          .join(previewText('listSeparator'))
      : previewText('recoveryCurrentWorkspace');
  const reportFailure = (
    cause: unknown,
    context: Omit<FailureContext, 'outcome'> & {
      outcome?: FailureContext['outcome'];
    },
  ) => {
    const metadata = errorRecord(cause);
    setError(() => failureReason(cause));
    setNotice('');
    setFailureContext({
      ...context,
      outcome:
        context.outcome === 'applied' || metadata?.applied === true
          ? 'applied'
          : metadata?.applied === false
            ? 'unchanged'
            : (context.outcome ?? 'unknown'),
    });
    setExistingFileId(
      typeof metadata?.existingFileId === 'string' ? metadata.existingFileId : undefined,
    );
  };
  const readFailure = (
    cause: unknown,
    step: DisplayMessage,
    ids?: readonly string[],
    expectedFeedback = feedbackVersion.current,
  ) => {
    if (operationMessageActive.current || expectedFeedback !== feedbackVersion.current) return;
    reportFailure(cause, {
      step,
      files: () => fileNames(ids),
      nextStep: () => previewText('recoveryReadFailureNextStep'),
      outcome: 'unchanged',
    });
  };
  const downloadCopy = (name: string, value: unknown, names: DisplayMessage) => {
    feedbackVersion.current++;
    operationMessageActive.current = true;
    setError('');
    setFailureContext(undefined);
    setExistingFileId(undefined);
    setNotice('');
    try {
      download(name, value);
      setNoticeType('success');
      setNotice(() => previewText('recoveryDownloadStarted'));
    } catch (cause) {
      reportFailure(cause, {
        step: () => previewText('recoveryStepDownloadBackup'),
        files: names,
        nextStep: () => previewText('recoveryDownloadFailureNextStep'),
        outcome: 'unchanged',
      });
    }
  };
  useEffect(
    () => () => {
      recoveryController.current?.abort();
      recoveryController.current = undefined;
    },
    [open, projectId, vfs],
  );
  const close = () => {
    recoveryController.current?.abort();
    props.onClose();
  };
  // In-memory editing conflicts need not have a durable outbox/conflict entry.
  const retainedFileIds = useRef(new Set<string>());
  useEffect(() => {
    retainedFileIds.current = new Set(props.fileId ? [props.fileId] : []);
  }, [open, projectId, vfs, props.fileId]);
  useEffect(() => {
    const current = ++epoch.current;
    const feedback = ++feedbackVersion.current;
    operationMessageActive.current = false;
    setSelected(undefined);
    setCheckedIds([]);
    setBatchResult(undefined);
    setComparison(undefined);
    setLocalVersions({});
    setError('');
    setFailureContext(undefined);
    setExistingFileId(undefined);
    setNotice('');
    setDetails(undefined);
    setFiles([]);
    setCopies([]);
    setLocalExportContent(undefined);
    setBusy(false);
    actionInFlight.current = false;
    setModules([]);
    setModuleId(undefined);
    if (!open) return;
    if (saveConflict && props.fileId) {
      const fileId = props.fileId;
      setSelected(fileId);
      // Keep exporting the local body available even if the remote inspection fails.
      void vfs.readFile(projectId, fileId).then(
        (content) => {
          if (current === epoch.current) setLocalExportContent(content);
        },
        () => undefined,
      );
      void vfs.getNode(projectId, fileId).then(
        (node) => {
          if (current === epoch.current) setFiles([{ value: fileId, label: node?.name ?? fileId }]);
        },
        (cause) => {
          if (current === epoch.current)
            readFailure(cause, () => previewText('recoveryStepReadFiles'), [fileId], feedback);
        },
      );
      return () => {
        epoch.current++;
      };
    }
    if (vfs.recoverWorkspace) {
      void vfs
        .listTree(projectId)
        .then(async (nodes) => {
          const localFiles = nodes.filter(
            (node) => node.type === 'file' && isWorkspaceSyncedDocType(node.docType),
          );
          const names = new Map(localFiles.map((node) => [node.id, node.name]));
          for (const id of props.getWorkingFileIds?.() ?? []) {
            const owner = nodes.find(
              (node) =>
                node.docType === 'react-page' &&
                getReactPageRecoveryNodes(nodes, node).some((member) => member.id === id),
            );
            const selectedId = owner?.id ?? id;
            if (!names.has(selectedId)) {
              const candidate = owner ?? (await vfs.getNode(projectId, selectedId));
              if (candidate?.type === 'file' && isWorkspaceSyncedDocType(candidate.docType))
                names.set(selectedId, candidate.name);
            }
          }
          if (current !== epoch.current) return;
          const available = [...names].map(([value, label]) => ({ value, label }));
          setFiles((previous) => [
            ...previous,
            ...available.filter((file) => !previous.some((item) => item.value === file.value)),
          ]);
          setSelected((previous) => previous ?? props.fileId ?? available[0]?.value);
        })
        .catch((cause) => {
          if (current === epoch.current)
            readFailure(cause, () => previewText('recoveryStepReadFiles'), [], feedback);
        });
    }
    void Promise.resolve()
      .then(() => vfs.listSyncRecoveryBackups?.(projectId))
      .then((backups) => {
        if (current === epoch.current) setCopies(backups ?? []);
      })
      .catch((cause) => {
        if (current === epoch.current)
          readFailure(cause, () => previewText('recoveryStepReadBackups'), [], feedback);
      });
    void (async () => {
      const next = await vfs.getSyncDetails?.(projectId);
      const retained = await Promise.all(
        [...retainedFileIds.current].map(async (id) =>
          (await vfs.getNode(projectId, id)) ? id : undefined,
        ),
      );
      const ids = recoveryFileIds(
        next,
        retained.filter((id): id is string => !!id),
      );
      const names = await Promise.all(
        ids.map(async (value) => ({
          value,
          label:
            next?.fileIssues?.find((issue) => issue.fileId === value)?.fileName ??
            (await vfs.getNode(projectId, value))?.name ??
            value,
        })),
      );
      if (current !== epoch.current) return;
      setDetails(next);
      setFiles((previous) => [...names, ...previous.filter((file) => !ids.includes(file.value))]);
      setSelected((previous) =>
        props.fileId && ids.includes(props.fileId)
          ? props.fileId
          : previous && ids.includes(previous)
            ? previous
            : (ids[0] ?? previous),
      );
    })().catch((cause) => {
      if (current === epoch.current)
        readFailure(cause, () => previewText('recoveryStepReadSyncStatus'), [], feedback);
    });
    return () => {
      epoch.current++;
    };
  }, [open, projectId, vfs, props.fileId, revision, saveConflict]);
  useEffect(() => {
    let active = true;
    const feedback = feedbackVersion.current;
    setComparison(undefined);
    setModuleId(undefined);
    const preview = selected ? batchPreviews[selected]?.preview : undefined;
    if (!open || !selected || !preview) return;
    void (async () => {
      const compared = await readWorkspaceConflictComparison({
        vfs,
        projectId,
        fileId: selected,
        preview,
        getWorkingContent: props.getWorkingContent,
        allowUnavailableVersions: true,
        assertScope: () => {
          if (!active) throw createDisplayError(() => previewText('comparisonCanceled'));
        },
      });
      if (active) setComparison(compared);
    })().catch((cause) => {
      if (active)
        readFailure(cause, () => previewText('recoveryStepCompareVersions'), [selected], feedback);
    });
    return () => {
      active = false;
    };
  }, [open, selected, projectId, vfs, batchPreviews]);
  useEffect(() => {
    let active = true;
    const feedback = feedbackVersion.current;
    setBatchPreviews({});
    const ids = [...new Set([...(selected ? [selected] : []), ...checkedIds])];
    if (!open || !ids.length || !vfs.inspectSyncRecovery) return;
    void (async () => {
      if (vfs.inspectSyncRecoveries) {
        const previews = await vfs.inspectSyncRecoveries(projectId, ids);
        return previews.map((preview) => [preview.fileId, { preview }] as const);
      }
      return Promise.all(
        ids.map(async (id) => {
          try {
            const preview = await vfs.inspectSyncRecovery!(projectId, id);
            return [id, { preview }] as const;
          } catch (cause) {
            return [id, { error: failureReason(cause) }] as const;
          }
        }),
      );
    })().then(
      (items) => {
        if (active) setBatchPreviews(Object.fromEntries(items));
      },
      (cause) => {
        if (active) {
          const error = failureReason(cause);
          setBatchPreviews(Object.fromEntries(ids.map((id) => [id, { error }])));
          readFailure(cause, () => previewText('recoveryStepInspectFiles'), ids, feedback);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [open, selected, checkedIds, projectId, vfs, revision, details]);
  useEffect(() => {
    let active = true;
    const feedback = feedbackVersion.current;
    setLocalVersions({});
    const ids = [...new Set([...(selected ? [selected] : []), ...checkedIds])];
    if (saveConflict || !open || !vfs.recoverWorkspace || !ids.length || !vfs.inspectSyncRecovery)
      return;
    void (async () => {
      const previews = vfs.inspectSyncRecoveries
        ? await vfs.inspectSyncRecoveries(projectId, ids, { localOnly: true })
        : await Promise.all(
            ids.map((id) => vfs.inspectSyncRecovery!(projectId, id, { localOnly: true })),
          );
      return Promise.all(
        previews.map(
          async (preview) =>
            [
              preview.fileId,
              await readWorkspaceConflictComparison({
                vfs,
                projectId,
                fileId: preview.fileId,
                preview,
                getWorkingContent: props.getWorkingContent,
                allowUnavailableVersions: true,
                assertScope: () => {
                  if (!active) throw createDisplayError(() => previewText('comparisonCanceled'));
                },
              }),
            ] as const,
        ),
      );
    })().then(
      (versions) => {
        if (active) setLocalVersions(Object.fromEntries(versions));
      },
      (cause) => {
        if (active)
          readFailure(cause, () => previewText('recoveryStepReadLocalCopy'), ids, feedback);
      },
    );
    return () => {
      active = false;
    };
  }, [open, selected, checkedIds, projectId, vfs, revision, saveConflict]);
  const comparison = remoteComparison ?? (selected ? localVersions[selected] : undefined);
  const selectedIssue = details?.fileIssues?.find((issue) => issue.fileId === selected);
  const checkedMayHaveLocal = checkedIds.some(
    (id) =>
      props.getWorkingContent(id) !== undefined ||
      details?.fileIssues?.find((issue) => issue.fileId === id)?.localContentAvailable !== false,
  );
  const batchBlockers = (action: 'restore' | 'deletion') =>
    checkedIds.flatMap((id) => {
      const checked = batchPreviews[id];
      const preview = checked?.preview;
      const reason =
        checked?.error ??
        (!preview
          ? previewText('checkingRecoveryAvailability')
          : preview.unknownOperationIds.length
            ? previewText('resolveUnconfirmedSubmissionBeforeRecovery')
            : preview.affectedFileIds.some(
                  (fileId) => props.getWorkingContent(fileId) !== undefined,
                )
              ? previewText('compareUnsavedFileIndividually')
              : preview[action]?.allowed === true
                ? undefined
                : (preview[action]?.reason ?? previewText('recoveryAvailabilityUnknown')));
      return reason ? [{ fileId: id, reason }] : [];
    });
  const restoreBlockers = batchBlockers('restore');
  const deletionBlockers = batchBlockers('deletion');
  const describeBlockers = (items: Array<{ fileId: string; reason: string }>) => {
    const sharedReason = items[0]?.reason;
    if (sharedReason && items.every((item) => item.reason === sharedReason)) return sharedReason;
    return items
      .map(
        ({ fileId, reason }) =>
          `${files.find((file) => file.value === fileId)?.label ?? fileId}：${reason}`,
      )
      .join(previewText('listSeparator'));
  };
  const reason =
    selectedIssue?.message ?? details?.summary.blocked?.message ?? details?.summary.lastError;
  const workspaceRecoveryAvailable = Boolean(vfs.recoverWorkspace);
  const localFallbackFileIds = (checkedIds.length ? checkedIds : selected ? [selected] : []).filter(
    (id) =>
      localVersions[id]?.local !== undefined &&
      localVersions[id]?.node?.type === 'file' &&
      isWorkspaceSyncedDocType(localVersions[id]?.node?.docType),
  );
  useEffect(() => {
    let active = true;
    const feedback = feedbackVersion.current;
    if (!open || !applicationId || !/模块|module/i.test(reason ?? '')) return;
    void listLocodeModules(new LocodeApiClient(), { applicationId, force: true })
      .then((items) => {
        if (active) setModules(items.filter((item) => item.applicationId === applicationId));
      })
      .catch((cause) => {
        if (active)
          readFailure(cause, () => previewText('recoveryStepReadModules'), undefined, feedback);
      });
    return () => {
      active = false;
    };
  }, [open, applicationId, reason]);
  const run = async (
    action: () => Promise<unknown>,
    success: DisplayMessage,
    resetComparison = false,
    context: {
      step?: DisplayMessage;
      files?: DisplayMessage;
      nextStep?: DisplayMessage;
      syncStatusOnly?: boolean;
    } = {},
  ) => {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    const current = epoch.current;
    feedbackVersion.current++;
    operationMessageActive.current = true;
    setBusy(true);
    setError('');
    setFailureContext(undefined);
    setExistingFileId(undefined);
    setNotice('');
    let step = context.step ?? (() => previewText('recoveryStepApplyFile'));
    let outcome: FailureContext['outcome'] = 'unknown';
    try {
      const result = await action();
      if (current !== epoch.current) return;
      const batch =
        result && typeof result === 'object' && 'resolvedFileIds' in result
          ? (result as BatchResult)
          : undefined;
      if (batch) {
        setBatchResult(batch);
        batch.resolvedFileIds.forEach((id) => retainedFileIds.current.delete(id));
        [...batch.skipped, ...batch.failed].forEach(({ fileId }) =>
          retainedFileIds.current.add(fileId),
        );
      } else if (result !== false && resetComparison) {
        if (selected) retainedFileIds.current.delete(selected);
        setBatchResult((previous) =>
          previous
            ? {
                ...previous,
                skipped: previous.skipped.filter((item) => item.fileId !== selected),
                failed: previous.failed.filter((item) => item.fileId !== selected),
              }
            : previous,
        );
      } else if (result === false && resetComparison && selected) {
        retainedFileIds.current.add(selected);
      }
      props.onChanged();
      if (saveConflict) {
        if (result !== false) props.onClose();
        return;
      }
      if (result === false) outcome = 'unchanged';
      else if (!context.syncStatusOnly && (!batch || batch.resolvedFileIds.length > 0))
        outcome = 'applied';
      step = () => previewText('recoveryStepReadSyncStatus');
      const next = await vfs.getSyncDetails?.(projectId);
      step = () => previewText('recoveryStepReadBackups');
      const backups = (await vfs.listSyncRecoveryBackups?.(projectId)) ?? [];
      const ids = recoveryFileIds(next, retainedFileIds.current);
      step = () => previewText('recoveryStepReadFiles');
      const names = await Promise.all(
        ids.map(async (value) => ({
          value,
          label:
            next?.fileIssues?.find((issue) => issue.fileId === value)?.fileName ??
            (await vfs.getNode(projectId, value))?.name ??
            value,
        })),
      );
      if (current === epoch.current) {
        setDetails(next);
        setCopies(backups);
        setFiles((previous) =>
          vfs.recoverWorkspace
            ? [...names, ...previous.filter((file) => !ids.includes(file.value))]
            : names,
        );
        setCheckedIds((previous) => previous.filter((id) => ids.includes(id)));
        setSelected((previous) => (previous && ids.includes(previous) ? previous : ids[0]));
        if (
          result !== false &&
          !batch?.cancelled &&
          !batch?.skipped.length &&
          !batch?.failed.length
        ) {
          const remains =
            next &&
            (next.summary.pending ||
              next.summary.syncing ||
              next.summary.failed ||
              next.summary.conflicts ||
              next.summary.recoveryRequired ||
              next.summary.blocked ||
              next.fileIssues?.length);
          setNoticeType(context.syncStatusOnly && remains ? 'warning' : 'success');
          setNotice(
            context.syncStatusOnly && remains
              ? () =>
                  previewText('recoverySyncStillPending', {
                    files: fileNames(ids),
                    reason:
                      next.summary.blocked?.message ??
                      next.summary.lastError ??
                      previewText('recoverySyncCheckRemaining'),
                  })
              : success,
          );
          if (resetComparison) setComparison(undefined);
        }
      }
    } catch (cause) {
      if (current === epoch.current) {
        if (resetComparison && selected) retainedFileIds.current.add(selected);
        reportFailure(cause, {
          step,
          files: context.files ?? (() => fileNames()),
          nextStep: context.nextStep ?? (() => previewText('recoveryApplyFailureNextStep')),
          outcome,
        });
        // A failed flush may have confirmed some files. Read its remaining issues even when
        // no recovery transaction was applied, retaining the actual operation error.
        props.onChanged();
        if (saveConflict) return;
        const [next, backups] = await Promise.allSettled([
          vfs.getSyncDetails?.(projectId),
          vfs.listSyncRecoveryBackups?.(projectId),
        ]);
        if (current !== epoch.current) return;
        if (backups.status === 'fulfilled') setCopies(backups.value ?? []);
        if (next.status === 'fulfilled') {
          const ids = recoveryFileIds(next.value, retainedFileIds.current);
          const names = await Promise.all(
            ids.map(async (value) => ({
              value,
              label:
                next.value?.fileIssues?.find((issue) => issue.fileId === value)?.fileName ??
                (await vfs.getNode(projectId, value).then(
                  (node) => node?.name ?? value,
                  () => value,
                )),
            })),
          );
          if (current !== epoch.current) return;
          setDetails(next.value);
          setFiles((previous) =>
            vfs.recoverWorkspace
              ? [...names, ...previous.filter((file) => !ids.includes(file.value))]
              : names,
          );
          setCheckedIds((previous) => previous.filter((id) => ids.includes(id)));
          setSelected((previous) => (previous && ids.includes(previous) ? previous : ids[0]));
        }
      }
    } finally {
      if (current === epoch.current) {
        actionInFlight.current = false;
        setBusy(false);
      }
    }
  };
  const runBatch = (resolution: 'keep-local' | 'accept-remote' | 'accept-deletion') =>
    run(
      () =>
        props.onResolveBatch!(
          checkedIds,
          resolution,
          checkedIds.flatMap((id) =>
            batchPreviews[id]?.preview ? [batchPreviews[id]!.preview!] : [],
          ),
        ),
      () =>
        resolution === 'accept-deletion'
          ? previewText(
              'batchCleanupFinishedReviewEachResultExistingContentAndMetadataWereSavedInRecoveryCopies',
            )
          : previewText(
              'batchProcessingFinishedReviewEachResultRecoveredDraftsAreNotPublishedAutomatically',
            ),
      true,
      { files: () => fileNames(checkedIds) },
    );
  const recoverWorkspace = async (source: 'local' | 'remote') => {
    const current = epoch.current;
    feedbackVersion.current++;
    operationMessageActive.current = true;
    const controller = new AbortController();
    recoveryController.current = controller;
    setBusy(true);
    setError('');
    setFailureContext(undefined);
    setExistingFileId(undefined);
    setNotice('');
    let step: DisplayMessage = () => previewText('recoveryStepReadFiles');
    let outcome: FailureContext['outcome'] = 'unchanged';
    try {
      const nodes = await vfs.listTree(projectId);
      controller.signal.throwIfAborted();
      const ids = new Set([
        ...nodes.filter((node) => node.type === 'file').map((node) => node.id),
        ...recoveryFileIds(details, retainedFileIds.current),
        ...(props.getWorkingFileIds?.() ?? []),
      ]);
      const localContents: Record<string, FileContent> = {};
      const workingVersions = new Map<string, string | undefined>();
      step = () => previewText('recoveryStepCaptureWorking');
      for (const id of ids) {
        const content = props.getWorkingContent(id);
        const snapshot = content === undefined ? undefined : structuredClone(content);
        workingVersions.set(id, JSON.stringify(snapshot));
        if (snapshot !== undefined) localContents[id] = snapshot;
      }
      const assertWorkingVersions = () => {
        controller.signal.throwIfAborted();
        if (
          current !== epoch.current ||
          props.getWorkingFileIds?.().some((id) => !workingVersions.has(id)) ||
          [...workingVersions].some(
            ([id, version]) => JSON.stringify(props.getWorkingContent(id)) !== version,
          )
        )
          throw createDisplayError(() => previewText('workingContentChangedDuringRecovery'));
      };
      assertWorkingVersions();
      step = () => previewText('recoveryStepBackupAndRebuild');
      outcome = 'unknown';
      const backup = await vfs.recoverWorkspace!(projectId, {
        source,
        ...(source === 'local' ? { fileIds: localFallbackFileIds } : {}),
        localContents,
        beforeApply: assertWorkingVersions,
        signal: controller.signal,
      });
      outcome = 'applied';
      controller.signal.throwIfAborted();
      if (current !== epoch.current) return;
      step = () => previewText('recoveryStepReloadWorkspace');
      if (props.onReload) await props.onReload(backup);
      else window.location.reload();
    } catch (cause) {
      if (current === epoch.current && !controller.signal.aborted)
        reportFailure(cause, {
          step,
          files: () => previewText('recoveryCurrentWorkspace'),
          outcome,
          ...(outcome === 'applied'
            ? { outcomeText: () => previewText('recoveryRebuildApplied') }
            : {}),
          nextStep: () => previewText('recoveryWorkspaceFailureNextStep'),
        });
    } finally {
      if (recoveryController.current === controller) recoveryController.current = undefined;
      if (current === epoch.current) setBusy(false);
    }
  };
  const applyModule = async () => {
    if (!selected || !moduleId) return;
    const node = await vfs.getNode(projectId, selected);
    const key =
      node?.type === 'file' && node.docType === 'api'
        ? 'meta'
        : node?.type === 'file' && node.docType === 'flow'
          ? 'attrs'
          : undefined;
    if (!key)
      throw createDisplayError(() =>
        previewText('onlyAPIAndWorkflowDraftsSupportSelectingABusinessModule'),
      );
    return props.onResolve(
      selected,
      'keep-local',
      (content) => {
        if (!content || typeof content !== 'object' || Array.isArray(content))
          throw createDisplayError(() =>
            previewText('thisFileIsNotAStructuredDraftThatSupportsModuleSelection'),
          );
        return {
          ...content,
          [key]: {
            ...((content as Record<string, unknown>)[key] as Record<string, unknown> | undefined),
            moduleId,
          },
        };
      },
      comparison?.remoteRevisions,
      comparison?.preview,
    );
  };
  if (saveConflict) {
    const readError = selected ? batchPreviews[selected]?.error : undefined;
    const blocked = busy || !!error || !!readError || !comparison || comparison.unknownCount > 0;
    const local =
      comparison?.local ??
      (props.fileId ? props.getWorkingContent(props.fileId) : undefined) ??
      localExportContent;
    return (
      <Modal
        title={previewText('saveConflictTitle')}
        open={open}
        width={800}
        style={{ top: 24, maxWidth: 'calc(100vw - 32px)' }}
        styles={{ body: { maxHeight: 'calc(100dvh - 240px)', overflowY: 'auto' } }}
        mask={{ closable: false }}
        keyboard={!busy}
        closable={!busy}
        onCancel={() => {
          if (!busy) close();
        }}
        zIndex={1200}
        footer={
          <Space wrap>
            <Button disabled={busy} onClick={close}>
              {previewText('saveConflictLater')}
            </Button>
            <Button
              disabled={
                blocked || comparison?.remote === undefined || comparison.restore?.allowed !== true
              }
              onClick={() =>
                void run(
                  () =>
                    props.onResolve(
                      selected!,
                      'accept-remote',
                      undefined,
                      comparison?.remoteRevisions,
                      comparison?.preview,
                    ),
                  () => previewText('theRemoteVersionWasAcceptedTheLocalVersionWasBackedUp'),
                  true,
                )
              }
            >
              {previewText('saveConflictUseServer')}
            </Button>
            <Button
              type="primary"
              disabled={blocked || comparison?.local === undefined}
              onClick={() =>
                void run(
                  () =>
                    props.onResolve(
                      selected!,
                      'keep-local',
                      undefined,
                      comparison?.remoteRevisions,
                      comparison?.preview,
                    ),
                  () => previewText('localContentWasKeptAndTheBackendDraftWasConfirmed'),
                  true,
                )
              }
            >
              {previewText('saveConflictKeepLocal')}
            </Button>
          </Space>
        }
      >
        <Typography.Paragraph strong>
          {fileNames(props.fileId ? [props.fileId] : [])}
        </Typography.Paragraph>
        <Typography.Paragraph type="secondary">{props.fileId}</Typography.Paragraph>
        <Typography.Paragraph>{previewText('saveConflictExplanation')}</Typography.Paragraph>
        {!comparison && !error && !readError && (
          <Typography.Paragraph type="secondary">
            {previewText('saveConflictReading')}
          </Typography.Paragraph>
        )}
        {comparison && comparison.affected.length > 1 && (
          <Typography.Paragraph type="secondary">
            {previewText('affectedResources', {
              names: comparison.affected.join(previewText('listSeparator')),
            })}
          </Typography.Paragraph>
        )}
        {(error || readError) && (
          <Alert
            type="error"
            showIcon
            title={error || readError}
            description={
              <>
                {failureContext?.outcome === 'applied' && (
                  <div>{previewText('recoveryOutcomeApplied')}</div>
                )}
                <div>{previewText('saveConflictRetry')}</div>
              </>
            }
          />
        )}
        {comparison && comparison.unknownCount > 0 && (
          <Alert
            type="warning"
            showIcon
            title={previewText('unconfirmedSubmissions', { count: comparison.unknownCount })}
          />
        )}
        {comparison?.restore?.allowed === false && (
          <Typography.Paragraph type="secondary">{comparison.restore.reason}</Typography.Paragraph>
        )}
        <Space wrap style={{ margin: '12px 0' }}>
          <Button disabled={busy} onClick={() => setRevision((value) => value + 1)}>
            {previewText('refreshStatusAndComparison')}
          </Button>
          <Button
            disabled={busy || local === undefined}
            onClick={() =>
              downloadCopy(`${selected ?? props.fileId}-local.json`, local, () => fileNames())
            }
          >
            {previewText('exportLocalCopy')}
          </Button>
        </Space>
        {notice && <Alert type={noticeType} showIcon title={notice} />}
        {comparison && (
          <details>
            <summary>{previewText('saveConflictCompare')}</summary>
            {(['local', 'remote'] as const).map((version) => (
              <div key={version}>
                <Typography.Text strong>
                  {previewText(
                    version === 'local'
                      ? 'currentLocalContentIncludingUnsavedEdits'
                      : 'remoteDraft',
                  )}
                </Typography.Text>
                <pre
                  style={{ maxHeight: 200, overflow: 'auto', padding: 12, background: '#f5f5f5' }}
                >
                  {serialize(comparison[version]) ?? previewText('contentUnavailable')}
                </pre>
              </div>
            ))}
          </details>
        )}
      </Modal>
    );
  }
  return (
    <Modal
      title={previewText('draftSynchronizationRecovery')}
      open={open}
      mask={{ closable: false }}
      width={960}
      style={{ top: 32, maxWidth: 'calc(100vw - 32px)' }}
      styles={{ body: { maxHeight: 'calc(100vh - 180px)', overflowY: 'auto' } }}
      onCancel={close}
      zIndex={1200}
      footer={<Button onClick={close}>{previewText('common.close')}</Button>}
    >
      <Typography.Paragraph>
        {previewText(
          'afterResolvingDraftSynchronizationRetryYourOriginalSelectionInPublicationCenterExistingContentAndMetadataAreBackedUpBeforeRecoveryNoLocalContentCopyIsCreatedWhenLocalContentIsUnavailable',
        )}
      </Typography.Paragraph>
      <Space wrap style={{ marginBottom: 12 }}>
        <Button
          onClick={() =>
            backupSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
        >
          {previewText('viewLocalBackupCount', { count: copies.length })}
        </Button>
        <Typography.Text type="secondary">{previewText('issuesAreNotBackupCount')}</Typography.Text>
      </Space>
      {reason && (
        <Alert
          type="warning"
          showIcon
          title={previewText('synchronizationBlocked')}
          description={reason}
        />
      )}
      {error && (
        <div ref={failureRef}>
          <Alert
            type="error"
            showIcon
            title={
              failureContext
                ? previewText('recoveryFailureAtStep', { step: display(failureContext.step) })
                : previewText('recoveryFailureTitle')
            }
            description={
              <>
                {failureContext && (
                  <Typography.Paragraph>
                    {previewText('recoveryFailureFiles', { files: display(failureContext.files) })}
                  </Typography.Paragraph>
                )}
                <Typography.Paragraph style={{ whiteSpace: 'pre-line' }}>
                  {error}
                </Typography.Paragraph>
                {failureContext && (
                  <>
                    <Typography.Paragraph>
                      {failureContext.outcomeText
                        ? display(failureContext.outcomeText)
                        : previewText(
                            failureContext.outcome === 'applied'
                              ? 'recoveryOutcomeApplied'
                              : failureContext.outcome === 'unchanged'
                                ? 'recoveryOutcomeUnchanged'
                                : 'recoveryOutcomeUnknown',
                          )}
                    </Typography.Paragraph>
                    <Typography.Paragraph>{display(failureContext.nextStep)}</Typography.Paragraph>
                  </>
                )}
                {existingFileId && props.onOpenFile && (
                  <Button
                    onClick={() => {
                      const current = epoch.current;
                      const feedback = ++feedbackVersion.current;
                      operationMessageActive.current = true;
                      void Promise.resolve()
                        .then(() => props.onOpenFile!(existingFileId))
                        .catch((cause) => {
                          if (current === epoch.current && feedback === feedbackVersion.current)
                            reportFailure(cause, {
                              step: () => previewText('recoveryStepOpenExistingFile'),
                              files: () => fileNames([existingFileId]),
                              nextStep: () => previewText('recoveryReadFailureNextStep'),
                              outcome: 'unchanged',
                            });
                        });
                    }}
                  >
                    {previewText('openExistingOntology')}
                  </Button>
                )}
              </>
            }
          />
        </div>
      )}
      {notice && <Alert type={noticeType} showIcon title={notice} />}
      {workspaceRecoveryAvailable && (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 12 }}
          title={previewText('rebuildWorkspaceFromChosenSource')}
          description={
            <>
              <Typography.Paragraph style={{ marginBottom: 8 }}>
                {previewText('workspaceRecoveryPreservesLocalWork')}
              </Typography.Paragraph>
              <Space wrap>
                <Button
                  disabled={busy || localFallbackFileIds.length === 0}
                  onClick={() => void recoverWorkspace('local')}
                >
                  {previewText('continueWithLocalCopies', { count: localFallbackFileIds.length })}
                </Button>
                <Button
                  type="primary"
                  disabled={busy}
                  onClick={() => void recoverWorkspace('remote')}
                >
                  {previewText('reloadFromCurrentRemote')}
                </Button>
              </Space>
              {localFallbackFileIds.length === 0 && (
                <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                  {previewText('compareAvailableLocalContentBeforeFallback')}
                </Typography.Paragraph>
              )}
            </>
          }
        />
      )}
      <Space wrap style={{ margin: '16px 0' }}>
        <Button
          disabled={busy}
          onClick={() =>
            void run(
              props.onRetry,
              () => previewText('synchronizationRequirementsWereCheckedAgainReviewTheStatusBelow'),
              false,
              {
                step: () => previewText('recoveryStepRetrySync'),
                files: () => fileNames(recoveryFileIds(details)),
                nextStep: () => previewText('recoverySyncFailureNextStep'),
                syncStatusOnly: true,
              },
            )
          }
        >
          {previewText('retrySynchronization')}
        </Button>
        <Button disabled={busy} onClick={() => setRevision((value) => value + 1)}>
          {previewText('refreshStatusAndComparison')}
        </Button>
        {/登录|认证|权限|401|403/i.test(`${reason ?? ''} ${error ?? ''}`) && (
          <Button onClick={() => window.dispatchEvent(new CustomEvent('locode-auth-required'))}>
            {previewText('signInAgain')}
          </Button>
        )}
      </Space>
      {details && (
        <Typography.Paragraph>
          {previewText('synchronizationSummary', {
            pending: details.summary.pending,
            syncing: details.summary.syncing,
            failed: details.summary.failed,
            conflicts: details.summary.conflicts,
            recovery: details.summary.recoveryRequired ?? 0,
          })}
        </Typography.Paragraph>
      )}
      {details?.copyConfirmation && (
        <Collapse
          items={[
            {
              key: 'copy-confirmation',
              label: previewText('lastCopyCheck', {
                time: new Date(details.copyConfirmation.checkedAt).toLocaleString(),
              }),
              children: (
                <ul>
                  {details.copyConfirmation.items.map((item) => (
                    <li key={item.fileId}>
                      {item.path}：{item.reason}
                    </li>
                  ))}
                </ul>
              ),
            },
          ]}
        />
      )}
      <Select
        aria-label={previewText('fileToResolve')}
        placeholder={previewText('selectAFileToResolve')}
        showSearch={{ optionFilterProp: 'label' }}
        value={selected}
        options={files}
        disabled={busy}
        onChange={(value) => {
          feedbackVersion.current++;
          operationMessageActive.current = false;
          setError('');
          setFailureContext(undefined);
          setExistingFileId(undefined);
          setNotice('');
          setSelected(value);
        }}
        style={{ width: '100%', marginBottom: 12 }}
      />
      {props.onResolveBatch && files.length > 0 && (
        <details style={{ marginBottom: 12 }}>
          <summary style={{ cursor: 'pointer', marginBottom: 8 }}>
            {previewText('batchFileSelectionCount', { count: files.length })}
          </summary>
          <Checkbox
            disabled={busy}
            checked={checkedIds.length === files.length}
            indeterminate={checkedIds.length > 0 && checkedIds.length < files.length}
            onChange={(event) =>
              setCheckedIds(event.target.checked ? files.map((file) => file.value) : [])
            }
          >
            {previewText('selectAllFilesToResolve')}
          </Checkbox>
          <div style={{ maxHeight: 160, overflowY: 'auto', padding: '8px 0' }}>
            <Checkbox.Group
              aria-label={previewText('batchFileResolution')}
              options={files}
              value={checkedIds}
              disabled={busy}
              onChange={(values) => setCheckedIds(values as string[])}
            />
          </div>
          <Space wrap>
            <Button
              disabled={busy || !checkedMayHaveLocal}
              onClick={() => void runBatch('keep-local')}
            >
              {previewText('keepSelectedLocalVersionsAndSynchronize')}
            </Button>
            <Button
              disabled={busy || !checkedIds.length || restoreBlockers.length > 0}
              onClick={() => void runBatch('accept-remote')}
            >
              {previewText('recoverSelectedFilesFromRemote')}
            </Button>
            <Button
              danger
              disabled={busy || !checkedIds.length || deletionBlockers.length > 0}
              onClick={() => void runBatch('accept-deletion')}
            >
              {previewText('cleanUpSelectedLeftoverRecords')}
            </Button>
          </Space>
          {checkedIds.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <Typography.Paragraph type="secondary" style={{ marginBottom: 4 }}>
                {previewText('remoteRecoveryEligibility', {
                  available: checkedIds.length - restoreBlockers.length,
                  count: checkedIds.length,
                })}
                {restoreBlockers.length > 0 && `：${describeBlockers(restoreBlockers)}`}
              </Typography.Paragraph>
              <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
                {previewText('residueCleanupEligibility', {
                  available: checkedIds.length - deletionBlockers.length,
                  count: checkedIds.length,
                })}
                {deletionBlockers.length > 0 && `：${describeBlockers(deletionBlockers)}`}
              </Typography.Paragraph>
            </div>
          )}
        </details>
      )}
      {batchResult && !batchResult.cancelled && (
        <Alert
          type={batchResult.failed.length || batchResult.skipped.length ? 'warning' : 'success'}
          title={previewText('recoveryBatchResult', {
            resolved: batchResult.resolvedFileIds.length,
            skipped: batchResult.skipped.length,
            failed: batchResult.failed.length,
          })}
          description={[...batchResult.skipped, ...batchResult.failed].map((item) => (
            <div key={item.fileId}>
              {files.find((file) => file.value === item.fileId)?.label ?? item.fileId}：
              {item.reason}
              <Button type="link" disabled={busy} onClick={() => setSelected(item.fileId)}>
                {previewText('compareAndResolveIndividually')}
              </Button>
            </div>
          ))}
        />
      )}
      {comparison && (
        <>
          {comparison.unknownCount > 0 && (
            <Alert
              type="info"
              showIcon
              title={previewText('unconfirmedSubmissions', { count: comparison.unknownCount })}
            />
          )}
          <Typography.Paragraph>
            {previewText('affectedResources', {
              names: comparison.affected.join(previewText('listSeparator')),
            })}
          </Typography.Paragraph>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {(['local', 'remote'] as const).map((version) => (
              <div key={version}>
                <strong>
                  {version === 'local'
                    ? previewText('currentLocalContentIncludingUnsavedEdits')
                    : previewText('remoteDraft')}
                </strong>
                <Typography.Paragraph type="secondary" style={{ margin: '8px 0' }}>
                  <span>
                    {comparison[version] === undefined
                      ? previewText('versionBodyUnavailable')
                      : comparison[`${version}Version`].byteSize === 0
                        ? previewText('versionBodyEmpty')
                        : previewText('versionBodyAvailable')}
                  </span>
                  <br />
                  <span>
                    {previewText('recoveryVersionLastUpdated', {
                      value:
                        version === 'local' && comparison.localVersion.working
                          ? previewText('unsavedUpdateTimeUnknown')
                          : comparison[`${version}Version`].updatedAt === undefined
                            ? previewText('unknownUpdateTime')
                            : new Date(comparison[`${version}Version`].updatedAt!).toLocaleString(),
                    })}
                  </span>
                  <br />
                  <span>
                    {previewText('recoveryVersionByteSize', {
                      value:
                        comparison[`${version}Version`].byteSize === undefined
                          ? previewText('unknownByteSize')
                          : `${comparison[`${version}Version`].byteSize} B`,
                    })}
                  </span>
                  {comparison[`${version}Version`].reason && (
                    <>
                      <br />
                      <span>{comparison[`${version}Version`].reason}</span>
                    </>
                  )}
                </Typography.Paragraph>
                <pre
                  style={{ maxHeight: 240, overflow: 'auto', padding: 12, background: '#f5f5f5' }}
                >
                  {serialize(comparison[version]) ?? previewText('contentUnavailable')}
                </pre>
              </div>
            ))}
          </div>
          {comparison.restore?.allowed !== true && (
            <Typography.Paragraph type="secondary">
              {previewText('remoteRecoveryUnavailable', {
                reason: comparison.restore?.reason ?? previewText('recoveryAvailabilityUnknown'),
              })}
            </Typography.Paragraph>
          )}
          <Typography.Paragraph type="secondary">
            {comparison.deletion?.reason ?? previewText('cleanupAvailabilityUnknown')}
          </Typography.Paragraph>
        </>
      )}
      <Space wrap style={{ margin: '12px 0' }}>
        <Button
          disabled={
            busy ||
            !selected ||
            !comparison ||
            comparison.local === undefined ||
            comparison.unknownCount > 0
          }
          onClick={() =>
            void run(
              () =>
                props.onResolve(
                  selected!,
                  'keep-local',
                  undefined,
                  comparison?.remoteRevisions,
                  comparison?.preview,
                ),
              () => previewText('localContentWasKeptAndTheBackendDraftWasConfirmed'),
              true,
            )
          }
        >
          {previewText('keepLocalAndSynchronize')}
        </Button>
        <Button
          disabled={
            busy ||
            !selected ||
            !comparison ||
            comparison.remote === undefined ||
            comparison.restore?.allowed !== true ||
            comparison.unknownCount > 0
          }
          onClick={() =>
            void run(
              () =>
                props.onResolve(
                  selected!,
                  'accept-remote',
                  undefined,
                  comparison?.remoteRevisions,
                  comparison?.preview,
                ),
              () =>
                comparison?.local === undefined
                  ? previewText(
                      'recoveredFromRemoteExistingMetadataAndAvailableBaselinesWereSavedInRecoveryCopies',
                    )
                  : previewText(
                      'theRemoteVersionWasAcceptedLocalContentIsAvailableInRecoveryCopies',
                    ),
              true,
            )
          }
        >
          {comparison && comparison.local === undefined
            ? previewText('recoverFromRemote')
            : previewText('acceptRemote')}
        </Button>
        {comparison?.deletion?.allowed && (
          <Button
            danger
            disabled={busy || !selected || comparison.unknownCount > 0}
            onClick={() =>
              void run(
                () =>
                  props.onResolve(
                    selected!,
                    'accept-deletion',
                    undefined,
                    comparison.remoteRevisions,
                    comparison.preview,
                  ),
                () =>
                  previewText(
                    'leftoverRecordsWereCleanedUpExistingContentAndMetadataWereSavedInRecoveryCopies',
                  ),
                true,
              )
            }
          >
            {previewText('cleanUpLocalLeftoverRecords')}
          </Button>
        )}
        <Button
          disabled={busy || !selected || !comparison || comparison.local === undefined}
          onClick={() =>
            downloadCopy(`${selected}-local.json`, comparison!.local, () => fileNames())
          }
        >
          {previewText('exportLocalCopy')}
        </Button>
      </Space>
      {details &&
        recoveryFileIds(details, retainedFileIds.current).length === 0 &&
        !details.summary.blocked && (
          <Alert type="success" showIcon title={previewText('noSynchronizationIssuesToResolve')} />
        )}
      {modules.length > 0 && (
        <Space wrap style={{ marginBottom: 16 }}>
          <Select
            aria-label={previewText('selectBusinessModule')}
            placeholder={previewText('selectBusinessModule')}
            value={moduleId}
            onChange={setModuleId}
            disabled={busy}
            style={{ minWidth: 240 }}
            options={modules.map((item) => ({ value: item.moduleId, label: item.moduleName }))}
          />
          <Button
            disabled={
              busy ||
              !moduleId ||
              !selected ||
              !comparison ||
              comparison.local === undefined ||
              comparison.unknownCount > 0
            }
            onClick={() =>
              void run(
                applyModule,
                () => previewText('moduleOwnershipWasUpdatedAndTheDraftWasSynchronized'),
                true,
              )
            }
          >
            {previewText('useModuleAndRetry')}
          </Button>
        </Space>
      )}
      <div ref={backupSectionRef}>
        <Typography.Title level={5}>
          {previewText('recoveryCopyCount', { count: copies.length })}
        </Typography.Title>
        <Typography.Paragraph type="secondary">
          {previewText('localBackupStorageScope')}
        </Typography.Paragraph>
        <Collapse
          items={copies.map((copy) => ({
            key: copy.id,
            label: `${new Date(copy.createdAt).toLocaleString()} · ${
              copy.reason === 'generation-recovery'
                ? previewText('generationRecoveryBackupLabel', { count: copy.files.length })
                : copy.files.map((file) => file.node?.name ?? file.fileId).join('、')
            }`,
            children: (
              <RecoveryBackupContents
                copy={copy}
                busy={busy}
                onDownload={() =>
                  downloadCopy(`recovery-${copy.id}.json`, copy, () =>
                    copy.files
                      .map((file) => file.node?.name ?? file.fileId)
                      .join(previewText('listSeparator')),
                  )
                }
                onRestore={(fileId, version) =>
                  void run(
                    async () => {
                      if (!vfs.restoreSyncRecoveryBackup)
                        throw createDisplayError(() =>
                          previewText('thisWorkspaceDoesNotSupportRecoveryCopies'),
                        );
                      await vfs.restoreSyncRecoveryBackup(projectId, copy.id, fileId, version);
                    },
                    () => previewText('restoredAsASeparateWorkingCopyFindItInTheFileTree'),
                    false,
                    {
                      step: () => previewText('recoveryStepRestoreBackup'),
                      files: () =>
                        copy.files.find((file) => file.fileId === fileId)?.node?.name ?? fileId,
                      nextStep: () => previewText('recoveryBackupFailureNextStep'),
                    },
                  )
                }
              />
            ),
          }))}
        />
      </div>
    </Modal>
  );
}
