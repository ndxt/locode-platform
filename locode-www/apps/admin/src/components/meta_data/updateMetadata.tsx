import { DeleteOutlined } from '@ant-design/icons';
import { message, Popconfirm } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { metaDataApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { buildFieldOptions, buildMetadataDataColumns } from './columns';
import { updateMetadataItems } from './form_items';
import SetFieldData from './operation/SetFieldData';
import './style.less';
import type {
  MetaDataPanelProps,
  MetadataPayload,
  MetadataRecord,
  DataOperationCellProps,
  SelectOption,
} from './types';
import { ensureMetadataJson } from './utils';

export default function UpdateMetadata({
  loading = false,
  formData = {},
  onOk,
}: MetaDataPanelProps) {
  const tableRef = useRef<TableRef>(null);
  const [, forceUpdate] = useState(0);
  const metaJson = ensureMetadataJson(formData);
  const fieldOptions = useMemo(() => buildFieldOptions(metaJson.columns), [metaJson.columns]);
  const columns = useMemo(
    () => buildMetadataDataColumns(fieldOptions as SelectOption[], formData.fields ?? []),
    [fieldOptions, formData.fields],
  );

  const updateData = (data: Record<string, unknown>): void => {
    Object.assign(formData, data);
    forceUpdate((value) => value + 1);
  };

  const reload = async (): Promise<void> => {
    if (!formData.tableId) return;
    await tableRef.current?.reload({ tableId: formData.tableId });
    onOk?.();
  };

  const remove = async (row: MetadataRecord): Promise<void> => {
    const response = await metaDataApi.remove(String(row.dataId ?? ''));
    const payload = response?.data as MetadataPayload | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  useEffect(() => {
    void reload();
  }, [formData.tableId]);

  return (
    <div className="metadata_panel panel_div">
      <div className="left">
        <Form
          items={updateMetadataItems({ fieldOptions })}
          data={formData}
          disabled={loading}
          labelCol={{ span: 4 }}
          onChange={updateData}
        />
      </div>
      <div className="right">
        <div style={{ marginBottom: 10 }}>
          <SetFieldData
            parent={formData}
            fieldOptions={metaJson.columns}
            onOk={() => void reload()}
          />
        </div>
        <Table ref={tableRef} query={metaDataApi.list} columns={columns}>
          <DataOperationCell
            key="operation"
            parent={formData}
            fieldOptions={metaJson.columns}
            onReload={reload}
            onRemove={remove}
          />
        </Table>
      </div>
    </div>
  );
}

function DataOperationCell({
  row = {},
  parent,
  fieldOptions,
  onReload,
  onRemove,
}: DataOperationCellProps) {
  return (
    <>
      <SetFieldData parent={parent} fieldOptions={fieldOptions} row={row} onOk={onReload} />
      <Popconfirm title="删除？" placement="topRight" onConfirm={() => row && onRemove?.(row)}>
        <DeleteOutlined className="red" />
      </Popconfirm>
    </>
  );
}
