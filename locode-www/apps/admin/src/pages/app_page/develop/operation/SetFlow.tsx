import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { flowDefineApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { developFlowItems } from '../../form_items';
import type { SetFlowProps } from '../../types';

export default function SetFlow({ row, onOk }: SetFlowProps) {
  const formRef = useRef<FormRef>(null);
  const [searchParams] = useSearchParams();
  const appInfo = useStore((state) => state.appInfo);
  const moduleId = searchParams.get('moduleId') || '';
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values };
      const response = row?.flowCode
        ? await flowDefineApi.set(payload)
        : await flowDefineApi.add(payload);
      const result = response?.data as { code?: number; message?: string } | undefined;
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

  const afterOpen = async (read: () => void): Promise<void> => {
    const base = {
      applicationId: appInfo.applicationId,
      appName: appInfo.appName,
      moduleId,
    };
    if (row?.flowCode) {
      const response = await flowDefineApi.get(String(row.flowCode));
      const payload = response?.data as
        | { code?: number; data?: Record<string, unknown> }
        | undefined;
      setFormData(
        payload?.code === 0 && payload.data
          ? { ...base, ...payload.data }
          : { ...base, ...row },
      );
    } else {
      setFormData(base);
    }
    read();
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row?.flowCode ? '修改' : '新建'}流程`}
      width={450}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      {row?.flowCode ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        items={developFlowItems.setFlowItems(appInfo, Boolean(row?.flowCode))}
        data={formData}
        disabled={loading}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
