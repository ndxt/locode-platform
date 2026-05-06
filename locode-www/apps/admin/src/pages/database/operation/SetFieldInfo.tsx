import { EditOutlined } from '@ant-design/icons';
import { Input, Select, Space, message } from 'antd';
import { useMemo, useRef, useState } from 'react';
import { metaApi } from '@/api';
import { type FormRef, DictSelect, Form, Modal } from '@/components';
import { setFieldInfoItems } from '../form_items';
import type {
  FieldInfoSlotProps,
  MetadataPayload,
  MetadataRecord,
  SetFieldInfoProps,
  TablesContentProps,
} from '../types';
import SetExpression from './SetExpression';

export default function SetFieldInfo({
  parent,
  row,
  useBatch = false,
  tables = [],
  onOk,
}: SetFieldInfoProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<MetadataRecord>({});
  const ruleParamsItems = useMemo(() => {
    const params = (formData.checkRuleParams ?? {}) as MetadataRecord;
    return Object.keys(params).map((key) => ({
      key,
      label: key,
      type: 'Input',
    }));
  }, [formData]);

  const onRuleChange = (_value: unknown, option: MetadataRecord = {}): void => {
    let ruleParamDesc = option.ruleParamDesc;
    if (typeof ruleParamDesc === 'string') {
      ruleParamDesc = JSON.parse(ruleParamDesc);
    }
    const checkRuleParams = Object.keys((ruleParamDesc ?? {}) as MetadataRecord).reduce(
      (result, key) => {
        result[key] = '';
        return result;
      },
      {} as MetadataRecord,
    );
    setFormData((prev) => ({ ...prev, checkRuleParams }));
  };

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const nextData = { ...formData };
    const checkRuleParams = (nextData.checkRuleParams ?? {}) as MetadataRecord;
    Object.keys(checkRuleParams).forEach((key) => {
      checkRuleParams[key] = nextData[key];
      delete nextData[key];
    });

    setLoading(true);
    const response = useBatch
      ? await metaApi.batchTableField({
          filter: {
            databaseId: nextData.serviceId,
            filterType: nextData.filterType,
            tableIds: nextData.tableIds,
          },
          props: nextData,
        })
      : await metaApi.setField(nextData);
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

  const afterOpen = (read: () => void): void => {
    const nextData: MetadataRecord = { serviceId: parent?.serviceId };
    if (useBatch) {
      Object.assign(nextData, {
        filterType: tables.length ? 'select' : 'database',
        tableIds: tables.map((item) => item.tableId),
      });
    }
    if (row) {
      Object.assign(nextData, row);
    }
    setFormData(nextData);
    read();
  };

  const handleClose = (): void => {
  formRef.current?.reset();
  setLoading(false);
  };

  return (
    <Modal
      title={`${useBatch ? '批量' : ''}修改表字段`}
      width={700}
      className="metadata_field_info_modal"
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      {useBatch ? (
        <div key="trigger" className="database_modal__menu_action">
          修改表字段
        </div>
      ) : (
        <EditOutlined key="trigger" className="blue" />
      )}
      <Form
        ref={formRef}
        className="inline_form"
        items={setFieldInfoItems({ useBatch, formData, onRuleChange, ruleParamsItems })}
        data={formData}
        disabled={loading}
        labelCol={{ span: 6 }}
        onChange={setFormData}
      >
        <TablesContent key="tables" useBatch={useBatch} tables={tables} />
        <AutoCreateRuleContent key="autoCreateRule" formData={formData} onChange={setFormData} />
        <AutoCreateParamContent key="autoCreateParam" formData={formData} onChange={setFormData} />
      </Form>
    </Modal>
  );
}

function TablesContent({ useBatch, tables = [] }: TablesContentProps) {
  if (!useBatch) return null;
  if (!tables.length) return <div>全部表</div>;

  return (
    <ul>
      {tables.map((item) => (
        <li key={String(item.tableId ?? item.tableName)}>
          {String(item.tableName ?? '')}（{String(item.tableLabelName ?? '')}）
        </li>
      ))}
    </ul>
  );
}

function AutoCreateRuleContent({ formData, onChange }: FieldInfoSlotProps) {
  return (
    <Space.Compact style={{ width: '100%' }}>
      <DictSelect
        catalogCode="AUTO_RULE_TYPE"
        value={formData.autoCreateRule}
        onChange={(value) => onChange({ ...formData, autoCreateRule: value, autoCreateParam: '' })}
      />
      <Select
        value={formData.autoCreateCondition}
        options={[
          { value: 'N', label: '空时生成' },
          { value: 'A', label: '总是生成' },
        ]}
        onChange={(value) => onChange({ ...formData, autoCreateCondition: value })}
      />
    </Space.Compact>
  );
}

function AutoCreateParamContent({ formData, onChange }: FieldInfoSlotProps) {
  if (formData.autoCreateRule === 'F') {
    return (
      <SetExpression
        value={String(formData.autoCreateParam ?? '')}
        onOk={(value) => onChange({ ...formData, autoCreateParam: value })}
      />
    );
  }

  return (
    <Input
      value={String(formData.autoCreateParam ?? '')}
      onChange={(event) => onChange({ ...formData, autoCreateParam: event.target.value })}
    />
  );
}
