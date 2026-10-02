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
import './version-style.css';

type Plan = {
  kind: 'snapshot' | 'release' | 'import' | 'export';
  data: VersionRecord;
  updateKeys?: VersionRecord[];
  confirmedUpdateKeys?: VersionRecord[];
  replan?: (keys: VersionRecord[]) => Promise<VersionRecord>;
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
};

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
  const [bindings, setBindings] = React.useState<Record<string, string>>({});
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
        const selectedBindings = versionRows(source.objects ?? [])
          .filter((row) => bindings[JSON.stringify(row.objectKey)])
          .map((row) => {
            const object = versionRecord(row.objectKey);
            const native = versionRecord(row.sourceKey);
            const field = Object.keys(native)[0]!;
            return { source: object, target: { [field]: bindings[JSON.stringify(row.objectKey)] } };
          });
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
        onPlan({ kind: 'import', data, updateKeys: versionImportUpdateKeys(source, data), replan });
      }
    });
  const resourceRows = source
    ? versionRows(source.objects ?? []).filter((row) =>
        ['module', 'service', 'catalog', 'rule', 'formula', 'table', 'relation'].includes(
          versionString(versionRecord(row.objectKey).kind),
        ),
      )
    : [];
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
                {resourceRows.length > 0 && (
                  <Table
                    size="small"
                    pagination={{ pageSize: 8 }}
                    dataSource={resourceRows}
                    rowKey={(row) => JSON.stringify(row.objectKey)}
                    columns={[
                      {
                        title: '来源对象',
                        render: (_, row) => {
                          const object = versionRecord(row.objectKey);
                          return `${versionString(object.kind)} / ${versionString(object.portableKey)}`;
                        },
                      },
                      {
                        title: '复用目标对象（可选）',
                        render: (_, row) => {
                          const object = versionRecord(row.objectKey);
                          const key = JSON.stringify(row.objectKey);
                          const options = versionRows(targets?.resources ?? [])
                            .filter((target) => target.kind === object.kind)
                            .map((target) => ({
                              label: versionString(target.name),
                              value: versionString(target.id),
                            }));
                          return (
                            <Select
                              allowClear
                              showSearch
                              optionFilterProp="label"
                              placeholder={
                                object.kind === 'module' ? '创建独立模块' : '使用来源引用，预检验证'
                              }
                              style={{ minWidth: 200 }}
                              value={bindings[key] ?? null}
                              options={options}
                              onChange={(value) =>
                                setBindings((previous) => {
                                  const next = { ...previous };
                                  if (value) next[key] = value;
                                  else delete next[key];
                                  return next;
                                })
                              }
                            />
                          );
                        },
                      },
                    ]}
                  />
                )}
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
  const [tab, setTab] = React.useState('git');
  const [status, setStatus] = React.useState<VersionRecord>();
  const [history, setHistory] = React.useState<VersionRecord[]>([]);
  const [releases, setReleases] = React.useState<VersionRecord[]>([]);
  const [plan, setPlan] = React.useState<Plan>();
  const [selectedUpdates, setSelectedUpdates] = React.useState<VersionRecord[]>([]);
  const [operation, setOperation] = React.useState<VersionRecord>();
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [label, setLabel] = React.useState('');
  const [note, setNote] = React.useState('');
  const [commit, setCommit] = React.useState<VersionRecord>();
  const [filePath, setFilePath] = React.useState<string>();
  const [fileText, setFileText] = React.useState('');
  const requestSequence = React.useRef(0);
  const fileRequestSequence = React.useRef(0);
  React.useEffect(() => {
    setSelectedUpdates([]);
  }, [plan?.data.planId]);
  const working = async (task: () => Promise<void>) => {
    const sequence = ++requestSequence.current;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (failure) {
      if (sequence === requestSequence.current)
        setError(failure instanceof Error ? failure.message : '操作失败');
    } finally {
      if (sequence === requestSequence.current) setBusy(false);
    }
  };
  const refresh = () =>
    working(async () => {
      const pending = await invoke(COMMANDS.pending);
      if (pending) setOperation(versionRecord(pending));
      if (tab === 'git') {
        const [state, commits] = await Promise.all([
          invoke(COMMANDS.status),
          invoke(COMMANDS.history),
        ]);
        setStatus(versionRecord(state));
        setHistory(versionRows(commits));
      } else if (tab === 'releases') setReleases(versionRows(await invoke(COMMANDS.releases)));
    });
  React.useEffect(() => {
    setStatus(undefined);
    setHistory([]);
    setReleases([]);
    setPlan(undefined);
    setOperation(undefined);
    setCommit(undefined);
    setFileText('');
    void refresh();
    return () => {
      requestSequence.current++;
      fileRequestSequence.current++;
    };
    // Commands and application identify one workbench session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId, invoke, tab]);
  const openPlan = (kind: 'snapshot' | 'release') =>
    working(async () => {
      const data = versionRecord(
        await invoke(
          kind === 'snapshot' ? COMMANDS.snapshotPlan : COMMANDS.releasePlan,
          kind === 'release' ? { versionLabel: label, note } : undefined,
        ),
      );
      setPlan({ kind, data });
    });
  const executePlan = () =>
    working(async () => {
      if (!plan || plan.data.canExecute === false) return;
      if (plan.kind === 'export') {
        await invoke(COMMANDS.download, { kind: 'export', id: plan.data.planId });
        setPlan(undefined);
        return;
      }
      const command =
        plan.kind === 'snapshot'
          ? COMMANDS.snapshot
          : plan.kind === 'release'
            ? COMMANDS.release
            : COMMANDS.import;
      const result = versionRecord(
        await invoke(command, { plan: plan.data, ...(plan.kind === 'snapshot' ? { note } : {}) }),
      );
      setOperation(result);
      setPlan(undefined);
    });
  const body = (
    <>
      {error && <Alert showIcon type="error" title={error} />}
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
              <Counts value={versionRecord(operation.result ?? {}).counts} />
            </Space>
            {Boolean(operation.error) && (
              <Alert type="warning" title={versionString(versionRecord(operation.error).detail)} />
            )}
            {operation.dbApplied === true && operation.state !== 'SUCCEEDED' && (
              <Alert
                type="info"
                showIcon
                title="数据库已提交。重试只补齐原操作回执；工作区刷新失败时请重新载入项目。"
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
                  void working(async () =>
                    setOperation(versionRecord(await invoke(COMMANDS.recover))),
                  )
                }
              >
                核对原操作
              </Button>
              {operation.canRetry === true && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void working(async () =>
                      setOperation(
                        versionRecord(
                          await invoke(COMMANDS.retry, { operationId: operation.operationId }),
                        ),
                      ),
                    )
                  }
                >
                  重试原操作
                </Button>
              )}
              {operation.state === 'SUCCEEDED' && (
                <Button
                  onClick={() =>
                    void working(async () => {
                      await invoke(COMMANDS.dismiss);
                      setOperation(undefined);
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
                          <Button
                            type="link"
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
                        ),
                      },
                    ]}
                  />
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
        <Button icon={<RefreshCw size={14} />} loading={busy} onClick={() => void refresh()}>
          刷新
        </Button>
      </header>
      {!appId ? <Empty description="请先选择项目" /> : <Spin spinning={busy}>{body}</Spin>}
      <Modal
        open={Boolean(plan)}
        title={
          plan?.kind === 'export'
            ? '导出包预览'
            : plan?.kind === 'import'
              ? '增量导入预览'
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
              : plan?.kind === 'release'
                ? '确认发布'
                : '确认保存'
        }
        onOk={() => void executePlan()}
        confirmLoading={busy}
        okButtonProps={{
          disabled:
            plan?.data.canExecute === false || (Boolean(operation) && plan?.kind !== 'export'),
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
                    更新 {versionString(key.kind)} / {versionString(key.portableKey)}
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
                      return `${versionString(key.kind)} / ${JSON.stringify(key.key)}`;
                    },
                  },
                  {
                    title: '处理',
                    render: (_value, row) =>
                      ACTION_NAMES[versionString(row.decision)] ?? versionString(row.decision),
                  },
                  { title: '映射', dataIndex: 'mappingMode' },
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
