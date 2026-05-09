import { PlusOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { tenantApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setTenantItems } from '../form_items';
import type { SetTenantProps, TenantRow } from '../types';

export default function SetTenant({ row, onOk }: SetTenantProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<TenantRow>({});
  const isEdit = !!row?.topUnit;

  const uploadOk = (file: Record<string, unknown>): void => {
    setFormData((prev) => ({ ...prev, logoFileId: String(file.fileId ?? '') }));
  };

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const submitData = isEdit ? { ...formData, topUnit: row!.topUnit } : formData;
    const response = isEdit
      ? await tenantApi.update(submitData)
      : await tenantApi.add(submitData);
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
    if (isEdit) {
      setFormData({ ...row });
    } else {
      setFormData({});
    }
    read();
  };

  const beforeOpen = (): boolean => {
    if (isEdit && !row?.topUnit) {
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
      title={isEdit ? '修改租户' : '新建租户'}
      width={400}
      {...(isEdit ? { before: beforeOpen } : {})}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="trigger" className={isEdit ? 'blue' : 'green'}>
        {isEdit ? '修改' : <PlusOutlined />}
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
