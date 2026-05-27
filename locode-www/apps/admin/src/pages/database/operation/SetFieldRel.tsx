import { DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { Button, message, Select } from 'antd';
import { useRef, useState } from 'react';
import { metaApi, tableApi } from '@/api';
import { type FormRef, Form, Modal, Table } from '@/components';
import { metadataFieldRelationColumns } from '../columns';
import { setFieldRelItems } from '../form_items';
import type {
  DataListPayload,
  MetadataPayload,
  MetadataRecord,
  RelationSelectCellProps,
  SelectOption,
  SetFieldRelProps,
  OperationCellProps,
} from '../types';
import { syncRow } from '../utils';

export default function SetFieldRel({ parent, parentFields = [], row, onOk }: SetFieldRelProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<MetadataRecord>({});
  const [tableOptions, setTableOptions] = useState<SelectOption[]>([]);
  const [childFieldsOptions, setChildFieldsOptions] = useState<SelectOption[]>([]);
  const [referenceColumns, setReferenceColumns] = useState<MetadataRecord[]>([]);
  const parentFieldsOptions = parentFields
    .filter((item) => item.columnName !== undefined)
    .map((item) => ({
      value: String(item.columnName ?? ''),
      label: `${String(item.columnName ?? '')}（${String(item.fieldLabelName || item.columnName || '')}）`,
    }));

  const changeTable = async (value: unknown): Promise<void> => {
    const childTableId = String((value as Record<string, unknown>)?.childTableId ?? '');
    setChildFieldsOptions([]);
    const response = await metaApi.listField({ tableId: childTableId, pageSize: -1 });
    const payload = response?.data as DataListPayload | undefined;
    if (payload?.code === 0 && Array.isArray(payload.data?.objList)) {
      setChildFieldsOptions(
        payload.data.objList.map((item) => ({
          value: String(item.columnName ?? ''),
          label: `${String(item.columnName ?? '')}（${String(item.fieldLabelName || item.columnName || '')}）`,
        })),
      );
    }
  };

  const loadTables = async (): Promise<void> => {
    const response = await tableApi.list({
      databaseId: parent?.serviceId,
      pageSize: -1,
    });
    const payload = response?.data as DataListPayload | undefined;
    if (payload?.code === 0 && Array.isArray(payload.data?.objList)) {
      setTableOptions(
        payload.data.objList.map((item) => ({
          value: String(item.tableId ?? ''),
          label: String(item.tableName ?? ''),
          disabled: parent?.tableId === item.tableId,
        })),
      );
    }
  };

  const refreshReferenceColumns = (nextRow?: MetadataRecord): void => {
    setReferenceColumns((prev) => syncRow(prev, nextRow));
  };

  const addRow = (): void => {
    setReferenceColumns((prev) => [
      ...prev,
      { key: prev.length + 1, index: prev.length + 1, parentColumn: '', childColumn: '' },
    ]);
  };

  const removeRow = (nextRow?: MetadataRecord): void => {
    if (!nextRow) return;
    setReferenceColumns((prev) =>
      prev.filter(
        (item) => item !== nextRow && item.key !== nextRow.key && item.index !== nextRow.index,
      ),
    );
  };

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    if (!referenceColumns.length) {
      message.error('请至少配置一条字段映射');
      return false;
    }
    const hasInvalidRow = referenceColumns.some((item) => !item.parentColumn || !item.childColumn);
    if (hasInvalidRow) {
      message.error('字段映射存在未填写项');
      return false;
    }
    const duplicateKeys = new Set<string>();
    const hasDuplicate = referenceColumns.some((item) => {
      const key = `${String(item.parentColumn)}__${String(item.childColumn)}`;
      if (duplicateKeys.has(key)) return true;
      duplicateKeys.add(key);
      return false;
    });
    if (hasDuplicate) {
      message.error('字段映射存在重复项');
      return false;
    }

    const relationDetail = referenceColumns.reduce((result, item) => {
      result[String(item.parentColumn)] = item.childColumn;
      return result;
    }, {} as MetadataRecord);

    setLoading(true);
    const response = row
      ? await metaApi.setRel({ ...formData, relationDetail })
      : await metaApi.addRel({ ...formData, relationDetail });
    const payload = response?.data as MetadataPayload | undefined;
    setLoading(false);
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  const afterOpen = async (read: () => void): Promise<void> => {
    await loadTables();
    const nextData = {
      serviceId: parent?.serviceId,
      parentTableId: parent?.tableId,
      parentTable: parent?.tableName,
      referenceColumns: [],
      ...(row ?? {}),
    };
    const relationDetail = (row?.relationDetail ?? {}) as MetadataRecord;
    const relationColumns = Object.keys(relationDetail).map((key, index) => ({
      key: index + 1,
      index: index + 1,
      parentColumn: key,
      childColumn: relationDetail[key],
    }));
    setFormData(nextData);
    setReferenceColumns(relationColumns);
    if (row?.childTableId) {
      await changeTable(row.childTableId);
    }
    read();
  };

  const handleClose = (): void => {
  formRef.current?.reset();
  setChildFieldsOptions([]);
  setLoading(false);
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}引用关系`}
      width={1000}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      {row ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" size="small" className="green">
          新建
        </Button>
      )}
      <div className="metadata_relation_panel">
        <div className="left">
          <Form
            ref={formRef}
            items={setFieldRelItems({ tableOptions, changeTable })}
            data={formData}
            disabled={loading}
            labelCol={{ span: 6 }}
            onChange={setFormData}
          />
        </div>
        <div className="right">
          <div style={{ marginBottom: 10 }}>
            <Button className="green" size="small" onClick={addRow}>
              新增
            </Button>
          </div>
          <Table useOrder={false} columns={metadataFieldRelationColumns} data={referenceColumns}>
            <RelationSelectCell
              key="parentColumn"
              fieldKey="parentColumn"
              options={parentFieldsOptions}
              onRowsChange={refreshReferenceColumns}
            />
            <RelationSelectCell
              key="childColumn"
              fieldKey="childColumn"
              options={childFieldsOptions}
              onRowsChange={refreshReferenceColumns}
            />
            <RelationOperationCell key="action" onRemove={removeRow} />
          </Table>
        </div>
      </div>
    </Modal>
  );
}

function RelationSelectCell({
  row = {},
  value,
  fieldKey,
  options = [],
  onRowsChange,
}: RelationSelectCellProps) {
  return (
    <Select
      size="small"
      options={options}
      value={value as string}
      style={{ width: '100%' }}
      popupMatchSelectWidth={false}
      onChange={(nextValue) => {
        row[fieldKey] = nextValue;
        onRowsChange?.(row);
      }}
    />
  );
}

function RelationOperationCell({ row = {}, onRemove }: OperationCellProps) {
  return <DeleteOutlined className="red" onClick={() => onRemove?.(row)} />;
}
