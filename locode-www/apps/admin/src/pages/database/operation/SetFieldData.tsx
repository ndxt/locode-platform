import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useMemo, useRef, useState } from 'react';
import { metaDataApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setFieldDataItems } from '../form_items';
import type { MetadataPayload, MetadataRecord, SetFieldDataProps } from '../types';

export default function SetFieldData({ parent, fieldOptions = [], row, onOk }: SetFieldDataProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<MetadataRecord>({});
  const fieldItems = useMemo(
    () =>
      fieldOptions.map(({ columnName, fieldLabelName, fieldType }) => ({
        key: columnName,
        label: columnName,
        type: ['integer', 'long', 'float', 'double'].includes(String(fieldType))
          ? 'InputNumber'
          : 'Input',
        property: { size: 'small', placeholder: fieldLabelName || columnName },
      })),
    [fieldOptions],
  );

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    setLoading(true);
    const response = row ? await metaDataApi.set(formData) : await metaDataApi.add(formData);
    const payload = response?.data as MetadataPayload | undefined;
    setLoading(false);
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  const afterOpen = (read: () => void): void => {
    const { serviceId, tableId, tableName, tableLabelName } = parent ?? {};
    setFormData({
      serviceId,
      tableId,
      tableLabel: `${tableName ?? ''}（${tableLabelName ?? ''}）`,
      ...(row ?? {}),
    });
    read();
  };

  const handleClose = (): void => {
  formRef.current?.reset();
  setLoading(false);
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}字段数据`}
      width={600}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      {row ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" size="small" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        items={setFieldDataItems({ fieldItems })}
        data={formData}
        disabled={loading}
        labelCol={{ span: 8 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
