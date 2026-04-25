import { CheckOutlined, DeleteOutlined } from '@ant-design/icons';
import { message, Popconfirm, Tabs } from 'antd';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { metaApi } from '@/api';
import { type FormRef, Form, Table } from '@/components';
import { useStore } from '@/store';
import { metadataFieldInfoColumns, metadataFieldRelColumns } from '../columns';
import { updateTableItems } from '../form_items';
import type {
  AutoRuleCellProps,
  DataListPayload,
  MetaDataPanelProps,
  MetaDataPanelRef,
  MetadataColumn,
  MetadataPayload,
  MetadataRecord,
  UpdateTableOperationProps,
} from '../types';
import SetFieldInfo from './SetFieldInfo';
import SetFieldRel from './SetFieldRel';

function readList<T extends MetadataRecord>(payload?: DataListPayload<T>): T[] {
  if (payload?.code !== 0) return [];
  return payload.data?.objList ?? [];
}

const UpdateTable = forwardRef<MetaDataPanelRef, MetaDataPanelProps>(function UpdateTable(
  { loading = false, formData = {} },
  ref,
) {
  const formRef = useRef<FormRef>(null);
  const loadedFieldsRef = useRef<MetadataColumn[]>([]);
  const tableId = String(formData.tableId ?? '');
  const autoRuleDict = useStore((state) => state.dict.AUTO_RULE_TYPE);
  const autoRuleOptions = useMemo(
    () =>
      (autoRuleDict ?? []).map((item) => ({
        value: String(item.dataCode),
        label: item.dataValue,
      })),
    [autoRuleDict],
  );
  const [active, setActive] = useState('1');
  const [fieldList, setFieldList] = useState<MetadataColumn[]>([]);
  const [relList, setRelList] = useState<MetadataRecord[]>([]);
  const [, forceUpdate] = useState(0);

  const updateData = (data: Record<string, unknown>): void => {
    Object.assign(formData, data);
    forceUpdate((value) => value + 1);
  };

  const syncFieldList = (list: MetadataColumn[]): void => {
    loadedFieldsRef.current = list;
    setFieldList(list);
  };

  const loadFields = useCallback(async (): Promise<MetadataColumn[]> => {
    if (!tableId) {
      syncFieldList([]);
      return [];
    }

    const response = await metaApi.listField({ tableId, pageSize: -1 });
    const payload = response?.data as DataListPayload<MetadataColumn> | undefined;
    const list = readList(payload);
    syncFieldList(list);
    return list;
  }, [tableId]);

  const loadRelations = useCallback(async (): Promise<void> => {
    if (!tableId) {
      setRelList([]);
      return;
    }

    const response = await metaApi.listRel({ tableId, pageSize: -1 });
    const payload = response?.data as DataListPayload<MetadataRecord> | undefined;
    setRelList(readList(payload));
  }, [tableId]);

  const reload = useCallback(
    async (nextActive = active): Promise<void> => {
      if (nextActive === '1') {
        await loadFields();
        return;
      }

      if (!loadedFieldsRef.current.length) {
        await loadFields();
      }
      await loadRelations();
    },
    [active, loadFields, loadRelations],
  );

  const removeRel = async (row: MetadataRecord): Promise<void> => {
    const relationId = String(row.relationId ?? '');
    if (!relationId) return;

    const response = await metaApi.removeRel(relationId);
    const payload = response?.data as MetadataPayload | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload('2');
      return;
    }
    message.error(payload?.message || '删除失败');
  };

  useEffect(() => {
    void reload(active);
  }, [active, reload]);

  useImperativeHandle(ref, () => ({ Form: () => formRef.current?.form }), []);

  return (
    <div className="metadata_panel panel_div">
      <div className="left">
        <Form
          ref={formRef}
          items={updateTableItems}
          data={formData}
          disabled={loading}
          labelCol={{ span: 6 }}
          onChange={updateData}
        />
      </div>
      <div className="right">
        <Tabs
          activeKey={active}
          onChange={setActive}
          items={[
            { key: '1', label: '字段明细' },
            { key: '2', label: '关联关系' },
          ]}
        />
        {active === '1' ? (
          <div className="metadata_panel__table">
            <Table useOrder={false} columns={metadataFieldInfoColumns} data={fieldList}>
              <CheckCell key="mandatory" />
              <CheckCell key="primaryKey" />
              <AutoRuleCell key="autoCreateRule" options={autoRuleOptions} />
              <FieldInfoOperation key="operation" parent={formData} onReload={() => reload('1')} />
            </Table>
          </div>
        ) : (
          <>
            <div style={{ marginBottom: 10 }}>
              <SetFieldRel
                parent={formData}
                parentFields={fieldList}
                onOk={() => void reload('2')}
              />
            </div>
            <div className="metadata_panel__table">
              <Table useOrder={false} columns={metadataFieldRelColumns} data={relList}>
                <RelationDetailCell key="relationDetail" />
                <RelationOperation
                  key="operation"
                  parent={formData}
                  parentFields={fieldList}
                  onReload={() => reload('2')}
                  onRemove={removeRel}
                />
              </Table>
            </div>
          </>
        )}
      </div>
    </div>
  );
});

function CheckCell({ value }: { value?: unknown }) {
  return value ? <CheckOutlined className="mark_check" /> : null;
}

function AutoRuleCell({ value, options = [] }: AutoRuleCellProps) {
  return <>{options.find((item) => item.value === String(value ?? ''))?.label ?? ''}</>;
}

function FieldInfoOperation({ row = {}, parent, onReload }: UpdateTableOperationProps) {
  return <SetFieldInfo parent={parent} row={row} onOk={onReload} />;
}

function RelationDetailCell({ value }: { value?: unknown }) {
  return <>{value ? JSON.stringify(value) : ''}</>;
}

function RelationOperation({
  row = {},
  parent,
  parentFields,
  onReload,
  onRemove,
}: UpdateTableOperationProps) {
  return (
    <>
      <SetFieldRel parent={parent} parentFields={parentFields} row={row} onOk={onReload} />
      <Popconfirm
        title={`删除（${String(row.relationName ?? '')}）？`}
        placement="topRight"
        onConfirm={() => onRemove?.(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </>
  );
}

export default UpdateTable;
