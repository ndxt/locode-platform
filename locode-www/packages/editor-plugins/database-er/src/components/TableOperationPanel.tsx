import { useRef, useState } from 'react';
import { Alert, Button, Checkbox, Input, Modal, Table, Tag, Tooltip } from 'antd';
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
import '../styles/table-operations.css';

export interface TableOperationPanelProps {
  operation: TableOperation;
  resourceName: string;
  initialRows: TableOperationRow[];
  initialTableKey?: string;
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
  service,
  onClose,
}: TableOperationPanelProps) {
  const [rows, setRows] = useState(initialRows);
  const [selected, setSelected] = useState<string[]>(() =>
    initialRows
      .filter((r) => r.eligible && (!initialTableKey || r.key === initialTableKey))
      .map((r) => r.key),
  );
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState<Record<string, TableOperationResult>>({});
  const [previews, setPreviews] = useState<Record<string, string[]> | null>(null);
  const [syncConfirmed, setSyncConfirmed] = useState(false);
  const publish = operation === 'publish';
  const verb = publish ? '发布' : '同步';
  const uncertainKeys = new Set(
    Object.keys(results).filter((key) => results[key]?.phase === 'uncertain'),
  );
  const selectable = rows.filter((row) => row.eligible && !uncertainKeys.has(row.key));
  const chosen = selectable.filter((row) => selected.includes(row.key));
  const failed = rows.filter((row) => row.eligible && results[row.key]?.phase === 'failed');
  const visible = rows.filter((row) =>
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
      const fresh = await service.read();
      setRows(fresh);
      setResults((current) => reconcileTableOperationResults(current, fresh, operation));
      setPreviews(null);
      setSyncConfirmed(false);
      setSelected((current) =>
        current.filter((key) => fresh.some((row) => row.key === key && row.eligible)),
      );
    });
  }
  async function preview(scope = chosen) {
    await task(async () => {
      const sql: Record<string, string[]> = {};
      for (const row of scope) {
        report(row, { phase: 'previewing', message: '读取发布 SQL' });
        try {
          service.assertReady();
          sql[row.key] = await service.preview(row);
          report(row, {
            phase: 'ready',
            message: sql[row.key]!.length
              ? `${sql[row.key]!.length} 条 SQL`
              : '仅发布元数据，无需 DDL',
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
    if (!scope.length || (publish ? !ready : !syncConfirmed)) return;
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
      }
      setPreviews(null);
      setSyncConfirmed(false);
      try {
        const fresh = await service.read();
        setRows(fresh);
        setResults((current) => reconcileTableOperationResults(current, fresh, operation));
        setSelected((current) =>
          current.filter((key) => fresh.some((row) => row.key === key && row.eligible)),
        );
      } catch {
        setError('操作已结束，但列表刷新失败，请刷新状态核对。');
      }
    });
  }
  return (
    <Modal
      open
      title={`批量${verb}表`}
      width={1080}
      className="er-table-operations"
      onCancel={() => {
        if (!locked.current) onClose();
      }}
      maskClosable={!busy}
      keyboard={!busy}
      closable={!busy}
      footer={
        <div className="er-table-operations__footer">
          <span>
            已选 {chosen.length} / 可{verb} {selectable.length} 张表
          </span>
          <div>
            <Button aria-label="关闭批量操作" disabled={busy} onClick={onClose}>
              关闭
            </Button>
            {publish && !ready ? (
              <Button
                type="primary"
                disabled={busy || !chosen.length}
                loading={busy}
                icon={<ListChecks size={16} />}
                onClick={() => void preview()}
              >
                预览 SQL（{chosen.length}）
              </Button>
            ) : (
              <Button
                type="primary"
                disabled={busy || !chosen.length || (!publish && !syncConfirmed)}
                loading={busy}
                icon={publish ? <Upload size={16} /> : <Download size={16} />}
                onClick={() => void run()}
              >
                确认{verb}（{chosen.length}）
              </Button>
            )}
          </div>
        </div>
      }
    >
      <p className="er-table-operations__description">
        {resourceName} · 范围为当前数据库全部表，画布分组和搜索不影响此列表。
      </p>
      {error && <Alert type="error" showIcon message={error} />}
      {!publish && (
        <Alert
          type="warning"
          showIcon
          message="以物理数据库为准，覆盖所选表的元数据和表结构草稿。"
          description={`所选表中有 ${chosen.filter((row) => row.pendingDraft).length} 张存在未发布草稿；这些草稿会被物理表结构替换。`}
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
                if (publish) void preview(failed);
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
          { title: '状态', dataIndex: 'status', width: 115 },
          {
            title: '操作说明',
            width: 235,
            render: (_, row) =>
              row.reason ||
              (publish ? '可发布草稿' : row.pendingDraft ? '覆盖未发布草稿' : '可同步物理结构'),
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
      {publish && previews && (
        <div className="er-table-operations__sql" aria-label="发布 SQL 预览">
          <p>确认后将逐表执行以下 SQL；没有 SQL 的表仍会发布元数据配置。</p>
          {chosen
            .filter((row) => Object.hasOwn(previews, row.key))
            .map((row) => (
              <details key={row.key} open={chosen.length === 1}>
                <summary>
                  {row.tableName} · {previews[row.key]!.length} 条 SQL
                </summary>
                <pre>{previews[row.key]!.join('\n\n') || '仅发布元数据，无需执行 DDL。'}</pre>
              </details>
            ))}
        </div>
      )}
      {!publish && (
        <Checkbox
          disabled={busy || !chosen.length}
          checked={syncConfirmed}
          onChange={(event) => setSyncConfirmed(event.target.checked)}
        >
          已了解：按物理表结构同步，并覆盖所选表的未发布草稿
        </Checkbox>
      )}
    </Modal>
  );
}
