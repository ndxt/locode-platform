import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { metaApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setRollbackItems } from '../form_items';
import type { SetRollbackProps } from '../types';

export default function SetRollback({ database, onOk }: SetRollbackProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<Record<string, unknown>>({
    tableMode: '1',
    tableType: 'T',
    tableNames: [],
  });
  const [tableOptions, setTableOptions] = useState<Array<Record<string, unknown>>>([]);
  const filteredTableOptions = tableOptions.filter(
    (item) => String(formData.tableType ?? '') === String(item.tableType ?? ''),
  );

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const databaseId = String(database.serviceId ?? '');
    const isAll = formData.tableMode === '1';
    const response = isAll
      ? await metaApi.syncDatabase(databaseId)
      : await metaApi.syncTables({
          databaseId,
          tableNames: Array.isArray(formData.tableNames) ? formData.tableNames.join(',') : '',
        });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('同步成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '同步失败');
    return false;
  };

  const afterOpen = async (read: () => void): Promise<void> => {
    setFormData({
      serviceId: database.serviceId,
      serviceName: database.serviceName,
      tableMode: '1',
      tableType: 'T',
      tableNames: [],
    });
    const response = await metaApi.queryTable(String(database.serviceId ?? ''));
    const payload = response?.data as
      | { code?: number; data?: Array<Record<string, unknown>> }
      | undefined;
    if (payload?.code === 0 && payload.data) {
      setTableOptions(
        payload.data.map((item) => ({
          ...item,
          value: item.tableName,
          label: `${String(item.tableName ?? '')}（${String(item.tableLabelName ?? '')}）`,
        })),
      );
    }
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="反向工程"
      width={600}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <Button key="trigger" className="orange" style={{ marginLeft: 5 }}>
        反向工程
      </Button>
      <Form
        ref={formRef}
        items={setRollbackItems(formData, filteredTableOptions)}
        data={formData}
        labelCol={{ span: 3 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
