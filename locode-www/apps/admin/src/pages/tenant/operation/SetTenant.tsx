import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { tenantApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setTenantItems } from '../form_items';
import type { SetTenantProps, TenantRow } from '../types';

export default function SetTenant({ onOk }: SetTenantProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<TenantRow>({});

  const uploadOk = (file: Record<string, unknown>): void => {
    setFormData((prev) => ({ ...prev, logoFileId: String(file.fileId ?? '') }));
  };

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await tenantApi.add(formData);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk();
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  const afterOpen = (read: () => void): void => {
    setFormData({});
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="新建租户"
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
        items={setTenantItems(uploadOk)}
        data={formData}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
