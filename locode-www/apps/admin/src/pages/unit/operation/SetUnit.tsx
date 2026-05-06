import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useMemo, useRef, useState } from 'react';
import { orgApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { addUnitItems, setUnitItems } from '../form_items';
import type { SetUnitProps } from '../types';

export default function SetUnit({ topUnit, parent, row, onOk }: SetUnitProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({
    topUnit,
    unitStatus: 'T',
  });
  const unitCode = String(row?.unitCode ?? '');
  const formItems = useMemo(
    () => (unitCode ? setUnitItems(topUnit, unitCode) : addUnitItems),
    [topUnit, unitCode],
  );

  const beforeOpen = async (): Promise<boolean> => {
    if (row?.unitCode) {
      const response = await orgApi.getUnit({ topUnit, unitCode: String(row.unitCode) });
      const payload = response?.data as
        | { code?: number; data?: Record<string, unknown> }
        | undefined;
      if (payload?.code === 0 && payload.data) {
        setFormData({ ...payload.data, topUnit, unitStatus: payload.data.unitStatus ?? 'T' });
      }
    } else {
      setFormData({
        topUnit,
        unitStatus: 'T',
        parentUnit: parent?.unitCode,
        parentUnitName: parent?.unitName,
      });
    }
    return true;
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values, topUnit };
      const response = row?.unitCode
        ? await orgApi.setUnit(payload)
        : await orgApi.addUnit(payload);
      const result = response?.data as { code?: number; message?: string } | undefined;
      if (result?.code === 0) {
        message.success('保存成功');
        onOk?.();
        return true;
      }
      message.error(result?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleClose = async (): Promise<void> => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}机构`}
      width={600}
      before={beforeOpen}
      submit={submit}
      close={handleClose}
    >
      {row ? (
        <span key="trigger" style={{ marginLeft: 8 }}>
          <EditOutlined className="blue" />
        </span>
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        className="inline_form"
        items={formItems}
        data={formData}
        onChange={setFormData}
        disabled={loading}
        labelCol={{ span: 6 }}
      />
    </Modal>
  );
}
