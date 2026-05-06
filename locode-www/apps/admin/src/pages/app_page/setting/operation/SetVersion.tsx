import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { versionApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { settingItems } from '../../form_items';
import type { SetVersionProps } from '../../types';

export default function SetVersion({ onOk }: SetVersionProps) {
  const formRef = useRef<FormRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const nextData = { ...formData, ...values };
      const versionType = String(nextData.versionType ?? 'D');
      const response =
        versionType === 'P'
          ? await versionApi.published(nextData)
          : versionType === 'G'
            ? await versionApi.pull(nextData)
            : await versionApi.draft(nextData);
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

  const afterOpen = (read: () => void): void => {
    setFormData({ ...appInfo, versionType: 'D' });
    read();
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title="新建版本"
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="trigger" className="green">
        新建
      </Button>
      <Form
        ref={formRef}
        items={settingItems.setVersionItems}
        data={formData}
        disabled={loading}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
