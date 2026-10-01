import type { DatabaseResourceSummary, DatabaseTablePublishPreview } from '../types';
import { useRef, useState } from 'react';
import { Alert, Button, Checkbox, Input, Modal, Table, Tabs, Tag, Tooltip } from 'antd';
import {
  CheckCheck,
  Download,
  ListChecks,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  executeTableOperation,
  reconcileTableOperationResults,
  type TableOperation,
  type TableOperationResult,
  type TableOperationRow,
  type TableOperationService,
} from '../table-operations';
import { RelationPublishPanel, type RelationPublishPanelProps } from './RelationPublishPanel';
import '../styles/table-operations.css';

export interface TableOperationPanelProps {
  operation: TableOperation;
  resourceName: string;
  initialRows: TableOperationRow[];
  initialTableKey?: string;
  viewKeys?: string[];
  selectedKeys?: string[];
  resources?: DatabaseResourceSummary[];
  relationPublish?: Omit<RelationPublishPanelProps, 'onClose' | 'onBusyChange'> | undefined;
  service: TableOperationService;
  onClose(): void;
}
const phaseLabels: Record<TableOperationResult['phase'], string> = {
  previewing: '预览中',
  ready: '待确认',
  running: '执行中',
  checking: '核对中',
  success: '成功',
  skipped: '跳过',
  failed: '失败',
  uncertain: '待核实',
};

export function TableOperationPanel({
  operation,
  resourceName,
  initialRows,
  initialTableKey,
  viewKeys,
  selectedKeys,
  resources,
  relationPublish,
  service,
  onClose,
}: TableOperationPanelProps) {
  const [rows, setRows] = useState(initialRows);
  const [selected, setSelected] = useState<string[]>(() =>
    initialRows
      .filter((r) => r.eligible && (!initialTableKey || r.key === initialTableKey))
      .map((r) => r.key),
  );
  const [scope, setScope] = useState(initialTableKey ? 'selected' : 'view');
  const [resourceId, setResourceId] = useState(
    resources?.[0]?.serviceId ?? initialRows.find((row) => row.resourceId)?.resourceId ?? '',
  );
  const groupRows = useRef(initialRows);
  const resourceOptions =
    resources ??
    [...new Set(initialRows.flatMap((row) => (row.resourceId ? [row.resourceId] : [])))].map(
      (serviceId) => ({ serviceId, serviceName: serviceId }),
    );
  const inScope = (row: TableOperationRow) =>
    scope === 'database'
      ? !resourceId || row.resourceId === resourceId
      : scope === 'view'
        ? (viewKeys ?? initialRows.map((item) => item.key)).includes(row.key)
        : initialTableKey
          ? row.key === initialTableKey
          : (selectedKeys ?? []).includes(row.key);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [relationBusy, setRelationBusy] = useState(false);
  const [activeTab, setActiveTab] = useState('tables');
  const dialogBusy = busy || relationBusy;
  const locked = useRef(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState<Record<string, TableOperationResult>>({});
  const [previews, setPreviews] = useState<Record<string, DatabaseTablePublishPreview> | null>(
    null,
  );
  const [syncConfirmed, setSyncConfirmed] = useState(false);
  const publish = operation === 'publish';
  const review = operation !== 'sync';
  const verb = publish ? '发布' : operation === 'revert' ? '撤销变更' : '反向工程';
  const uncertainKeys = new Set(
    Object.keys(results).filter((key) => results[key]?.phase === 'uncertain'),
  );
  const selectable = rows.filter(
    (row) => inScope(row) && row.eligible && !uncertainKeys.has(row.key),
  );
  const chosen = selectable.filter((row) => selected.includes(row.key));
  const failed = rows.filter((row) => row.eligible && results[row.key]?.phase === 'failed');
  const visible = rows.filter(
    (row) =>
      inScope(row) &&
      `${row.tableName} ${row.label}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const ready =
    chosen.length > 0 && chosen.every((row) => previews && Object.hasOwn(previews, row.key));
  const summary = Object.values(results);
  const report = (row: TableOperationRow, result: TableOperationResult) =>
    setResults((current) => ({ ...current, [row.key]: result }));
  const choose = (keys: string[]) => {
    setSelected(keys);
    setPreviews(null);
    setSyncConfirmed(false);
  };
  async function task(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      service.assertReady();
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function refresh() {
    await task(async () => {
      const fresh = await readRows();
      setRows(fresh);
      setResults((current) => reconcileTableOperationResults(current, fresh));
      setPreviews(null);
      setSyncConfirmed(false);
      setSelected((current) =>
        current.filter((key) => fresh.some((row) => row.key === key && row.eligible)),
      );
    });
  }
  async function readRows() {
    if (operation === 'sync' && scope === 'database') {
      if (!resourceId || !service.readDatabase) return [];
      return service.readDatabase(resourceId);
    }
    const fresh = await service.read();
    groupRows.current = fresh;
    return fresh;
  }
  async function changeScope(nextScope: string, nextResourceId = resourceId) {
    setScope(nextScope);
    setResourceId(nextResourceId);
    setSearch('');
    choose([]);
    if (operation !== 'sync' || nextScope !== 'database') {
      setRows(groupRows.current);
      choose(groupRows.current.filter((row) => row.eligible).map((row) => row.key));
      return;
    }
    setRows([]);
    await task(async () => {
      if (!nextResourceId || !service.readDatabase) return;
      const fresh = await service.readDatabase(nextResourceId);
      setRows(fresh);
      choose(fresh.filter((row) => row.eligible).map((row) => row.key));
    });
  }
  async function preview(scope = chosen) {
    await task(async () => {
      const sql: Record<string, DatabaseTablePublishPreview> = {};
      for (const row of scope) {
        report(row, { phase: 'previewing', message: '读取操作预览' });
        try {
          service.assertReady();
          sql[row.key] = await service.preview(row);
          report(row, {
            phase: 'ready',
            message: sql[row.key]!.sql.length
              ? `${sql[row.key]!.sql.length} 条 SQL`
              : publish
                ? '仅发布元数据，无需 DDL'
                : '恢复草稿，不执行 DDL',
          });
        } catch (cause) {
          report(row, {
            phase: 'failed',
            message: cause instanceof Error ? cause.message : String(cause),
          });
        }
      }
      setPreviews(sql);
      setSelected(scope.filter((row) => Object.hasOwn(sql, row.key)).map((row) => row.key));
    });
  }
  async function run() {
    const scope = [...chosen];
    if (!scope.length || (review ? !ready : !syncConfirmed)) return;
    await task(async () => {
      for (const row of scope) {
        const result = await executeTableOperation(
          service,
          operation,
          row,
          previews?.[row.key],
          (next) => report(row, next),
        );
        report(row, result);
        if (result.phase === 'failed' || result.phase === 'uncertain') break;
      }
      setPreviews(null);
      setSyncConfirmed(false);
      try {
        const fresh = await readRows();
        setRows(fresh);
        setResults((current) => reconcileTableOperationResults(current, fresh));
        setSelected((current) =>
          current.filter((key) => fresh.some((row) => row.key === key && row.eligible)),
        );
      } catch {
        setError('操作已结束，但列表刷新失败，请刷新状态核对。');
      }
    });
  }
  const tableContent = (
    <>
      <p className="er-table-operations__description">
        {resourceName} ·{' '}
        {scope === 'database' && operation === 'sync'
          ? '实时读取所选数据库的物理表，反向工程后关联到当前分组。'
          : '仅操作当前范围中选中的表。'}
      </p>
      {error && <Alert type="error" showIcon message={error} />}
      {!publish && (
        <Alert
          type="warning"
          showIcon
          message={
            operation === 'revert'
              ? '以正式元数据和完整基线恢复所选草稿，不执行 DDL。'
              : '以物理数据库为准更新元数据及正式基线，保留草稿正文。'
          }
          description={
            operation === 'revert'
              ? '缺少完整基线的表请先反向工程；新建草稿保留并跳过。'
              : scope === 'database'
                ? '已有表结构草稿保留；尚无草稿的表从正式元数据建立共享草稿。'
                : '物理表缺失时保留元数据，并标记为待重建。'
          }
        />
      )}
      {uncertainKeys.size > 0 && (
        <Alert
          type="warning"
          showIcon
          message="部分结果待核实，请刷新状态。核实前这些表不会自动重试，避免重复执行。"
        />
      )}
      <div className="er-table-operations__tools">
        <select
          aria-label="操作范围"
          value={scope}
          disabled={busy}
          onChange={(event) => void changeScope(event.target.value)}
        >
          <option value="view">当前分组全部表</option>
          <option value="selected">选中表</option>
          {(operation !== 'sync' || service.readDatabase) && (
            <option value="database">按数据库{operation === 'sync' ? '反向工程' : '操作'}</option>
          )}
        </select>
        {scope === 'database' && (
          <select
            aria-label="目标数据库"
            value={resourceId}
            disabled={busy}
            onChange={(event) => void changeScope('database', event.target.value)}
          >
            {resourceOptions.length === 0 && <option value="">暂无关联数据库</option>}
            {resourceOptions.map((resource) => (
              <option key={resource.serviceId} value={resource.serviceId}>
                {resource.serviceName}
              </option>
            ))}
          </select>
        )}
        <Input
          allowClear
          prefix={<Search size={15} />}
          aria-label="搜索批量操作表"
          placeholder="搜索表名或中文名"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Tooltip title="刷新状态">
          <Button
            aria-label="刷新状态"
            icon={<RefreshCw size={16} />}
            disabled={busy}
            onClick={() => void refresh()}
          />
        </Tooltip>
        <Tooltip title={`选择全部待${verb}表`}>
          <Button
            aria-label={`选择全部待${verb}表`}
            icon={<CheckCheck size={16} />}
            disabled={busy}
            onClick={() => choose(selectable.map((row) => row.key))}
          />
        </Tooltip>
        <Tooltip title="清空选择">
          <Button
            aria-label="清空选择"
            icon={<X size={16} />}
            disabled={busy}
            onClick={() => choose([])}
          />
        </Tooltip>
        {failed.length > 0 && (
          <Tooltip title="仅重试失败项：重新核对并确认">
            <Button
              icon={<RotateCcw size={16} />}
              disabled={busy}
              onClick={() => {
                choose(failed.map((row) => row.key));
                if (review) void preview(failed);
              }}
            >
              仅重试失败项（{failed.length}）
            </Button>
          </Tooltip>
        )}
      </div>
      <div className="er-table-operations__summary" aria-live="polite">
        成功 {summary.filter((r) => r.phase === 'success').length} · 跳过{' '}
        {summary.filter((r) => r.phase === 'skipped').length} · 失败{' '}
        {summary.filter((r) => r.phase === 'failed').length} · 待核实{' '}
        {summary.filter((r) => r.phase === 'uncertain').length}
      </div>
      <Table<TableOperationRow>
        size="small"
        rowKey="key"
        dataSource={visible}
        pagination={false}
        scroll={{ y: 320, x: 800 }}
        rowSelection={{
          selectedRowKeys: selected,
          onChange: (keys) => {
            const visibleKeys = new Set(visible.map((row) => row.key));
            choose([
              ...new Set([...selected.filter((key) => !visibleKeys.has(key)), ...keys.map(String)]),
            ]);
          },
          getCheckboxProps: (row) => ({
            disabled: busy || !row.eligible || uncertainKeys.has(row.key),
            'aria-label': `选择表 ${row.tableName}`,
          }),
        }}
        columns={[
          {
            title: '表',
            dataIndex: 'tableName',
            width: 240,
            render: (_, row) => (
              <div className="er-table-operations__name">
                <span title={row.tableName}>{row.tableName}</span>
                <small title={row.label}>{row.label}</small>
              </div>
            ),
          },
          {
            title: '数据库',
            dataIndex: 'resourceId',
            width: 160,
            render: (id) =>
              resourceOptions.find((resource) => resource.serviceId === id)?.serviceName ??
              id ??
              resourceName,
          },
          { title: '状态', dataIndex: 'status', width: 115 },
          {
            title: '操作说明',
            width: 235,
            render: (_, row) =>
              row.reason ||
              (publish
                ? '可发布草稿'
                : operation === 'revert'
                  ? '预览完整恢复范围'
                  : '更新元数据，保留草稿'),
          },
          {
            title: '本次结果',
            render: (_, row) => {
              const result = results[row.key];
              if (!result) return '—';
              return (
                <div className="er-table-operations__result">
                  <Tag
                    color={
                      result.phase === 'success'
                        ? 'success'
                        : result.phase === 'failed'
                          ? 'error'
                          : result.phase === 'uncertain'
                            ? 'warning'
                            : 'default'
                    }
                  >
                    {phaseLabels[result.phase]}
                  </Tag>
                  <details>
                    <summary title={result.message}>{result.message}</summary>
                    <div>{result.message}</div>
                  </details>
                </div>
              );
            },
          },
        ]}
      />
      {review && previews && (
        <div
          className="er-table-operations__sql"
          aria-label={publish ? '发布 SQL 预览' : '草稿恢复预览'}
        >
          <p>
            {publish
              ? '确认后逐表执行 SQL 并更新元数据；失败即停止后续表。'
              : '确认后逐表恢复草稿，不修改物理数据库。'}
          </p>
          {chosen
            .filter((row) => Object.hasOwn(previews, row.key))
            .map((row) => (
              <details key={row.key} open={chosen.length === 1}>
                <summary>
                  {row.tableName} · {previews[row.key]!.sql.length} 条 SQL
                </summary>
                <pre>
                  {previews[row.key]!.sql.join('\n\n') ||
                    (publish ? '仅发布元数据，无需执行 DDL。' : '仅恢复草稿，不执行 DDL。')}
                </pre>
                <details>
                  <summary>{publish ? '元数据 / 草稿覆盖预览' : '草稿覆盖预览'}</summary>
                  <pre>
                    {JSON.stringify(
                      {
                        before: previews[row.key]!.metadataBefore,
                        after: previews[row.key]!.metadataAfter,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              </details>
            ))}
        </div>
      )}
      {!review && (
        <Checkbox
          disabled={busy || !chosen.length}
          checked={syncConfirmed}
          onChange={(event) => setSyncConfirmed(event.target.checked)}
        >
          已了解：按物理结构更新元数据及正式基线，保留草稿正文
        </Checkbox>
      )}
    </>
  );
  return (
    <Modal
      open
      title={publish && relationPublish ? '发布' : `批量${verb}表`}
      width={1080}
      className="er-table-operations"
      onCancel={() => {
        if (!locked.current && !relationBusy) onClose();
      }}
      maskClosable={!dialogBusy}
      keyboard={!dialogBusy}
      closable={!dialogBusy}
      footer={
        activeTab === 'relations' ? null : (
          <div className="er-table-operations__footer">
            <span>
              已选 {chosen.length} / 可{verb} {selectable.length} 张表
            </span>
            <div>
              <Button aria-label="关闭批量操作" disabled={busy} onClick={onClose}>
                关闭
              </Button>
              {review && !ready ? (
                <Button
                  type="primary"
                  disabled={busy || !chosen.length}
                  loading={busy}
                  icon={<ListChecks size={16} />}
                  onClick={() => void preview()}
                >
                  预览变更（{chosen.length}）
                </Button>
              ) : (
                <Button
                  type="primary"
                  disabled={busy || !chosen.length || (!review && !syncConfirmed)}
                  loading={busy}
                  icon={publish ? <Upload size={16} /> : <Download size={16} />}
                  onClick={() => void run()}
                >
                  确认{verb}（{chosen.length}）
                </Button>
              )}
            </div>
          </div>
        )
      }
    >
      {publish && relationPublish ? (
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'tables',
              label: '发布表',
              children: tableContent,
              disabled: dialogBusy,
              forceRender: true,
            },
            {
              key: 'relations',
              label: '发布关联',
              disabled: dialogBusy,
              forceRender: true,
              children: (
                <RelationPublishPanel
                  {...relationPublish}
                  onClose={onClose}
                  onBusyChange={setRelationBusy}
                />
              ),
            },
          ]}
        />
      ) : (
        tableContent
      )}
    </Modal>
  );
}
