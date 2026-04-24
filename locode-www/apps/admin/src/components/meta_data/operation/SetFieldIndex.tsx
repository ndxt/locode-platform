import { DeleteOutlined } from '@ant-design/icons';
import { Button, Input, Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { DictSelect, Modal, Table } from '@/components';
import { metadataFieldIndexColumns } from '../columns';
import type {
  FieldCellProps,
  MetadataIndex,
  OperationCellProps,
  SetFieldIndexProps,
  SelectCellProps,
} from '../types';
import { ensureMetadataJson, normalizeIndexes, syncRow } from '../utils';

export default function SetFieldIndex({ formData }: SetFieldIndexProps) {
  const metaJson = ensureMetadataJson(formData);
  const [rows, setRows] = useState<MetadataIndex[]>(normalizeIndexes(metaJson.indexes));
  const fieldsOption = useMemo(
    () =>
      metaJson.columns
        .filter((item) => item.columnName !== undefined)
        .map((item) => ({
          value: String(item.columnName ?? ''),
          label: `${String(item.columnName ?? '')}（${String(item.fieldLabelName || item.columnName || '')}）`,
        })),
    [metaJson.columns],
  );

  const refresh = (row?: MetadataIndex): void => {
    metaJson.indexes = normalizeIndexes(syncRow(metaJson.indexes, row));
    setRows([...metaJson.indexes]);
  };

  const add = (): void => {
    metaJson.indexes.push({
      key: metaJson.indexes.length + 1,
      index: metaJson.indexes.length + 1,
      indexType: 'NORMAL',
    });
    refresh();
  };

  const remove = (row?: MetadataIndex): void => {
    if (!row) return;
    const index = metaJson.indexes.findIndex(
      (item) => item === row || item.key === row.key || item.index === row.index,
    );
    if (index > -1) {
      metaJson.indexes.splice(index, 1);
    }
    refresh();
  };

  useEffect(() => {
    refresh();
  }, [formData?.tableId]);

  return (
    <>
      <div style={{ marginBottom: 10 }}>
        <Button size="small" className="green" onClick={add}>
          新建
        </Button>
      </div>
      <Table id="set_field_index" useOrder={false} columns={metadataFieldIndexColumns} data={rows}>
        <IndexNameCell key="indexName" onRowsChange={refresh} />
        <IndexFieldsCell key="indexFields" options={fieldsOption} onRowsChange={refresh} />
        <IndexTypeCell key="indexType" onRowsChange={refresh} />
        <IndexCommentCell key="indexComment" onRowsChange={refresh} />
        <IndexOperationCell key="operation" onRemove={remove} />
      </Table>
    </>
  );
}

function IndexNameCell({ row = {}, onRowsChange }: FieldCellProps) {
  return (
    <Input
      size="small"
      value={String(row?.indexName ?? '')}
      onChange={(event) => {
        row.indexName = event.target.value;
        onRowsChange?.(row);
      }}
    />
  );
}

function IndexFieldsCell({ row = {}, options = [], onRowsChange }: SelectCellProps) {
  return (
    <Select
      size="small"
      showSearch
      options={options}
      value={row?.indexFields}
      style={{ width: '100%' }}
      popupMatchSelectWidth={false}
      onChange={(value) => {
        row.indexFields = value;
        onRowsChange?.(row);
      }}
    />
  );
}

function IndexTypeCell({ row = {}, onRowsChange }: FieldCellProps) {
  return (
    <DictSelect
      size="small"
      allowClear={false}
      catalogCode="INDEX_TYPE"
      value={row?.indexType}
      style={{ width: '100%' }}
      onChange={(value) => {
        row.indexType = value;
        onRowsChange?.(row);
      }}
    />
  );
}

function IndexCommentCell({ row = {}, onRowsChange }: FieldCellProps) {
  return (
    <Modal title="索引描述" width={400} footer={null}>
      <Input key="trigger" size="small" readOnly value={String(row?.indexComment ?? '')} />
      <Input.TextArea
        rows={5}
        value={String(row?.indexComment ?? '')}
        onChange={(event) => {
          row.indexComment = event.target.value;
          onRowsChange?.(row);
        }}
      />
    </Modal>
  );
}

function IndexOperationCell({ row = {}, onRemove }: OperationCellProps) {
  return <DeleteOutlined className="red" onClick={() => onRemove?.(row)} />;
}
