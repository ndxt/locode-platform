import { message } from 'antd';
import { useRef, useState } from 'react';
import { metaApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setTableAttrItems } from '../form_items';
import type { SelectedTablesProps, SetTableAttrProps } from '../types';

export default function SetTableAttr({ database, tables = [], onOk }: SetTableAttrProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    const values = (await formRef.current?.validate()) ?? {};
    const deleteTagField = values.deleteTagField ?? formData.deleteTagField;
    const checkVersionField = values.checkVersionField ?? formData.checkVersionField;
    if (!deleteTagField && !checkVersionField) {
      message.error('请至少输入一项');
      return false;
    }

    const response = await metaApi.batchTableAttr({
      filter: {
        databaseId: database.serviceId,
        filterType: tables.length ? 'select' : 'database',
        tableIds: tables.map((item) => item.tableId),
      },
      props: { deleteTagField, checkVersionField },
    });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '保存失败');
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
      title="批量修改表属性"
      width={500}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <div key="trigger" className="database_modal__menu_action">
        修改表属性
      </div>
      <Form
        ref={formRef}
        items={setTableAttrItems}
        data={formData}
        labelCol={{ span: 6 }}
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
