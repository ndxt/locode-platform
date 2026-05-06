import { LockOutlined, ReloadOutlined } from '@ant-design/icons';
import { Input, Tooltip, message } from 'antd';
import { useRef, useState } from 'react';
import { userApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { getRandomString } from '@/utils';
import { setPasswordItems } from '../form_items';
import type { SetPasswordProps } from '../types';

export default function SetPassword({ row, onOk }: SetPasswordProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const password = String(values.newPassword ?? formData.newPassword ?? '');
      const response = await userApi.changeUserPassword({
        topUnit,
        userCode: row.userCode,
        newPassword: password,
      });
      const result = response?.data as { code?: number; message?: string } | undefined;
      if (result?.code === 0) {
        message.loading(`密码已变更，请牢记：${password}`, 5);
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
      userName: row.userName,
      loginName: row.loginName,
      newPassword: getRandomString(),
    });
    read();
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title="重置密码"
      width={300}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Tooltip key="trigger" title="重置密码" placement="right">
        <LockOutlined className="orange" />
      </Tooltip>
      <Form
        ref={formRef}
        items={setPasswordItems}
        data={formData}
        disabled={loading}
        labelCol={{ span: 7 }}
        onChange={setFormData}
      >
        <Input
          key="newPassword"
          suffix={
            <ReloadOutlined
              onClick={() => {
                const password = getRandomString();
                formRef.current?.form.setFieldValue('newPassword', password);
                setFormData((prev) => ({ ...prev, newPassword: password }));
              }}
            />
          }
        />
      </Form>
    </Modal>
  );
}
