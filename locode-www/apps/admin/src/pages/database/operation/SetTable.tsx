import { FileSyncOutlined } from '@ant-design/icons';
import { Button, Tooltip, message } from 'antd';
import { useRef, useState } from 'react';
import { tableApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setTableItems } from '../form_items';
import type { SetTableProps } from '../types';

export default function SetTable({ serviceId = '', row, onOk }: SetTableProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = row ? await tableApi.set(formData) : await tableApi.add(formData);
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
      title={`${row ? '重构' : '新建'}表`}
      wrapClassName="full-modal"
      after={async (read) => {
        if (row?.tableId) {
          const response = await tableApi.get(String(row.tableId));
          const payload = response?.data as
            | { code?: number; data?: Record<string, unknown> }
            | undefined;
          setFormData(payload?.code === 0 && payload.data ? payload.data : row);
        } else {
          setFormData({ serviceId, tableType: 'T' });
        }
        read();
      }}
      submit={submit}
      close={() => formRef.current?.reset()}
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
      <Form
        ref={formRef}
        items={setTableItems}
        data={formData}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
