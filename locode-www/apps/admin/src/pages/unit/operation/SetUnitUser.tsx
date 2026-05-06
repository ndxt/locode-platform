import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { orgApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { addUnitUserItems, setUnitUserItems } from '../form_items';
import type { SetUnitUserProps } from '../types';

export default function SetUnitUser({
  topUnit,
  unit,
  row,
  disabledUserCodes = [],
  onOk,
}: SetUnitUserProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({
    topUnit,
    unitCode: unit?.unitCode,
    unitName: unit?.unitName,
  });

  const beforeOpen = (): boolean => {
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
    return true;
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
      const response = row?.userUnitId
        ? await orgApi.setUserUnit(payload)
        : await orgApi.addUserUnit(payload);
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
      title={`${row ? '修改' : '新建'}机构用户`}
      before={beforeOpen}
      submit={submit}
      close={handleClose}
    >
      {row ? (
        <span key="trigger" style={{ marginRight: 8 }}>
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
        items={row ? setUnitUserItems : addUnitUserItems(disabledUserCodes)}
        data={formData}
        onChange={setFormData}
        disabled={loading}
        labelCol={{ span: 8 }}
      />
    </Modal>
  );
}
