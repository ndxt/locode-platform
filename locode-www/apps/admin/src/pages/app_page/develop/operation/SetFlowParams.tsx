import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { flowModuleApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { developFlowItems } from '../../form_items';
import type { FlowParamMode, FlowParamType, SetFlowParamsProps } from '../../types';

export default function SetFlowParams({ type, row, onOk }: SetFlowParamsProps) {
  const formRef = useRef<FormRef>(null);
  const [searchParams] = useSearchParams();
  const moduleId = searchParams.get('moduleId') || '';
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const mode = useMemo<Record<FlowParamType, FlowParamMode>>(
    () => ({
      variable: {
        title: '流程变量',
        labelCol: { span: 4 },
        items: developFlowItems.setFlowVariableItems,
        add: flowModuleApi.addVariable,
        set: flowModuleApi.setVariable,
      },
      stage: {
        title: '流程阶段',
        labelCol: { span: 6 },
        items: developFlowItems.setFlowStageItems,
        add: flowModuleApi.addStage,
        set: flowModuleApi.setStage,
      },
      role: {
        title: '办件角色',
        labelCol: { span: 5 },
        items: developFlowItems.setFlowRoleItems,
        add: flowModuleApi.addRole,
        set: flowModuleApi.setRole,
      },
      organize: {
        title: '组织角色',
        labelCol: { span: 4 },
        items: developFlowItems.setFlowOrganizeItems,
        add: flowModuleApi.addOrganize,
        set: flowModuleApi.setOrganize,
      },
    }),
    [],
  );
  const currentMode = mode[type];

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values };
      const response = row ? await currentMode.set(payload) : await currentMode.add(payload);
      const result = (response as { data?: { code?: number; message?: string } } | undefined)?.data;
      if (result?.code === 0) {
        message.success('保存成功');
        onOk();
        return true;
      }
      message.error(result?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const afterOpen = (read: () => void): void => {
    setFormData({ moduleId, ...(row ?? {}) });
    read();
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row ? '修改' : '新增'}${currentMode.title}`}
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      {row ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" size="small" className="green">
          新增
        </Button>
      )}
      <Form
        ref={formRef}
        items={currentMode.items}
        data={formData}
        disabled={loading}
        labelCol={currentMode.labelCol}
        onChange={setFormData}
      />
    </Modal>
  );
}
