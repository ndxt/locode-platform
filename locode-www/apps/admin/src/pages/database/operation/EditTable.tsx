import { EditOutlined } from '@ant-design/icons';
import { message } from 'antd';
import { useRef, useState } from 'react';
import { metaApi } from '@/api';
import { Modal } from '@/components';
import type { EditTableProps, MetaDataPanelRef } from '../types';
import UpdateTable from './UpdateTable';

export default function EditTable({ row, onOk }: EditTableProps) {
  const updateTableRef = useRef<MetaDataPanelRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    try {
      await updateTableRef.current?.Form?.()?.validateFields();
      setLoading(true);
      const response = await metaApi.setTable(formData);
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

  const afterOpen = async (read: () => void): Promise<void> => {
    const response = await metaApi.getTable(String(row.tableId ?? ''));
    const payload = response?.data as
      | { code?: number; data?: Record<string, unknown> }
      | undefined;
    setFormData(payload?.code === 0 && payload.data ? payload.data : row);
    read();
  };

  const handleClose = (): void => {
  updateTableRef.current?.Form?.()?.resetFields();
  setLoading(false);
  };

  return (
    <Modal
      title="编辑表"
      wrapClassName="full-modal"
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <EditOutlined key="trigger" className="blue" />
      <UpdateTable ref={updateTableRef} loading={loading} formData={formData} />
    </Modal>
  );
}
