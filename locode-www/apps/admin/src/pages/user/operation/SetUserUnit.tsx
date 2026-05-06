import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { orgApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { addUserUnitItems, setUserUnitItems } from '../form_items';
import type { SetUserUnitProps } from '../types';

export default function SetUserUnit({ user, row, disabledUnit = [], onOk }: SetUserUnitProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({ topUnit });

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values, topUnit };
      const response = row ? await orgApi.setUserUnit(payload) : await orgApi.addUserUnit(payload);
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

  const afterOpen = (read: () => void): void => {
    if (row) {
      setFormData({ ...row, topUnit });
    } else {
      setFormData({
        topUnit,
        userCode: user?.userCode,
        userName: user?.userName,
      });
    }
    read();
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}用户机构`}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      {row ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        className="inline_form"
        items={
          row
            ? setUserUnitItems
            : addUserUnitItems(disabledUnit.map((item) => String(item.unitCode ?? '')))
        }
        data={formData}
        disabled={loading}
        labelCol={{ span: 8 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
