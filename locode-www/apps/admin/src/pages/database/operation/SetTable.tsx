import { FileSyncOutlined } from '@ant-design/icons';
import { Button, Tooltip, message } from 'antd';
import { useRef, useState } from 'react';
import { tableApi } from '@/api';
import { Modal } from '@/components';
import type { MetaDataPanelRef, SetTableProps, TableMetadataJson } from '../types';
import ResetTable from './ResetTable';

export default function SetTable({ serviceId = '', row, onOk }: SetTableProps) {
  const resetTableRef = useRef<MetaDataPanelRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    await resetTableRef.current?.Form?.()?.validateFields();
    const metadataJson = formData.metadataJson as TableMetadataJson | undefined;
    if (!Array.isArray(metadataJson?.columns) || !metadataJson.columns.length) {
      message.error('表字段不能为空');
      return false;
    }

    try {
      setLoading(true);
      const response = row ? await tableApi.set(formData) : await tableApi.add(formData);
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
    if (row?.tableId) {
      const response = await tableApi.get(String(row.tableId));
      const payload = response?.data as
        | { code?: number; data?: Record<string, unknown> }
        | undefined;
      setFormData(payload?.code === 0 && payload.data ? payload.data : row);
    } else {
      setFormData({ serviceId });
    }
    read();
  };

  const handleClose = (): void => {
  resetTableRef.current?.Form?.()?.resetFields();
  setLoading(false);
  };

  return (
    <Modal
      title={`${row ? '重构' : '新建'}表`}
      wrapClassName="full-modal"
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      {row ? (
        <Tooltip key="trigger" title="重构" placement="left">
          <FileSyncOutlined className="orange" />
        </Tooltip>
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <ResetTable ref={resetTableRef} loading={loading} formData={formData} />
    </Modal>
  );
}
