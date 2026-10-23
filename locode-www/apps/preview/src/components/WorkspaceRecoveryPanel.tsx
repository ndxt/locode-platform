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
import { isWorkspaceSyncedFileType } from '@shenbi/editor-core';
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
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function RecoveryBackupContents(props: {
  copy: WorkspaceSyncRecoveryBackup;
  busy: boolean;
  onRestore(fileId: string, version: (typeof recoveryVersions)[number]): void;
}) {
  const { copy, busy, onRestore } = props;
  const nodes = copy.files.flatMap((file) => (file.node ? [file.node] : []));
  const ownedFiles = new Set(
    copy.files.flatMap((file) =>
      file.node?.fileType === 'react-page'
        ? getReactPageRecoveryNodes(nodes, file.node)
            .filter((node) => node.id !== file.fileId)
            .map((node) => node.id)
        : [],
    ),
  );
  return (
    <>
      <Button onClick={() => download(`recovery-${copy.id}.json`, copy)}>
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
                  error: String(cause instanceof Error ? cause.message : cause),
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
                  Boolean(resolvedFile.node.fileType) &&
                  resolvedFile.node.fileType !== 'react-page-module';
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
}) {
  usePreviewLocale();
  const { vfs, projectId, open, applicationId } = props;
  const [details, setDetails] = useState<WorkspaceSyncDetails>();
  const [files, setFiles] = useState<Array<{ value: string; label: string }>>([]);
  const [selected, setSelected] = useState<string>();
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [batchResult, setBatchResult] = useState<BatchResult>();
  const [copies, setCopies] = useState<WorkspaceSyncRecoveryBackup[]>([]);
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
  const [notice, setNotice] = useDisplayMessageState();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const epoch = useRef(0);
  const recoveryController = useRef<AbortController | undefined>(undefined);
  const backupSectionRef = useRef<HTMLDivElement>(null);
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
    setSelected(undefined);
    setCheckedIds([]);
    setBatchResult(undefined);
    setComparison(undefined);
    setLocalVersions({});
    setError('');
    setNotice('');
    setDetails(undefined);
    setFiles([]);
    setCopies([]);
    setBusy(false);
    setModules([]);
    setModuleId(undefined);
    if (!open) return;
    if (vfs.recoverWorkspace) {
      void vfs
        .listTree(projectId)
        .then(async (nodes) => {
          const localFiles = nodes.filter(
            (node) => node.type === 'file' && isWorkspaceSyncedFileType(node.fileType),
          );
          const names = new Map(localFiles.map((node) => [node.id, node.name]));
          for (const id of props.getWorkingFileIds?.() ?? []) {
            const owner = nodes.find(
              (node) =>
                node.fileType === 'react-page' &&
                getReactPageRecoveryNodes(nodes, node).some((member) => member.id === id),
            );
            const selectedId = owner?.id ?? id;
            if (!names.has(selectedId)) {
              const candidate = owner ?? (await vfs.getNode(projectId, selectedId));
              if (candidate?.type === 'file' && isWorkspaceSyncedFileType(candidate.fileType))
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
            setError(() => String(cause instanceof Error ? cause.message : cause));
        });
    }
    void Promise.resolve()
      .then(() => vfs.listSyncRecoveryBackups?.(projectId))
      .then((backups) => {
        if (current === epoch.current) setCopies(backups ?? []);
      })
      .catch((cause) => {
        if (current === epoch.current)
          setError(() => String(cause instanceof Error ? cause.message : cause));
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
        setError(() => String(cause instanceof Error ? cause.message : cause));
    });
    return () => {
      epoch.current++;
    };
  }, [open, projectId, vfs, props.fileId, revision]);
  useEffect(() => {
    let active = true;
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
      if (active) setError(() => String(cause instanceof Error ? cause.message : cause));
    });
    return () => {
      active = false;
    };
  }, [open, selected, projectId, vfs, batchPreviews]);
  useEffect(() => {
    let active = true;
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
            return [id, { error: String(cause instanceof Error ? cause.message : cause) }] as const;
          }
        }),
      );
    })().then(
      (items) => {
        if (active) setBatchPreviews(Object.fromEntries(items));
      },
      (cause) => {
        if (active) {
          const error = String(cause instanceof Error ? cause.message : cause);
          setBatchPreviews(Object.fromEntries(ids.map((id) => [id, { error }])));
          setError(() => error);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [open, selected, checkedIds, projectId, vfs, revision, details]);
  useEffect(() => {
    let active = true;
    setLocalVersions({});
    const ids = [...new Set([...(selected ? [selected] : []), ...checkedIds])];
    if (!open || !vfs.recoverWorkspace || !ids.length || !vfs.inspectSyncRecovery) return;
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
        if (active) setError(() => String(cause instanceof Error ? cause.message : cause));
      },
    );
    return () => {
      active = false;
    };
  }, [open, selected, checkedIds, projectId, vfs, revision]);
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
      isWorkspaceSyncedFileType(localVersions[id]?.node?.fileType),
  );
  useEffect(() => {
    let active = true;
    if (!open || !applicationId || !/模块|module/i.test(reason ?? '')) return;
    void listLocodeModules(new LocodeApiClient(), { applicationId, force: true })
      .then((items) => {
        if (active)
          setModules(
            items.filter(
              (item) =>
                item.applicationId === applicationId &&
                ![`${applicationId}_files`, `${applicationId}_flow`].includes(item.moduleId),
            ),
          );
      })
      .catch((cause) => {
        if (active) setError(() => String(cause instanceof Error ? cause.message : cause));
      });
    return () => {
      active = false;
    };
  }, [open, applicationId, reason]);
  const run = async (
    action: () => Promise<unknown>,
    success: DisplayMessage,
    resetComparison = false,
  ) => {
    const current = epoch.current;
    setBusy(true);
    setError('');
    setNotice('');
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
      if (
        result !== false &&
        !batch?.cancelled &&
        !batch?.skipped.length &&
        !batch?.failed.length
      ) {
        setNotice(success);
        if (resetComparison) setComparison(undefined);
      }
      const next = await vfs.getSyncDetails?.(projectId);
      const backups = (await vfs.listSyncRecoveryBackups?.(projectId)) ?? [];
      const ids = recoveryFileIds(next, retainedFileIds.current);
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
      }
    } catch (cause) {
      if (current === epoch.current) {
        if (resetComparison && selected) retainedFileIds.current.add(selected);
        setError(() => String(cause instanceof Error ? cause.message : cause));
        // A failed flush may have confirmed some files. Read its remaining issues even when
        // no recovery transaction was applied, retaining the actual operation error.
        props.onChanged();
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
      if (current === epoch.current) setBusy(false);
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
    );
  const recoverWorkspace = async (source: 'local' | 'remote') => {
    const current = epoch.current;
    const controller = new AbortController();
    recoveryController.current = controller;
    setBusy(true);
    setError('');
    setNotice('');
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
      const backup = await vfs.recoverWorkspace!(projectId, {
        source,
        ...(source === 'local' ? { fileIds: localFallbackFileIds } : {}),
        localContents,
        beforeApply: assertWorkingVersions,
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();
      if (current !== epoch.current) return;
      if (props.onReload) await props.onReload(backup);
      else window.location.reload();
    } catch (cause) {
      if (current === epoch.current && !controller.signal.aborted)
        setError(() => String(cause instanceof Error ? cause.message : cause));
    } finally {
      if (recoveryController.current === controller) recoveryController.current = undefined;
      if (current === epoch.current) setBusy(false);
    }
  };
  const applyModule = async () => {
    if (!selected || !moduleId) return;
    const node = await vfs.getNode(projectId, selected);
    const key =
      node?.type === 'file' && node.fileType === 'api'
        ? 'meta'
        : node?.type === 'file' && node.fileType === 'flow'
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
  return (
    <Modal
      title={previewText('draftSynchronizationRecovery')}
      open={open}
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
      {error && <Alert type="error" showIcon title={error} />}
      {notice && <Alert type="success" showIcon title={notice} />}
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
            void run(props.onRetry, () =>
              previewText('synchronizationRequirementsWereCheckedAgainReviewTheStatusBelow'),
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
        onChange={setSelected}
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
            void run(
              async () => download(`${selected}-local.json`, comparison!.local),
              () => previewText('localCopyExported'),
            )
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
