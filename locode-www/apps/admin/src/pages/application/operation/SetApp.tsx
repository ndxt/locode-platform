import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { appApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { setAppItems } from '../form_items';
import type { SetAppProps } from '../types';

export default function SetApp({ onOk }: SetAppProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const beforeOpen = (): boolean => {
    setFormData({ topUnit });
    return true;
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const response = await appApi.add({ ...formData, ...values, topUnit });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('保存成功');
        onOk?.();
        return true;
      }
      message.error(payload?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title="新建应用"
      width={460}
      before={beforeOpen}
      submit={submit}
      close={() => {
        setLoading(false);
        formRef.current?.reset();
      }}
    >
      <Button key="trigger" className="green">
        新建
      </Button>
      <Form
        ref={formRef}
        items={setAppItems}
        data={formData}
        onChange={setFormData}
        disabled={loading}
        labelCol={{ span: 7 }}
      />
    </Modal>
  );
}
