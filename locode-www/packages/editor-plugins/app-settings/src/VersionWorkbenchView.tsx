import React from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Empty,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Upload,
} from 'antd';
import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { GitBranch, RefreshCw } from 'lucide-react';
import {
  PROJECT_VERSION_COMMANDS as COMMANDS,
  versionRecord,
  versionRows,
  versionString,
  versionImportUpdateKeys,
  type VersionRecord,
  type VersionSelection,
} from './version-commands';
import { ALL_VERSION_CONTENT, VersionSelectionView } from './VersionSelection';
import {
  VersionImportBindings,
  importBindingChoices,
  importBindingSources,
  type ImportBindingDrafts,
} from './VersionImportBindings';
import './version-style.css';

type Plan = {
  kind: 'snapshot' | 'release' | 'import' | 'export' | 'restore';
  data: VersionRecord;
  updateKeys?: VersionRecord[];
  confirmedUpdateKeys?: VersionRecord[];
  replan?: (keys: VersionRecord[]) => Promise<VersionRecord>;
  source?: VersionRecord;
  targets?: VersionRecord;
};
type Invoke = (command: string, payload?: unknown) => Promise<unknown>;
const OPERATION_NAMES: Record<string, string> = {
  SUCCEEDED: '已完成',
  RUNNING: '执行中',
  FAILED: '失败',
  NEEDS_REVIEW: '待核对',
};
const ACTION_NAMES: Record<string, string> = {
  CREATE: '新增',
  UPDATE: '更新',
  REUSE: '复用',
  KEEP_TARGET: '保留目标',
  REMOVE: '删除',
};
const GIT_CHANGE_NAMES: Record<string, string> = {
  ADD: '新增',
  MODIFY: '修改',
  DELETE: '删除',
  RENAME: '重命名',
  COPY: '复制',
};

function sameNativeKey(left: VersionRecord, right: VersionRecord) {
  return (
    Object.keys(left).length === Object.keys(right).length &&
    Object.entries(left).every(([field, value]) => right[field] === value)
  );
}
function importSourceName(plan: Plan, key: VersionRecord) {
  return (
    (plan.source &&
      importBindingSources(plan.source).find(
        (row) =>
          row.source.kind === key.kind &&
          (row.source.portableKey === key.portableKey ||
            (row.nativeKey && key.key && sameNativeKey(row.nativeKey, versionRecord(key.key)))),
      )?.name) ||
    versionString(key.kind)
  );
}
function importTargetName(plan: Plan, key: VersionRecord) {
  return (
    versionRows(plan.targets?.resources ?? []).find(
      (row) =>
        row.kind === key.kind && sameNativeKey(versionRecord(row.key), versionRecord(key.key)),
    )?.name || '服务端核对的目标对象'
  );
}

function Diagnostics({ value }: { value: unknown }) {
  const rows = Array.isArray(value) ? versionRows(value) : [];
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      {rows.map((row, index) => (
        <Alert
          key={index}
          type={row.severity === 'ERROR' ? 'error' : row.severity === 'WARN' ? 'warning' : 'info'}
          showIcon
          title={versionString(row.message) || versionString(row.code)}
          description={versionString(row.path) || versionString(row.referencePath) || undefined}
        />
      ))}
    </Space>
  );
}

function Counts({ value }: { value: unknown }) {
  if (!value || typeof value !== 'object') return null;
  return (
    <Space wrap>
      {Object.entries(versionRecord(value)).map(([key, count]) => (
        <Tag key={key}>
          {ACTION_NAMES[key] ?? (key === 'objects' ? '对象' : key === 'files' ? '文件' : key)}：
          {String(count)}
        </Tag>
      ))}
    </Space>
  );
}

function PackagePanel({
  mode,
  invoke,
  onPlan,
}: {
  mode: 'export' | 'import';
  invoke: Invoke;
  onPlan: (value: Plan) => void;
}) {
  const [source, setSource] = React.useState<VersionRecord>();
  const [selection, setSelection] = React.useState<VersionSelection>(ALL_VERSION_CONTENT);
  const [sourceType, setSourceType] = React.useState<'CURRENT' | 'RELEASE'>('CURRENT');
  const [releases, setReleases] = React.useState<VersionRecord[]>([]);
  const [versionId, setVersionId] = React.useState<string>();
  const [targets, setTargets] = React.useState<VersionRecord>();
  const [directory, setDirectory] = React.useState<string>();
  const [bindings, setBindings] = React.useState<ImportBindingDrafts>({});
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const request = async (task: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };
  React.useEffect(() => {
    if (mode === 'export')
      void invoke(COMMANDS.releases)
        .then((value) => setReleases(versionRows(value)))
        .catch(() => {});
  }, [invoke, mode]);
  const load = () =>
    request(async () => {
      setSource(undefined);
      setSelection(ALL_VERSION_CONTENT);
      setSource(
        versionRecord(
          await invoke(COMMANDS.source, {
            sourceType,
            ...(sourceType === 'RELEASE' ? { versionId } : {}),
          }),
        ),
      );
    });
  const preview = () =>
    request(async () => {
      if (!source) return;
      if (mode === 'export') {
        const data = versionRecord(
          await invoke(COMMANDS.exportPlan, {
            sourceType,
            selection,
            ...(sourceType === 'CURRENT'
              ? { sourceRevision: source.sourceRevision }
              : { versionId }),
          }),
        );
        onPlan({ kind: 'export', data });
      } else {
        if (!targets) throw new Error('请重新读取目标项目后预览');
        const selectedBindings = importBindingChoices(source, bindings);
        const command = {
          uploadId: source.uploadId,
          selection,
          targetDirectoryId: directory ?? null,
          moduleBindings: selectedBindings.filter((row) => row.source.kind === 'module'),
          resourceBindings: selectedBindings.filter((row) => row.source.kind !== 'module'),
          confirmedUpdateKeys: [],
          expectedRevision: targets.projectRevision,
          expectedGeneration: targets.generation,
        };
        const replan = async (confirmedUpdateKeys: VersionRecord[]) =>
          versionRecord(await invoke(COMMANDS.importPlan, { ...command, confirmedUpdateKeys }));
        const data = await replan([]);
        onPlan({
          kind: 'import',
          data,
          source,
          targets,
          updateKeys: versionImportUpdateKeys(source, data),
          replan,
        });
      }
    });
  return (
    <Card title={mode === 'export' ? '导出开发包' : '导入功能模块'}>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        {error && <Alert type="error" title={error} showIcon />}
        <p className="version-help">
          {mode === 'export'
            ? '可以导出当前开发内容或一个已发布版本，选择整个项目或一个目录。'
            : '导入会把所选内容添加到当前项目，保留其他内容；新对象会分配目标项目独立的主键。'}
        </p>
        {mode === 'export' ? (
          <Space wrap>
            <Select
              value={sourceType}
              onChange={(value) => {
                setSourceType(value);
                setSource(undefined);
              }}
              options={[
                { label: '当前开发内容', value: 'CURRENT' },
                { label: '已发布版本', value: 'RELEASE' },
              ]}
            />
            {sourceType === 'RELEASE' && (
              <Select
                placeholder="选择已发布版本"
                value={versionId}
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
              onClick={() => void load()}
            >
              读取内容
            </Button>
          </Space>
        ) : (
          <Upload
            accept=".zip"
            showUploadList={false}
            beforeUpload={(file) => {
              if (file.size > 64 * 1024 * 1024) {
                setError('项目包不能超过64MB');
                return false;
              }
              void request(async () => {
                setSource(undefined);
                setSelection(ALL_VERSION_CONTENT);
                setBindings({});
                setDirectory(undefined);
                const original = versionRecord(await invoke(COMMANDS.upload, { file }));
                const target = versionRecord(await invoke(COMMANDS.targetOptions));
                setTargets(target);
                setSource(original);
              });
              return false;
            }}
          >
            <Button loading={busy}>选择项目 ZIP 包</Button>
          </Upload>
        )}
        {source && (
          <>
            <Counts value={source.counts} />
            <VersionSelectionView source={source} selection={selection} onChange={setSelection} />
            {mode === 'import' && (
              <>
                <Select
                  allowClear
                  placeholder="导入到项目根目录"
                  value={directory}
                  onChange={setDirectory}
                  style={{ width: '100%' }}
                  options={versionRows(targets?.directories ?? []).map((row) => ({
                    label: versionString(row.name),
                    value: versionString(row.id),
                  }))}
                />
                <VersionImportBindings
                  source={source}
                  targets={targets}
                  value={bindings}
                  onChange={setBindings}
                />
              </>
            )}
            <Diagnostics value={versionRecord(source.coverage ?? {}).diagnostics} />
            <Button
              type="primary"
              loading={busy}
              onClick={() => void preview()}
              disabled={
                selection.mode === 'SELECTED' &&
                !selection.nodeIds.length &&
                !selection.objectKeys.length
              }
            >
              {mode === 'export' ? '预览导出包' : '预览导入计划'}
            </Button>
          </>
        )}
      </Space>
    </Card>
  );
}

export function VersionWorkbenchView({ pluginContext }: { pluginContext: PluginContext }) {
  const commands = React.useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const invoke = React.useCallback<Invoke>(
    async (id, payload) => {
      if (!commands?.execute) throw new Error('当前宿主没有连接版本服务');
      return commands.execute(id, payload);
    },
    [commands],
  );
  const appId = pluginContext.backend?.applicationId ?? '';
  const scope = React.useMemo(() => ({ appId, invoke }), [appId, invoke]);
  const activeScope = React.useRef(scope);
  activeScope.current = scope;
  const [tab, setTab] = React.useState('git');
  const [status, setStatus] = React.useState<VersionRecord>();
  const [history, setHistory] = React.useState<VersionRecord[]>([]);
  const [releases, setReleases] = React.useState<VersionRecord[]>([]);
  const [plan, setPlan] = React.useState<Plan>();
  const [selectedUpdates, setSelectedUpdates] = React.useState<VersionRecord[]>([]);
  const [restoreConfirmed, setRestoreConfirmed] = React.useState(false);
  const [operation, setOperation] = React.useState<VersionRecord>();
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [label, setLabel] = React.useState('');
  const [note, setNote] = React.useState('');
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
    setRestoreConfirmed(false);
  }, [plan?.data.planId]);
  const working = async (task: (isCurrent: () => boolean) => Promise<void>) => {
    const sequence = ++requestSequence.current;
    const isCurrent = () => activeScope.current === scope && sequence === requestSequence.current;
    setBusy(true);
    setError('');
    try {
      await task(isCurrent);
    } catch (failure) {
      if (isCurrent()) setError(failure instanceof Error ? failure.message : '操作失败');
    } finally {
      if (isCurrent()) setBusy(false);
    }
  };
  const loadReleases = async (isCurrent: () => boolean) => {
    const rows = versionRows(await invoke(COMMANDS.releases));
    if (isCurrent()) setReleases(rows);
  };
  const showOperation = async (result: VersionRecord, isCurrent: () => boolean) => {
    if (!isCurrent()) return;
    setOperation(result);
    if (tab === 'releases' && result.operationType === 'RELEASE' && result.state === 'SUCCEEDED')
      await loadReleases(isCurrent);
  };
  const refresh = () =>
    working(async (isCurrent) => {
      const pending = await invoke(COMMANDS.pending);
      if (!isCurrent()) return;
      if (pending) setOperation(versionRecord(pending));
      if (tab === 'git') {
        const [state, commits] = await Promise.all([
          invoke(COMMANDS.status),
          invoke(COMMANDS.history),
        ]);
        if (!isCurrent()) return;
        setStatus(versionRecord(state));
        setHistory(versionRows(commits));
      } else if (tab === 'releases') await loadReleases(isCurrent);
    });
  const reloadWorkspace = () =>
    working(async () => {
      if (!appId || operation) return;
      try {
        await invoke(COMMANDS.reloadWorkspace);
      } catch (failure) {
        throw new Error(
          `重新加载工作区失败：${failure instanceof Error ? failure.message : '请检查连接后重试'}`,
        );
      }
    });
  React.useEffect(() => {
    setStatus(undefined);
    setHistory([]);
    setReleases([]);
    setPlan(undefined);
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
  const openPlan = (kind: 'snapshot' | 'release') =>
    working(async (isCurrent) => {
      const data = versionRecord(
        await invoke(
          kind === 'snapshot' ? COMMANDS.snapshotPlan : COMMANDS.releasePlan,
          kind === 'release' ? { versionLabel: label, note } : undefined,
        ),
      );
      if (isCurrent()) setPlan({ kind, data });
    });
  const openRestorePlan = (sourceCommitId: unknown) =>
    working(async () => {
      const data = versionRecord(await invoke(COMMANDS.restorePlan, { sourceCommitId }));
      setPlan({ kind: 'restore', data });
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
      if (!plan || plan.data.canExecute === false) return;
      if (plan.kind === 'restore' && (!restoreConfirmed || plan.data.canExecute !== true)) return;
      if (plan.kind === 'export') {
        await invoke(COMMANDS.download, { kind: 'export', id: plan.data.planId });
        if (isCurrent()) setPlan(undefined);
        return;
      }
      const command =
        plan.kind === 'snapshot'
          ? COMMANDS.snapshot
          : plan.kind === 'release'
            ? COMMANDS.release
            : plan.kind === 'restore'
              ? COMMANDS.restore
              : COMMANDS.import;
      const result = versionRecord(
        await invoke(command, { plan: plan.data, ...(plan.kind === 'snapshot' ? { note } : {}) }),
      );
      if (!isCurrent()) return;
      setPlan(undefined);
      await showOperation(result, isCurrent);
    });
  const body = (
    <>
      {error && <Alert showIcon type="error" title={error} />}
      <Alert
        showIcon
        type="info"
        title="项目版本上下文"
        description="打开工作区时自动读取当前项目版本上下文。遇到“尚未加载”提示时，请先保存未保存内容并处理同步问题，再使用“重新加载工作区”。此操作重新读取上下文，保留项目内容与版本历史；“刷新”仅更新版本列表。"
      />
      {operation && (
        <Card size="small" title="操作结果">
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
                {OPERATION_NAMES[versionString(operation.state)] ?? '待查询'}
              </Tag>
              <span>{versionString(operation.operationId)}</span>
              {operation.syncStatus === 'DB_APPLIED_GIT_PENDING' && (
                <Tag color="warning">
                  {operation.changed === false ? '项目无变化，Git 待补' : '数据库已恢复，Git 待补'}
                </Tag>
              )}
              {operation.dbApplied === true && operation.changed === false && (
                <Tag>原回执已核对，项目内容无变化</Tag>
              )}
              <Counts value={versionRecord(operation.result ?? {}).counts} />
            </Space>
            {Boolean(operation.error) && (
              <Alert type="warning" title={versionString(versionRecord(operation.error).detail)} />
            )}
            {operation.dbApplied === true && operation.state !== 'SUCCEEDED' && (
              <Alert
                type="info"
                showIcon
                title={
                  operation.operationType === 'RESTORE'
                    ? '恢复已落库，Git 尚待补齐。保留并核对原操作；工作区冻结时重载项目，不要再次恢复。'
                    : '数据库已提交。重试只补齐原操作回执；工作区刷新失败时请重新载入项目。'
                }
              />
            )}
            {operation.state === 'UNKNOWN' && (
              <Alert
                type="warning"
                showIcon
                title="原请求结果尚未确认，请恢复连接后核对原操作，保留原幂等记录。"
              />
            )}
            <Space>
              <Button
                disabled={busy}
                onClick={() =>
                  void working(async (isCurrent) =>
                    showOperation(versionRecord(await invoke(COMMANDS.recover)), isCurrent),
                  )
                }
              >
                核对原操作
              </Button>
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
                  重试原操作
                </Button>
              )}
              {operation.state === 'SUCCEEDED' && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void working(async (isCurrent) => {
                      await invoke(COMMANDS.dismiss);
                      if (!isCurrent()) return;
                      setOperation(undefined);
                      if (tab === 'releases') await loadReleases(isCurrent);
                    })
                  }
                >
                  完成
                </Button>
              )}
              {operation.state === 'FAILED' && operation.dbApplied === false && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    Modal.confirm({
                      title: '结束已核对的失败操作？',
                      content: '该操作尚未落库。结束本地跟踪后，可重新预检并创建新操作。',
                      okText: '结束本地跟踪',
                      cancelText: '保留并继续核对',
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
                  结束失败操作
                </Button>
              )}
            </Space>
          </Space>
        </Card>
      )}
      <Tabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'git',
            label: 'Git 保存',
            children: (
              <Card
                title="项目开发快照"
                extra={
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void commands.execute?.('workbench.openView', { viewId: 'settings' })
                    }
                  >
                    Git 配置
                  </Button>
                }
              >
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <Space wrap>
                    <Tag>{status?.enabled === true ? '已启用远端同步' : '本地 Git'}</Tag>
                    <span>{versionString(status?.branch)}</span>
                    <span className="version-help">Git 每次保存完整项目内容。</span>
                  </Space>
                  <Input.TextArea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={2000}
                    placeholder="本次保存说明"
                    rows={2}
                  />
                  <Button
                    type="primary"
                    disabled={busy || Boolean(operation)}
                    onClick={() => void openPlan('snapshot')}
                  >
                    预览并保存到 Git
                  </Button>
                  <Table
                    rowKey="commitId"
                    size="small"
                    pagination={{ pageSize: 10 }}
                    dataSource={history}
                    columns={[
                      {
                        title: '提交',
                        dataIndex: 'commitId',
                        render: (value) => <code>{versionString(value).slice(0, 10)}</code>,
                      },
                      { title: '说明', dataIndex: 'message', ellipsis: true },
                      { title: '作者', dataIndex: 'authorName' },
                      { title: '时间', dataIndex: 'commitTime' },
                      {
                        title: '内容',
                        render: (_, row) => (
                          <Space>
                            <Button
                              type="link"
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
                              查看
                            </Button>
                            <Button
                              type="link"
                              disabled={busy || Boolean(operation)}
                              onClick={() => void openRestorePlan(row.commitId)}
                            >
                              预览恢复
                            </Button>
                          </Space>
                        ),
                      },
                    ]}
                  />
                  <Space wrap>
                    <Select
                      aria-label="Git 比较原提交"
                      placeholder="原提交"
                      style={{ minWidth: 220 }}
                      value={oldCommit}
                      onChange={setOldCommit}
                      options={history.map((row) => ({
                        value: versionString(row.commitId),
                        label: `${versionString(row.commitId).slice(0, 10)} ${versionString(row.message)}`,
                      }))}
                    />
                    <Select
                      aria-label="Git 比较新提交"
                      placeholder="新提交"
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
                      比较提交
                    </Button>
                  </Space>
                  {diff && (
                    <Table
                      aria-label="Git 文件差异"
                      rowKey={(row) => `${String(row.oldPath)}:${String(row.newPath)}`}
                      size="small"
                      pagination={{ pageSize: 10 }}
                      dataSource={diff.changes}
                      columns={[
                        {
                          title: '变化',
                          render: (_, row) =>
                            GIT_CHANGE_NAMES[versionString(row.changeType)] ??
                            versionString(row.changeType),
                        },
                        { title: '原文件', dataIndex: 'oldPath' },
                        { title: '新文件', dataIndex: 'newPath' },
                        {
                          title: '正文',
                          render: (_, row) => (
                            <Button
                              type="link"
                              disabled={busy}
                              onClick={() => void openDiffFile(row)}
                            >
                              查看正文对比
                            </Button>
                          ),
                        },
                      ]}
                    />
                  )}
                </Space>
              </Card>
            ),
          },
          {
            key: 'releases',
            label: '版本发布',
            children: (
              <Card title="应用发布版本">
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <p className="version-help">
                    发布使用已发布的页面、接口和流程，以及正式表元数据，并创建不可变 Git 标签。
                  </p>
                  <Space>
                    <Input
                      placeholder="版本名称"
                      value={label}
                      onChange={(event) => setLabel(event.target.value)}
                      maxLength={200}
                    />
                    <Button
                      type="primary"
                      disabled={busy || !label.trim() || Boolean(operation)}
                      onClick={() => void openPlan('release')}
                    >
                      预览发布
                    </Button>
                  </Space>
                  <Table
                    rowKey="versionId"
                    size="small"
                    pagination={{ pageSize: 10 }}
                    dataSource={releases}
                    columns={[
                      { title: '版本', dataIndex: 'versionLabel' },
                      {
                        title: '状态',
                        dataIndex: 'state',
                        render: (value) => (
                          <Tag>
                            {value === 'RELEASED'
                              ? '已发布'
                              : value === 'FAILED'
                                ? '失败'
                                : '待同步'}
                          </Tag>
                        ),
                      },
                      { title: '发布时间', dataIndex: 'releasedAt' },
                      { title: '说明', dataIndex: 'note', ellipsis: true },
                      {
                        title: '下载',
                        render: (_, row) => (
                          <Button
                            type="link"
                            disabled={row.state !== 'RELEASED'}
                            onClick={() =>
                              void working(async () => {
                                await invoke(COMMANDS.download, {
                                  kind: 'release',
                                  id: row.versionId,
                                });
                              })
                            }
                          >
                            完整版本包
                          </Button>
                        ),
                      },
                    ]}
                  />
                </Space>
              </Card>
            ),
          },
          {
            key: 'export',
            label: '导出内容',
            children: (
              <PackagePanel
                key={`${appId}-export`}
                mode="export"
                invoke={invoke}
                onPlan={setPlan}
              />
            ),
          },
          {
            key: 'import',
            label: '导入模块',
            children: (
              <PackagePanel
                key={`${appId}-import`}
                mode="import"
                invoke={invoke}
                onPlan={setPlan}
              />
            ),
          },
        ]}
      />
    </>
  );
  return (
    <main className="version-workbench">
      <header className="version-workbench__header">
        <div>
          <GitBranch size={20} />
          <h1>版本与发布</h1>
        </div>
        <Space>
          <Button icon={<RefreshCw size={14} />} loading={busy} onClick={() => void refresh()}>
            刷新
          </Button>
          <Button
            disabled={!appId || busy || Boolean(operation)}
            onClick={() => void reloadWorkspace()}
          >
            重新加载工作区
          </Button>
        </Space>
      </header>
      {!appId ? <Empty description="请先选择项目" /> : <Spin spinning={busy}>{body}</Spin>}
      <Modal
        open={Boolean(plan)}
        title={
          plan?.kind === 'export'
            ? '导出包预览'
            : plan?.kind === 'import'
              ? '增量导入预览'
              : plan?.kind === 'restore'
                ? '全量恢复预览'
                : plan?.kind === 'release'
                  ? '发布预览'
                  : 'Git 保存预览'
        }
        onCancel={() => setPlan(undefined)}
        okText={
          plan?.kind === 'export'
            ? '下载 ZIP'
            : plan?.kind === 'import'
              ? '确认添加到当前项目'
              : plan?.kind === 'restore'
                ? '确认全量恢复'
                : plan?.kind === 'release'
                  ? '确认发布'
                  : '确认保存'
        }
        onOk={() => void executePlan()}
        confirmLoading={busy}
        okButtonProps={{
          disabled:
            plan?.data.canExecute === false ||
            (plan?.kind === 'restore' && (!restoreConfirmed || plan.data.canExecute !== true)) ||
            (Boolean(operation) && plan?.kind !== 'export'),
        }}
        width={720}
      >
        {plan && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Counts value={plan.data.changeCounts ?? plan.data.counts} />
            {plan.kind === 'import' && (
              <Alert
                type="info"
                title="只添加所选草稿和必要配置，保留目标项目其他内容。"
                showIcon
              />
            )}
            {plan.kind === 'restore' && (
              <>
                <Alert
                  type="warning"
                  showIcon
                  title="全量替换同项目开发态，保留来源对象的原主键。"
                  description="下表列出新增、更新和删除。执行前必须关闭或保存所有未保存内容，并结束本地同步操作；恢复前内容会形成保护快照。"
                />
                <span>
                  来源提交：<code>{versionString(plan.data.sourceCommitId)}</code>
                </span>
                <span>
                  来源摘要：<code>{versionString(plan.data.contentDigest)}</code>
                </span>
                <span>
                  保护快照摘要：<code>{versionString(plan.data.protectionContentDigest)}</code>
                </span>
                <Table
                  size="small"
                  pagination={{ pageSize: 8 }}
                  rowKey={(row) => JSON.stringify(row.objectKey)}
                  dataSource={versionRows(plan.data.changes ?? [])}
                  columns={[
                    {
                      title: '原键对象',
                      render: (_, row) => {
                        const key = versionRecord(row.objectKey);
                        return `${versionString(key.kind)} / ${JSON.stringify(key.key)}`;
                      },
                    },
                    {
                      title: '恢复处理',
                      render: (_, row) =>
                        ACTION_NAMES[versionString(row.decision)] ?? versionString(row.decision),
                    },
                  ]}
                />
                <Checkbox
                  checked={restoreConfirmed}
                  onChange={(event) => setRestoreConfirmed(event.target.checked)}
                >
                  已核对具体变更，确认用此提交全量替换当前项目开发态
                </Checkbox>
              </>
            )}
            <Diagnostics value={plan.data.diagnostics} />
            {plan.kind === 'import' && Boolean(plan.updateKeys?.length) && (
              <>
                <Alert
                  type="warning"
                  showIcon
                  title="以下已导入对象发生变化，需要逐项确认更新后重新预检。"
                />
                {plan.updateKeys?.map((key) => (
                  <Checkbox
                    key={JSON.stringify(key)}
                    checked={selectedUpdates.includes(key)}
                    onChange={(event) =>
                      setSelectedUpdates((previous) =>
                        event.target.checked
                          ? [...previous, key]
                          : previous.filter((value) => value !== key),
                      )
                    }
                  >
                    更新 {importSourceName(plan, key)}
                  </Checkbox>
                ))}
                <Button
                  disabled={!selectedUpdates.length || busy}
                  onClick={() =>
                    void working(async () => {
                      if (!plan.replan) return;
                      const confirmedUpdateKeys = [
                        ...(plan.confirmedUpdateKeys ?? []),
                        ...selectedUpdates,
                      ];
                      const data = await plan.replan(confirmedUpdateKeys);
                      setPlan({
                        ...plan,
                        data,
                        confirmedUpdateKeys,
                        updateKeys:
                          plan.updateKeys?.filter((key) => !selectedUpdates.includes(key)) ?? [],
                      });
                    })
                  }
                >
                  确认所选更新并重新预检
                </Button>
              </>
            )}
            {plan.kind === 'import' && (
              <Table
                size="small"
                pagination={false}
                rowKey={(row) => JSON.stringify(row.sourceKey)}
                dataSource={versionRows(plan.data.actions ?? [])}
                columns={[
                  {
                    title: '来源对象',
                    render: (_value, row) => {
                      const key = versionRecord(row.sourceKey);
                      return (
                        <Space direction="vertical">
                          <span>{importSourceName(plan, key)}</span>
                          <details>
                            <summary>高级：对象原键</summary>
                            <code>{JSON.stringify(key)}</code>
                          </details>
                        </Space>
                      );
                    },
                  },
                  {
                    title: '处理',
                    render: (_value, row) =>
                      ACTION_NAMES[versionString(row.decision)] ?? versionString(row.decision),
                  },
                ]}
              />
            )}
            {plan.kind === 'import' && Boolean(versionRows(plan.data.bindings ?? []).length) && (
              <Table
                size="small"
                pagination={{ pageSize: 8 }}
                rowKey={(row) => JSON.stringify(row.source)}
                dataSource={versionRows(plan.data.bindings ?? [])}
                columns={[
                  {
                    title: '最终引用与映射',
                    render: (_, row) => (
                      <Space direction="vertical">
                        <span>
                          {importSourceName(plan, versionRecord(row.source))} →{' '}
                          {String(importTargetName(plan, versionRecord(row.target)))}
                        </span>
                        <details>
                          <summary>高级：绑定原键</summary>
                          <code>{JSON.stringify({ source: row.source, target: row.target })}</code>
                        </details>
                      </Space>
                    ),
                  },
                  {
                    title: '预检访问权限',
                    render: (_, row) => (row.requiredAccess === 'W' ? '写入' : '读取'),
                  },
                  {
                    title: '精确版本',
                    render: (_, row) =>
                      Object.entries(versionRecord(row.exactVersions ?? {}))
                        .map(([from, to]) => `${from} → ${String(to)}`)
                        .join('；') || '无固定版本引用',
                  },
                ]}
              />
            )}
            <p className="version-help">
              {plan.kind === 'import'
                ? '共享资源保持引用；本次不发布设计或修改业务数据库。'
                : versionString(plan.data.tagName) || versionString(plan.data.branch)}
            </p>
          </Space>
        )}
      </Modal>
      <Modal
        open={Boolean(diffFile)}
        title="Git 文件正文对比"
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
            <section aria-label="原提交正文" style={{ minWidth: 0 }}>
              <strong>{diffFile.oldPath}</strong>
              <pre className="version-file-text">{diffFile.oldText}</pre>
            </section>
            <section aria-label="新提交正文" style={{ minWidth: 0 }}>
              <strong>{diffFile.newPath}</strong>
              <pre className="version-file-text">{diffFile.newText}</pre>
            </section>
          </div>
        )}
      </Modal>
      <Modal
        open={Boolean(commit)}
        title="提交文件"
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
              value={filePath}
              placeholder="选择文件"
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
