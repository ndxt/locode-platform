import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { tenantApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { transferTenantItems } from '../form_items';
import type { TransferTenantProps } from '../types';

export default function TransferTenant({ row, onOk }: TransferTenantProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const reloadUser = useStore((state) => state.reloadUser);
  const info = resolveUserInfo(userInfo);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await tenantApi.transfer(formData);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success(payload.message || '转让成功');
      await reloadUser();
      onOk();
      return true;
    }
    message.error(payload?.message || '转让失败');
    return false;
  };

  const afterOpen = (read: () => void): void => {
    setFormData({
      topUnit: row.topUnit,
      tenantName: row.tenantName,
      userName: info.userName,
    });
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="转让归属人"
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="trigger" className="orange">
        转让归属人
      </Button>
      <Form
        ref={formRef}
        items={transferTenantItems([String(info.userCode ?? '')])}
        data={formData}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
