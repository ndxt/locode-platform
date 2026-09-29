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
import {
  listLocodeModules,
  type LocodeModuleInfo,
} from '../../../locode-shell/src/locode/application';

const serialize = (value: unknown) =>
  typeof value === 'string' ? value : JSON.stringify(value, null, 2);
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
  onResolve(
    fileId: string,
    resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
    content?: FileContent | ((content: FileContent) => FileContent),
    expectedRemoteRevisions?: WorkspaceSyncRecoveryOptions['expectedRemoteRevisions'],
  ): Promise<boolean>;
  onResolveBatch?(
    fileIds: string[],
    resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
  ): Promise<BatchResult>;
  onRetry(): Promise<void>;
  onClose(): void;
  onChanged(): void;
}) {
  const { vfs, projectId, open, applicationId } = props;
  const [details, setDetails] = useState<WorkspaceSyncDetails>();
  const [files, setFiles] = useState<Array<{ value: string; label: string }>>([]);
  const [selected, setSelected] = useState<string>();
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [batchResult, setBatchResult] = useState<BatchResult>();
  const [copies, setCopies] = useState<WorkspaceSyncRecoveryBackup[]>([]);
  const [comparison, setComparison] = useState<{
    local?: FileContent | undefined;
    remote?: FileContent | undefined;
    affected: string[];
    unknownCount: number;
    remoteRevisions?: WorkspaceSyncRecoveryOptions['expectedRemoteRevisions'];
    deletion?: WorkspaceSyncRecoveryPreview['deletion'];
  }>();
  const [modules, setModules] = useState<LocodeModuleInfo[]>([]);
  const [moduleId, setModuleId] = useState<string>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const epoch = useRef(0);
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
    setError(undefined);
    setNotice(undefined);
    setDetails(undefined);
    setFiles([]);
    setCopies([]);
    setBusy(false);
    setModules([]);
    setModuleId(undefined);
    if (!open) return;
    void (async () => {
      const next = await vfs.getSyncDetails?.(projectId);
      const backups = (await vfs.listSyncRecoveryBackups?.(projectId)) ?? [];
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
      setFiles(names);
      setCopies(backups);
      setSelected(props.fileId && ids.includes(props.fileId) ? props.fileId : ids[0]);
    })().catch((cause) => {
      if (current === epoch.current)
        setError(String(cause instanceof Error ? cause.message : cause));
    });
    return () => {
      epoch.current++;
    };
  }, [open, projectId, vfs, props.fileId, revision]);
  useEffect(() => {
    let active = true;
    setComparison(undefined);
    setModuleId(undefined);
    if (!open || !selected) return;
    void (async () => {
      const compared = await readWorkspaceConflictComparison({
        vfs,
        projectId,
        fileId: selected,
        getWorkingContent: props.getWorkingContent,
        getLocalContentAvailability: (id) =>
          details?.fileIssues?.find((issue) => issue.fileId === id)?.localContentAvailable,
        assertScope: () => {
          if (!active) throw new Error('比较已取消');
        },
      });
      if (active) setComparison(compared);
    })().catch((cause) => {
      if (active) setError(String(cause instanceof Error ? cause.message : cause));
    });
    return () => {
      active = false;
    };
  }, [open, selected, projectId, vfs, revision, details]);
  const selectedIssue = details?.fileIssues?.find((issue) => issue.fileId === selected);
  const checkedMayHaveLocal = checkedIds.some(
    (id) =>
      props.getWorkingContent(id) !== undefined ||
      details?.fileIssues?.find((issue) => issue.fileId === id)?.localContentAvailable !== false,
  );
  const reason =
    selectedIssue?.message ?? details?.summary.blocked?.message ?? details?.summary.lastError;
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
        if (active) setError(String(cause instanceof Error ? cause.message : cause));
      });
    return () => {
      active = false;
    };
  }, [open, applicationId, reason]);
  const run = async (action: () => Promise<unknown>, success: string, resetComparison = false) => {
    const current = epoch.current;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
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
        setFiles(names);
        setCheckedIds((previous) => previous.filter((id) => ids.includes(id)));
        setSelected((previous) => (previous && ids.includes(previous) ? previous : ids[0]));
      }
    } catch (cause) {
      if (current === epoch.current) {
        if (resetComparison && selected) retainedFileIds.current.add(selected);
        setError(String(cause instanceof Error ? cause.message : cause));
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
          setFiles(names);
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
      () => props.onResolveBatch!(checkedIds, resolution),
      resolution === 'accept-deletion'
        ? '批量清理结束，请查看逐项结果；已有内容和元数据保存在恢复副本中'
        : '批量处理结束，请查看逐项结果；恢复草稿不会自动发布',
      true,
    );
  const applyModule = async () => {
    if (!selected || !moduleId) return;
    const node = await vfs.getNode(projectId, selected);
    const key =
      node?.type === 'file' && node.fileType === 'api'
        ? 'meta'
        : node?.type === 'file' && node.fileType === 'flow'
          ? 'attrs'
          : undefined;
    if (!key) throw new Error('仅接口和流程草稿支持选择业务模块');
    return props.onResolve(
      selected,
      'keep-local',
      (content) => {
        if (!content || typeof content !== 'object' || Array.isArray(content))
          throw new Error('当前文件不是可选择模块的结构化草稿');
        return {
          ...content,
          [key]: {
            ...((content as Record<string, unknown>)[key] as Record<string, unknown> | undefined),
            moduleId,
          },
        };
      },
      comparison?.remoteRevisions,
    );
  };
  return (
    <Modal
      title="草稿同步与恢复"
      open={open}
      width={960}
      style={{ top: 32, maxWidth: 'calc(100vw - 32px)' }}
      styles={{ body: { maxHeight: 'calc(100vh - 180px)', overflowY: 'auto' } }}
      onCancel={props.onClose}
      zIndex={1200}
      footer={<Button onClick={props.onClose}>关闭</Button>}
    >
      <Typography.Paragraph>
        处理草稿同步后，请回发布中心重试原来的选择。恢复前会备份已有内容和元数据；没有本地正文时不会生成本地正文副本。
      </Typography.Paragraph>
      {reason && <Alert type="warning" showIcon title="同步被阻塞" description={reason} />}
      {error && <Alert type="error" showIcon title={error} />}
      {notice && <Alert type="success" showIcon title={notice} />}
      <Space wrap style={{ margin: '16px 0' }}>
        <Button
          disabled={busy}
          onClick={() => void run(props.onRetry, '同步条件已重新检查；请查看下方状态')}
        >
          重试同步
        </Button>
        <Button disabled={busy} onClick={() => setRevision((value) => value + 1)}>
          刷新状态和比较
        </Button>
        {/登录|认证|权限|401|403/i.test(`${reason ?? ''} ${error ?? ''}`) && (
          <Button onClick={() => window.dispatchEvent(new CustomEvent('locode-auth-required'))}>
            重新登录
          </Button>
        )}
      </Space>
      {details && (
        <Typography.Paragraph>
          待同步 {details.summary.pending} · 同步中 {details.summary.syncing} · 失败{' '}
          {details.summary.failed} · 冲突 {details.summary.conflicts} · 待恢复{' '}
          {details.summary.recoveryRequired ?? 0}
        </Typography.Paragraph>
      )}
      {details?.copyConfirmation && (
        <Collapse
          items={[
            {
              key: 'copy-confirmation',
              label: `最近的副本核验（${new Date(details.copyConfirmation.checkedAt).toLocaleString()}）`,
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
        aria-label="处理文件"
        placeholder="选择待处理文件"
        value={selected}
        options={files}
        disabled={busy}
        onChange={setSelected}
        style={{ width: '100%', marginBottom: 12 }}
      />
      {props.onResolveBatch && files.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <Checkbox
            disabled={busy}
            checked={checkedIds.length === files.length}
            indeterminate={checkedIds.length > 0 && checkedIds.length < files.length}
            onChange={(event) =>
              setCheckedIds(event.target.checked ? files.map((file) => file.value) : [])
            }
          >
            全选待处理文件
          </Checkbox>
          <div style={{ maxHeight: 160, overflowY: 'auto', padding: '8px 0' }}>
            <Checkbox.Group
              aria-label="批量处理文件"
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
              保留所选本地并同步
            </Button>
            <Button
              disabled={busy || !checkedIds.length}
              onClick={() => void runBatch('accept-remote')}
            >
              从远端恢复所选
            </Button>
            <Button
              danger
              disabled={busy || !checkedIds.length}
              onClick={() => void runBatch('accept-deletion')}
            >
              清理所选残留记录
            </Button>
          </Space>
        </div>
      )}
      {batchResult && !batchResult.cancelled && (
        <Alert
          type={batchResult.failed.length || batchResult.skipped.length ? 'warning' : 'success'}
          title={`已处理 ${batchResult.resolvedFileIds.length} · 跳过 ${batchResult.skipped.length} · 失败 ${batchResult.failed.length}`}
          description={[...batchResult.skipped, ...batchResult.failed].map((item) => (
            <div key={item.fileId}>
              {files.find((file) => file.value === item.fileId)?.label ?? item.fileId}：
              {item.reason}
              <Button type="link" disabled={busy} onClick={() => setSelected(item.fileId)}>
                单独比较处理
              </Button>
            </div>
          ))}
        />
      )}
      {comparison && (
        <>
          {comparison.local === undefined && (
            <Alert
              type="warning"
              showIcon
              title="没有可用本地正文，无法保留本地或导出本地正文。远端草稿存在时可从远端恢复；恢复前仍会备份已有元数据与可用基线。"
            />
          )}
          {comparison.remote === undefined && (
            <Alert
              type="warning"
              showIcon
              title={
                comparison.deletion?.allowed
                  ? comparison.deletion.reason
                  : (comparison.deletion?.reason ??
                    '远端草稿不存在，无法接受远端。请核对资源身份或远端删除情况；现有本地内容仍会保留。')
              }
            />
          )}
          {comparison.unknownCount > 0 && (
            <Alert
              type="info"
              showIcon
              title={`有 ${comparison.unknownCount} 笔提交结果尚未确认，请先重试同步核对原请求结果。`}
            />
          )}
          <Typography.Paragraph>本次涉及：{comparison.affected.join('、')}</Typography.Paragraph>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {(['local', 'remote'] as const).map((version) => (
              <div key={version}>
                <strong>{version === 'local' ? '当前本地内容（含未保存编辑）' : '远端草稿'}</strong>
                <pre
                  style={{ maxHeight: 240, overflow: 'auto', padding: 12, background: '#f5f5f5' }}
                >
                  {serialize(comparison[version]) ?? '没有可用正文'}
                </pre>
              </div>
            ))}
          </div>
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
                props.onResolve(selected!, 'keep-local', undefined, comparison?.remoteRevisions),
              '已保留本地并确认后台草稿',
              true,
            )
          }
        >
          保留本地并同步
        </Button>
        <Button
          disabled={
            busy ||
            !selected ||
            !comparison ||
            comparison.remote === undefined ||
            comparison.unknownCount > 0
          }
          onClick={() =>
            void run(
              () =>
                props.onResolve(selected!, 'accept-remote', undefined, comparison?.remoteRevisions),
              comparison?.local === undefined
                ? '已从远端恢复，已有元数据和可用基线已保存在恢复副本中'
                : '已接受远端，本地内容可在恢复副本中找回',
              true,
            )
          }
        >
          {comparison && comparison.local === undefined ? '从远端恢复' : '接受远端'}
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
                  ),
                '残留记录已清理，已有内容和元数据保存在恢复副本中',
                true,
              )
            }
          >
            清理本地残留记录
          </Button>
        )}
        <Button
          disabled={busy || !selected || !comparison || comparison.local === undefined}
          onClick={() =>
            void run(
              async () => download(`${selected}-local.json`, comparison!.local),
              '本地副本已导出',
            )
          }
        >
          导出本地副本
        </Button>
      </Space>
      {details && files.length === 0 && !details.summary.blocked && (
        <Alert type="success" showIcon title="没有待处理的同步问题" />
      )}
      {modules.length > 0 && (
        <Space wrap style={{ marginBottom: 16 }}>
          <Select
            aria-label="选择业务模块"
            placeholder="选择业务模块"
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
            onClick={() => void run(applyModule, '模块归属已更新，草稿已同步', true)}
          >
            采用模块并重试
          </Button>
        </Space>
      )}
      <Typography.Title level={5}>恢复副本（{copies.length}）</Typography.Title>
      <Collapse
        items={copies.map((copy) => ({
          key: copy.id,
          label: `${new Date(copy.createdAt).toLocaleString()} · ${copy.files.map((file) => file.node?.name ?? file.fileId).join('、')}`,
          children: (
            <>
              <Button onClick={() => download(`recovery-${copy.id}.json`, copy)}>
                下载完整恢复副本
              </Button>
              {copy.files.map((file) => (
                <div key={file.fileId} style={{ marginTop: 12 }}>
                  <strong>{file.node?.name ?? file.fileId}</strong>
                  {(['local', 'remote', 'base'] as const).map((version) =>
                    file[version] === undefined ? null : (
                      <div key={version}>
                        <details>
                          <summary>
                            {version === 'local'
                              ? '本地版本'
                              : version === 'remote'
                                ? '远端版本'
                                : '共同基线'}
                          </summary>
                          <pre style={{ maxHeight: 240, overflow: 'auto' }}>
                            {serialize(file[version])}
                          </pre>
                        </details>
                        <Button
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              if (!vfs.restoreSyncRecoveryBackup)
                                throw new Error('当前工作区不支持恢复副本');
                              await vfs.restoreSyncRecoveryBackup(
                                projectId,
                                copy.id,
                                file.fileId,
                                version,
                              );
                            }, '已恢复为独立工作副本，可在文件树查看')
                          }
                        >
                          恢复
                          {version === 'local' ? '本地' : version === 'remote' ? '远端' : '基线'}
                          为工作副本
                        </Button>
                      </div>
                    ),
                  )}
                </div>
              ))}
            </>
          ),
        }))}
      />
    </Modal>
  );
}
