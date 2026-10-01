import { useState } from 'react';
import { Alert, Checkbox, Input, InputNumber, Modal, Select, Table } from 'antd';
import { DATABASE_FIELD_TYPE_OPTIONS, getDatabaseFieldTypeSizing } from '@shenbi/schema';
import type { TableOperationRow } from '../table-operations';
import { normalizeDatabaseIdentifier } from '../table-identity';

export type TableBatchAction = 'tableProps' | 'columnProps' | 'addColumn' | 'deleteColumn';
export const tableBatchLabels: Record<TableBatchAction, string> = {
  tableProps: '更改表属性',
  columnProps: '更改字段属性',
  addColumn: '添加表字段',
  deleteColumn: '删除表字段',
};
const tableFields = [
  ['tableLabelName', '中文名'],
  ['tableComment', '说明'],
  ['accessType', '访问方式'],
  ['objectTitle', '标题字段'],
  ['deleteTagField', '软删除字段'],
  ['checkVersionField', '版本字段'],
  ['fulltextSearch', '全文检索'],
  ['writeOptLog', '操作日志'],
];
const columnFields = [
  ['fieldLabelName', '中文名'],
  ['columnComment', '说明'],
  ['mandatory', '非空'],
  ['lazyFetch', '延迟读取'],
  ['referenceType', '引用类型'],
  ['referenceData', '引用数据'],
  ['autoCreateRule', '自动生成规则'],
  ['autoCreateParam', '自动生成参数'],
];
export function TableBatchPatchPanel({
  action,
  rows,
  execute,
  onClose,
  onWritten,
}: {
  action: TableBatchAction;
  rows: TableOperationRow[];
  execute(input: {
    action: TableBatchAction;
    targets: TableOperationRow[];
    props: Record<string, unknown>;
  }): Promise<unknown>;
  onClose(): void;
  onWritten(): Promise<void>;
}) {
  const metadata = action === 'tableProps' || action === 'columnProps';
  const eligible = rows.filter((row) => (metadata ? row.metadataTableId : row.tableId));
  const [selected, setSelected] = useState(eligible.map((row) => row.key));
  const [property, setProperty] = useState(
    metadata ? (action === 'tableProps' ? 'tableLabelName' : 'fieldLabelName') : '',
  );
  const [value, setValue] = useState('');
  const [clear, setClear] = useState(false);
  const [columnName, setColumnName] = useState('');
  const [columnType, setColumnType] = useState('string');
  const [columnLength, setColumnLength] = useState<number | undefined>();
  const [columnScale, setColumnScale] = useState<number | undefined>();
  const sizing = getDatabaseFieldTypeSizing(columnType);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<unknown>();
  async function submit() {
    if (busy) return;
    const targets = eligible.filter((row) => selected.includes(row.key));
    if (!targets.length || targets.length > 100) {
      setError('每批请选择 1 至 100 张表');
      return;
    }
    if (action !== 'tableProps' && !columnName.trim()) {
      setError('请输入字段名');
      return;
    }
    if (metadata && !clear && !value) {
      setError('请输入新值，或明确勾选清空属性');
      return;
    }
    const props: Record<string, unknown> =
      action === 'tableProps' ? {} : { columnName: normalizeDatabaseIdentifier(columnName) };
    if (metadata) props[property] = clear ? null : value;
    if (action === 'addColumn') {
      props.fieldType = columnType;
      if (columnType === 'identity') props.primaryKey = true;
      const length = sizing.fixedLength ?? columnLength;
      const scale = sizing.fixedScale ?? columnScale;
      if (sizing.length || sizing.fixedLength !== undefined) {
        if (length !== undefined) props.maxLength = length;
      }
      if (sizing.scale || sizing.fixedScale !== undefined) {
        if (scale !== undefined) props.scale = scale;
      }
    }
    setBusy(true);
    setError('');
    try {
      const written = await execute({ action, targets, props });
      setResult(written);
      try {
        await onWritten();
      } catch (cause) {
        setError(`修改已成功，但刷新失败：${String(cause)}`);
      }
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      title={tableBatchLabels[action]}
      width={760}
      onCancel={() => {
        if (!busy) onClose();
      }}
      onOk={() => void submit()}
      okText="确认修改"
      confirmLoading={busy}
      okButtonProps={{ disabled: !!result || !selected.length }}
    >
      <Alert
        type="info"
        message={
          metadata
            ? '仅修改明确选择的正式元数据属性，其余属性保持原值。'
            : '仅修改草稿；同名字段添加不覆盖，缺失字段删除跳过。'
        }
      />
      {error && <Alert type="warning" message={error} />}
      {action !== 'tableProps' && (
        <Input
          aria-label="字段名"
          placeholder="字段名"
          value={columnName}
          onChange={(event) => setColumnName(event.target.value.toUpperCase())}
        />
      )}
      {action === 'addColumn' && (
        <>
          <Select<string>
            aria-label="字段类型"
            value={columnType}
            disabled={busy || !!result}
            options={DATABASE_FIELD_TYPE_OPTIONS}
            style={{ width: 180 }}
            onChange={(value) => {
              setColumnType(value);
              setColumnLength(undefined);
              setColumnScale(undefined);
            }}
          />
          <InputNumber
            aria-label="字段长度"
            placeholder="长度"
            min={1}
            precision={0}
            disabled={!sizing.length || busy || !!result}
            value={sizing.fixedLength ?? columnLength ?? null}
            onChange={(value) => setColumnLength(value ?? undefined)}
          />
          <InputNumber
            aria-label="字段小数位"
            placeholder="小数位"
            min={0}
            precision={0}
            disabled={!sizing.scale || busy || !!result}
            value={sizing.fixedScale ?? columnScale ?? null}
            onChange={(value) => setColumnScale(value ?? undefined)}
          />
        </>
      )}
      {metadata && (
        <>
          <Select
            aria-label="要修改的属性"
            value={property}
            onChange={setProperty}
            options={(action === 'tableProps' ? tableFields : columnFields).map(
              ([value, label]) => ({ value: value!, label: label! }),
            )}
            style={{ width: 180 }}
          />
          <Input
            aria-label="属性新值"
            disabled={clear}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="新值；布尔属性使用 true / false"
          />
          <Checkbox checked={clear} onChange={(event) => setClear(event.target.checked)}>
            清空此属性
          </Checkbox>
        </>
      )}
      <Table
        rowKey="key"
        size="small"
        dataSource={eligible}
        pagination={{ pageSize: 10 }}
        rowSelection={{
          selectedRowKeys: selected,
          preserveSelectedRowKeys: true,
          onChange: (keys) => setSelected(keys.map(String)),
          getCheckboxProps: () => ({ disabled: busy || !!result }),
        }}
        columns={[
          { title: '数据库', dataIndex: 'resourceId' },
          { title: '表', dataIndex: 'tableName' },
          { title: '说明', dataIndex: 'label' },
        ]}
      />
      {result !== undefined && <pre role="status">{JSON.stringify(result, null, 2)}</pre>}
    </Modal>
  );
}
