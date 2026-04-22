import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { orgApi } from '@/api';
import { type FormRef, type ModalRef, Form, Modal } from '@/components';
import { addUnitUserItems, setUnitUserItems } from '../form_items';
import type { SetUnitUserProps } from '../types';

export default function SetUnitUser({
  topUnit,
  unit,
  row,
  disabledUserCodes = [],
  onOk,
}: SetUnitUserProps) {
  const modalRef = useRef<ModalRef>(null);
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({
    topUnit,
    unitCode: unit?.unitCode,
    unitName: unit?.unitName,
  });

  const open = async (): Promise<void> => {
    if (row?.userUnitId) {
      setFormData({
        ...row,
        topUnit,
        unitCode: unit?.unitCode,
        unitName: unit?.unitName,
      });
    } else {
      setFormData({
        topUnit,
        unitCode: unit?.unitCode,
        unitName: unit?.unitName,
        userOrder: 1,
      });
    }
    await modalRef.current?.open();
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = {
        ...formData,
        ...values,
        topUnit,
        unitCode: unit?.unitCode,
      };
      const response = row?.userUnitId ? await orgApi.setUserUnit(payload) : await orgApi.addUserUnit(payload);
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
        <span onClick={() => void open()} style={{ marginRight: 8 }}>
          <EditOutlined className="blue" />
        </span>
      ) : (
        <Button type="primary" icon={<PlusOutlined />} onClick={() => void open()}>
          新增用户
        </Button>
      )}

      <Modal
        ref={modalRef}
        title={`${row ? '修改' : '新增'}机构用户`}
        width={640}
        submit={submit}
        close={async () => {
          setLoading(false);
          formRef.current?.reset();
        }}
      >
        <Form
          ref={formRef}
          items={row ? setUnitUserItems : addUnitUserItems(disabledUserCodes)}
          data={formData}
          onChange={setFormData}
          disabled={loading}
        />
      </Modal>
    </>
  );
}

