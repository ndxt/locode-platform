import { EditOutlined } from '@ant-design/icons';
import { message } from 'antd';
import { useRef, useState } from 'react';
import { metaApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { editTableItems } from '../form_items';
import type { EditTableProps } from '../types';

export default function EditTable({ row, onOk }: EditTableProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await metaApi.setTable(formData);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  return (
    <Modal
      title="编辑表"
      wrapClassName="full-modal"
      after={async (read) => {
        const response = await metaApi.getTable(String(row.tableId ?? ''));
        const payload = response?.data as
          | { code?: number; data?: Record<string, unknown> }
          | undefined;
        setFormData(payload?.code === 0 && payload.data ? payload.data : row);
        read();
      }}
      submit={submit}
      close={() => formRef.current?.reset()}
    >
      <EditOutlined key="trigger" className="blue" />
      <Form
        ref={formRef}
        items={editTableItems}
        data={formData}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
