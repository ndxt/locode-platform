import { ExclamationCircleOutlined } from '@ant-design/icons';
import { Alert, Button, message } from 'antd';
import { useRef, useState } from 'react';
import { tenantApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { removeTenantItems } from '../form_items';
import type { RemoveTenantProps } from '../types';

export default function RemoveTenant({ row }: RemoveTenantProps) {
  const formRef = useRef<FormRef>(null);
  const reloadUser = useStore((state) => state.reloadUser);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await tenantApi.remove(formData);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success(payload.message || '注销成功');
      await reloadUser();
      return true;
    }
    message.error(payload?.message || '注销失败');
    return false;
  };

  const afterOpen = (read: () => void): void => {
    setFormData({ topUnit: row.topUnit, tenantNameConf: row.tenantName });
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="注销租户"
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="trigger" className="red">
        注销租户
      </Button>
      <Alert
        showIcon
        title="注销当前租户"
        description="一旦注销租户成功，就无法挽回，请确认是否进行注销操作？"
        type="error"
        icon={<ExclamationCircleOutlined />}
        style={{ marginBottom: 20 }}
      />
      <Form
        ref={formRef}
        items={removeTenantItems}
        data={formData}
        labelCol={{ span: 6 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
