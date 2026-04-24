import { CheckOutlined, DeleteOutlined } from '@ant-design/icons';
import { message, Popconfirm, Tabs } from 'antd';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { metaApi } from '@/api';
import { type FormRef, type TableChildProps, type TableRef, Form, Table } from '@/components';
import { useStore } from '@/store';
import { metadataFieldInfoColumns, metadataFieldRelColumns } from './columns';
import { updateTableItems } from './form_items';
import SetFieldInfo from './operation/SetFieldInfo';
import SetFieldRel from './operation/SetFieldRel';
import './style.less';
import type {
  AutoRuleCellProps,
  MetaDataPanelProps,
  MetaDataPanelRef,
  MetadataColumn,
  MetadataPayload,
  MetadataRecord,
  SelectOption,
  UpdateTableOperationProps,
} from './types';

const UpdateTable = forwardRef<MetaDataPanelRef, MetaDataPanelProps>(function UpdateTable(
  { loading = false, formData = {} },
  ref,
) {
  const formRef = useRef<FormRef>(null);
  const fieldRef = useRef<TableRef>(null);
  const relRef = useRef<TableRef>(null);
  const autoRuleOptions = useStore((state) =>
    (state.dict.AUTO_RULE_TYPE ?? []).map((item) => ({
      value: String(item.dataCode),
      label: item.dataValue,
    })),
  );
  const [active, setActive] = useState('1');
  const [fieldList, setFieldList] = useState<MetadataColumn[]>([]);
  const [, forceUpdate] = useState(0);

  const updateData = (data: Record<string, unknown>): void => {
    Object.assign(formData, data);
    forceUpdate((value) => value + 1);
  };

  const reload = async (nextActive = active): Promise<void> => {
    if (!formData.tableId) return;
    const params = { tableId: formData.tableId };
    if (nextActive === '1') {
      const rows = await fieldRef.current?.reload(params);
      setFieldList((rows ?? []) as MetadataColumn[]);
    } else {
      await relRef.current?.reload(params);
    }
  };

  const removeRel = async (row: MetadataRecord): Promise<void> => {
    const response = await metaApi.removeRel(String(row.relationId ?? ''));
    const payload = response?.data as MetadataPayload | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload('2');
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  useEffect(() => {
    void reload(active);
  }, [active, formData.tableId]);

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
          onChange={(key) => {
            setActive(key);
            void reload(key);
          }}
          items={[
            { key: '1', label: '字段明细' },
            { key: '2', label: '关联关系' },
          ]}
        />
        {active === '1' ? (
          <Table ref={fieldRef} query={metaApi.listField} columns={metadataFieldInfoColumns}>
            <CheckCell key="mandatory" />
            <CheckCell key="primaryKey" />
            <AutoRuleCell key="autoCreateRule" options={autoRuleOptions} />
            <FieldInfoOperation
              key="operation"
              parent={formData}
              onReload={() => void reload('1')}
            />
          </Table>
        ) : (
          <>
            <div style={{ marginBottom: 10 }}>
              <SetFieldRel
                parent={formData}
                parentFields={fieldList}
                onOk={() => void reload('2')}
              />
            </div>
            <Table ref={relRef} query={metaApi.listRel} columns={metadataFieldRelColumns}>
              <RelationDetailCell key="relationDetail" />
              <RelationOperation
                key="operation"
                parent={formData}
                parentFields={fieldList}
                onReload={() => void reload('2')}
                onRemove={removeRel}
              />
            </Table>
          </>
        )}
      </div>
    </div>
  );
});

function CheckCell({ value }: TableChildProps) {
  return value ? <CheckOutlined className="mark_check" /> : null;
}

function AutoRuleCell({ value, options = [] }: AutoRuleCellProps) {
  const item = options.find((option) => option.value === String(value ?? ''));
  return <>{item?.label ?? ''}</>;
}

function FieldInfoOperation({ row = {}, parent, onReload }: UpdateTableOperationProps) {
  return <SetFieldInfo parent={parent} row={row} onOk={onReload} />;
}

function RelationDetailCell({ value }: TableChildProps) {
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
        title={`删除（${String(row?.relationName ?? '')}）？`}
        placement="topRight"
        onConfirm={() => row && onRemove?.(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </>
  );
}

export default UpdateTable;
