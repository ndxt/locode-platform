import { message } from 'antd';
import { useRef, useState } from 'react';
import { metaApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { delTableFieldItems } from '../form_items';
import type { DelTableFieldProps, SelectedTablesProps } from '../types';

export default function DelTableField({ database, tables = [], onOk }: DelTableFieldProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await metaApi.batchRemoveField({
      filter: {
        databaseId: database.serviceId,
        filterType: tables.length ? 'select' : 'database',
        tableIds: tables.map((item) => item.tableId),
      },
      props: { columnName: formData.columnName },
    });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '删除失败');
    return false;
  };

  const afterOpen = (read: () => void): void => {
    setFormData({
      serviceId: database.serviceId,
      serviceName: database.serviceName,
      tables,
    });
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="批量删除表字段"
      width={500}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <div key="trigger" className="database_modal__menu_action">
        删除表字段
      </div>
      <Form
        ref={formRef}
        items={delTableFieldItems}
        data={formData}
        labelCol={{ span: 3 }}
        onChange={setFormData}
      >
        <SelectedTables key="tables" tables={tables} />
      </Form>
    </Modal>
  );
}

function SelectedTables({ tables }: SelectedTablesProps) {
  return tables.length ? (
    <ul className="database_modal__selected_tables">
      {tables.map((item) => (
        <li key={String(item.tableId ?? item.tableName)}>
          {String(item.tableName ?? '')}（{String(item.tableLabelName ?? '')}）
        </li>
      ))}
    </ul>
  ) : (
    <div>全部表</div>
  );
}
