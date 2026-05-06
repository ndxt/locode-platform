import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { tenantApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setQuotaItems } from '../form_items';
import type { SetQuotaProps, TenantRow } from '../types';

export default function SetQuota({ row, onOk }: SetQuotaProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<TenantRow>({});

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await tenantApi.config(formData);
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
    setFormData({ ...row });
    read();
  };

  const beforeOpen = (): boolean => {
    if (!row?.topUnit) {
      message.warning('请选择租户');
      return false;
    }
    return true;
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="设置资源配额"
      width={300}
      before={beforeOpen}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="trigger" className="orange">
        资源配额
      </Button>
      <Form
        ref={formRef}
        items={setQuotaItems}
        data={formData}
        labelCol={{ span: 9 }}
        onChange={setFormData}
      />
    </Modal>
  );
}

