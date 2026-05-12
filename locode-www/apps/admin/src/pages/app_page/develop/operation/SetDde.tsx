import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ddeApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { developDdeItems } from '../../form_items';
import type { SetDdeProps } from '../../types';

export default function SetDde({ row, onOk }: SetDdeProps) {
  const formRef = useRef<FormRef>(null);
  const [searchParams] = useSearchParams();
  const userInfo = useStore((state) => state.userInfo);
  const appInfo = useStore((state) => state.appInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const moduleId = searchParams.get('moduleId') || '';
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values };
      const response = row?.optApiId ? await ddeApi.set(payload) : await ddeApi.add(payload);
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
      topUnit,
      applicationId: appInfo.applicationId,
      appName: appInfo.appName,
      moduleId,
      taskType: 'G',
      logLevel: 3,
      asyncRun: false,
    };
    if (row?.optApiId) {
      const response = await ddeApi.get(String(row.optApiId));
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
      title={`${row?.optApiId ? '修改' : '新建'}接口`}
      width={600}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      {row?.optApiId ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        className="inline_form"
        items={developDdeItems.setDdeItems(appInfo, Boolean(row?.optApiId))}
        data={formData}
        disabled={loading}
        labelCol={{ span: 8 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
