import { UserAddOutlined } from '@ant-design/icons';
import { Tooltip, message } from 'antd';
import { useMemo, useRef, useState } from 'react';
import { orgApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { acceptUserItems, rejectUserItems } from '../form_items';
import type { CheckUserData, CheckUserProps } from '../types';

export default function CheckUser({ row, onOk }: CheckUserProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<CheckUserData>({
    isAccept: true,
  });
  const items = useMemo(
    () => (formData.isAccept ? acceptUserItems : rejectUserItems),
    [formData.isAccept],
  );

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values, topUnit };
      const response = payload.isAccept
        ? await orgApi.acceptApply(payload)
        : await orgApi.rejectApply(payload);
      const result = response?.data as { code?: number; message?: string } | undefined;
      if (result?.code === 0) {
        message.success(payload.isAccept ? '已同意' : '已拒绝');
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
    setFormData({
      isAccept: true,
      topUnit,
      userCode: row.userCode,
      userName: row.userName,
      unitCode: row.unitCode,
    });
    read();
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title="审核用户"
      width={300}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Tooltip key="trigger" title="审核加入" placement="right">
        <UserAddOutlined className="orange" />
      </Tooltip>
      <Form
        ref={formRef}
        items={items}
        data={formData}
        disabled={loading}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
