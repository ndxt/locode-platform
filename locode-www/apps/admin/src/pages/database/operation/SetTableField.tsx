import { LoadingOutlined, TranslationOutlined } from '@ant-design/icons';
import { Input, message } from 'antd';
import { useRef, useState } from 'react';
import { metaApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { translate } from '@/utils';
import { setTableFieldItems } from '../form_items';
import type { SelectedTablesProps, SetTableFieldProps } from '../types';

export default function SetTableField({
  database,
  tables = [],
  useBatch = false,
  onOk,
}: SetTableFieldProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const [translateLoading, setTranslateLoading] = useState(false);

  const translateEn = async (): Promise<void> => {
    if (!formData.fieldLabelName) return;
    setTranslateLoading(true);
    const en = await translate(String(formData.fieldLabelName), topUnit);
    if (en) {
      setFormData((prev) => ({ ...prev, columnName: en }));
      formRef.current?.form.setFieldValue('columnName', en);
    }
    setTranslateLoading(false);
  };

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await metaApi.batchTableColumn({
      filter: {
        databaseId: database.serviceId,
        filterType: tables.length ? 'select' : 'database',
        tableIds: tables.map((item) => item.tableId),
      },
      props: formData,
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
      fieldType: 'S',
      tables,
    });
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title={`${useBatch ? '批量' : ''}新建表字段`}
      width={620}
      className="database_table_field_modal"
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <div key="trigger" className="database_modal__menu_action">
        新建表字段
      </div>
      <Form
        ref={formRef}
        className="inline_form"
        items={setTableFieldItems(useBatch)}
        data={formData}
        labelCol={{ span: 6 }}
        onChange={setFormData}
      >
        <SelectedTables key="tables" tables={tables} />
        <Input
          key="columnName"
          value={String(formData.columnName ?? '')}
          onChange={(event) => setFormData((prev) => ({ ...prev, columnName: event.target.value }))}
          suffix={
            translateLoading ? (
              <LoadingOutlined className="blue" />
            ) : (
              <TranslationOutlined
                className={formData.fieldLabelName ? 'blue' : 'blue ban'}
                onClick={() => void translateEn()}
              />
            )
          }
        />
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
