import { SendOutlined } from '@ant-design/icons';
import { Input, Tooltip, message } from 'antd';
import { useState } from 'react';
import { tableApi } from '@/api';
import { Modal } from '@/components';
import type { PublishTableProps } from '../types';

export default function PublishTable({ database, row, onOk }: PublishTableProps) {
  const [sql, setSql] = useState('');

  const submit = async (): Promise<boolean> => {
    const response = await tableApi.publish({ tableId: row.tableId });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('发布成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '发布失败');
    return false;
  };

  const afterOpen = async (read: () => void): Promise<void> => {
    const response = await tableApi.sql({
      tableId: row.tableId,
      dbtype: database.serviceType,
    });
    const payload = response?.data as { code?: number; data?: string } | undefined;
    setSql(payload?.code === 0 ? (payload.data ?? '') : '');
    read();
  };

  return (
    <Modal
      title={`发布表 ${String(row.tableName ?? '')}（${String(row.tableLabelName ?? '')}）`}
      width={800}
      after={afterOpen}
      submit={submit}
    >
      <Tooltip key="trigger" title="发布" placement="right">
        <SendOutlined className="orange" />
      </Tooltip>
      <Input.TextArea
        value={sql}
        autoSize={{ maxRows: 30 }}
        onChange={(event) => setSql(event.target.value)}
      />
    </Modal>
  );
}
