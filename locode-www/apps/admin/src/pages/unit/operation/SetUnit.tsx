import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { orgApi } from '@/api';
import { type FormRef, type ModalRef, Form, Modal } from '@/components';
import { addUnitItems, setUnitItems } from '../form_items';
import type { SetUnitProps } from '../types';

export default function SetUnit({ topUnit, parent, row, onOk }: SetUnitProps) {
  const modalRef = useRef<ModalRef>(null);
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({
    topUnit,
    unitStatus: 'T',
  });

  const open = async (): Promise<void> => {
    if (row?.unitCode) {
      const response = await orgApi.getUnit({ topUnit, unitCode: String(row.unitCode) });
      const payload = response?.data as { code?: number; data?: Record<string, unknown> } | undefined;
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
    await modalRef.current?.open();
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values, topUnit };
      const response = row?.unitCode ? await orgApi.setUnit(payload) : await orgApi.addUnit(payload);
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

  return (
    <>
      {row ? (
        <span onClick={() => void open()} style={{ marginLeft: 8 }}>
          <EditOutlined className="blue" />
        </span>
      ) : (
        <Button className="green" onClick={() => void open()}>
          新建
        </Button>
      )}
      <Modal
        ref={modalRef}
        title={`${row ? '修改' : '新建'}机构`}
        width={600}
        submit={submit}
        close={async () => {
          setLoading(false);
          formRef.current?.reset();
        }}
      >
        <Form
          ref={formRef}
          className="inline_form"
          items={row ? setUnitItems(topUnit, String(row.unitCode ?? '')) : addUnitItems}
          data={formData}
          onChange={setFormData}
          disabled={loading}
          labelCol={{ span: 6 }}
        />
      </Modal>
    </>
  );
}

