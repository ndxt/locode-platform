import { DeleteOutlined, EditOutlined, EyeOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Input, message, Space } from 'antd';
import { useRef, useState } from 'react';
import { ruleApi } from '@/api';
import { DictSelect, type FormRef, type ModalRef, Form, Modal } from '@/components';
import { isSystemUser, resolveUserInfo, useStore } from '@/store';
import { addRuleItems, setRuleItems } from '../form_items';
import type { RuleParamRow, RuleParamsProps, RuleRow, SetRuleProps } from '../types';
import SetExpression from './SetExpression';

function normalizeParams(ruleParamDesc: RuleRow['ruleParamDesc']): RuleParamRow[] {
  if (!ruleParamDesc) return [];

  let source: Record<string, { name?: string; type?: string }> = {};
  try {
    source =
      typeof ruleParamDesc === 'string'
        ? (JSON.parse(ruleParamDesc || '{}') as Record<string, { name?: string; type?: string }>)
        : ruleParamDesc;
  } catch {
    source = {};
  }

  return Object.entries(source).map(([key, value]) => ({
    key,
    name: value?.name ?? '',
    type: value?.type ?? '',
  }));
}

function buildParamDesc(params: RuleParamRow[]): Record<string, { name?: string; type?: string }> {
  return params.reduce<Record<string, { name?: string; type?: string }>>((result, item, index) => {
    const key = item.key || `param${index + 1}`;
    result[key] = {
      name: item.name ?? '',
      type: item.type ?? '',
    };
    return result;
  }, {});
}

export default function SetRule({ row, readonly = false, onOk }: SetRuleProps) {
  const modalRef = useRef<ModalRef>(null);
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSystem = isSystemUser(info);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<RuleRow>({ paramsTemp: [], ruleFormula: '' });

  const titleText = readonly ? '查看校验规则' : row ? '修改校验规则' : '新建校验规则';

  const afterOpen = async (read: () => void): Promise<void> => {
    if (!row?.ruleId) {
      setFormData({ paramsTemp: [], ruleFormula: '', topUnit });
      read();
      return;
    }

    const response = await ruleApi.get(row.ruleId);
    const payload = response?.data as { code?: number; data?: RuleRow } | undefined;
    if (payload?.code === 0 && payload.data) {
      setFormData({
        ...payload.data,
        paramsTemp: normalizeParams(payload.data.ruleParamDesc),
      });
    }
    read();
  };

  const addParam = (): void => {
    setFormData((prev) => {
      const paramsTemp = prev.paramsTemp ?? [];
      return {
        ...prev,
        paramsTemp: [
          ...paramsTemp,
          {
            key: `param${paramsTemp.length + 1}`,
            name: '',
            type: '',
          },
        ],
      };
    });
  };

  const setParam = (index: number, patch: Partial<RuleParamRow>): void => {
    setFormData((prev) => {
      const paramsTemp = [...(prev.paramsTemp ?? [])];
      paramsTemp[index] = { key: `param${index + 1}`, ...(paramsTemp[index] ?? {}), ...patch };
      return { ...prev, paramsTemp };
    });
  };

  const removeParam = (index: number): void => {
    setFormData((prev) => ({
      ...prev,
      paramsTemp: (prev.paramsTemp ?? []).filter((_, currentIndex) => currentIndex !== index),
    }));
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const paramsTemp = formData.paramsTemp ?? [];
      const payload = {
        ...formData,
        ...values,
        topUnit,
        ruleParamSum: paramsTemp.length,
        ruleParamDesc: paramsTemp.length ? buildParamDesc(paramsTemp) : undefined,
      };
      delete payload.paramsTemp;

      const response = row ? await ruleApi.set(payload) : await ruleApi.add(payload);
      const result = response?.data as
        | { code?: number; data?: RuleRow; message?: string }
        | undefined;
      if (result?.code === 0) {
        message.success('保存成功');
        onOk?.((result.data ?? payload) as RuleRow);
        return true;
      }
      message.error(result?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const trigger = readonly ? (
    <span key="trigger">
      <EyeOutlined className="blue" />
    </span>
  ) : row ? (
    <span key="trigger">
      <EditOutlined className="blue" />
    </span>
  ) : (
    <Button key="trigger" className="green">
      新建
    </Button>
  );

  const handleClose = (): void => {
  formRef.current?.reset();
  setFormData({ paramsTemp: [], ruleFormula: '' });
  setLoading(false);
  };

  return (
    <Modal
      title={titleText}
      width={680}
      ref={modalRef}
      footer={
        readonly ? <Button onClick={() => void modalRef.current?.cancel()}>关闭</Button> : undefined
      }
      after={afterOpen}
      close={handleClose}
      {...(readonly ? {} : { submit })}
    >
      {trigger}
      <Form
        ref={formRef}
        className="inline_form"
        items={row || readonly ? setRuleItems({ readonly }) : addRuleItems({ isSystem, readonly })}
        data={formData}
        disabled={loading || readonly}
        labelCol={{ span: 8 }}
        onChange={setFormData}
      >
        <RuleParams
          key="paramsTempSlot"
          params={formData.paramsTemp ?? []}
          readonly={readonly}
          onAdd={addParam}
          onChange={setParam}
          onRemove={removeParam}
        />
        {!readonly ? (
          <SetExpression
            key="ruleFormula"
            value={String(formData.ruleFormula ?? '')}
            params={formData.paramsTemp ?? []}
            onChange={(value) => {
              setFormData((prev) => ({ ...prev, ruleFormula: value }));
              formRef.current?.form.setFieldValue('ruleFormula', value);
              void formRef.current?.form.validateFields(['ruleFormula']);
            }}
          />
        ) : null}
      </Form>
    </Modal>
  );
}

function RuleParams({ params, readonly = false, onAdd, onChange, onRemove }: RuleParamsProps) {
  return (
    <div className="rule_params">
      <div className="rule_params__title">
        <span>参数{!params.length ? '（暂无）' : ''}</span>
        {!readonly ? <PlusOutlined className="green" onClick={onAdd} /> : null}
      </div>
      {params.map((item, index) => (
        <Space key={`${item.key}-${index}`} className="rule_params__row" align="center">
          <Space.Compact className="rule_params__input">
            <Button size="small" disabled>
              名称
            </Button>
            <Input
              size="small"
              value={item.name}
              disabled={readonly}
              onChange={(event) => onChange(index, { name: event.target.value })}
            />
          </Space.Compact>
          <DictSelect
            catalogCode="fieldType"
            size="small"
            value={item.type ?? null}
            readonly={readonly}
            placeholder="类型"
            style={{ width: 173 }}
            onChange={(type) => onChange(index, { type: type ?? '' })}
          />
          {!readonly ? <DeleteOutlined className="red" onClick={() => onRemove(index)} /> : null}
        </Space>
      ))}
    </div>
  );
}
