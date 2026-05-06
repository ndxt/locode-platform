import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { pageApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { developPageItems } from '../../form_items';
import type { SetPageProps } from '../../types';

export default function SetPage({ row, onOk }: SetPageProps) {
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
      const response = row ? await pageApi.set(payload) : await pageApi.add(payload);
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
    };
    if (row?.pageId) {
      const response = await pageApi.get(String(row.pageId));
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
      title={`${row ? '修改' : '新建'}页面`}
      width={450}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      {row ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        items={developPageItems.setPageItems(appInfo)}
        data={formData}
        disabled={loading}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
