import { EditOutlined } from '@ant-design/icons';
import { message } from 'antd';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { personalApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { setSecret } from '@/utils';
import { setPasswordItems } from '../form_items';
import type { PersonalPasswordProps, PersonalRow } from '../types';

export default function SetPassword({ userInfo }: PersonalPasswordProps) {
  const formRef = useRef<FormRef>(null);
  const navigate = useNavigate();
  const logout = useStore((state) => state.logout);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<PersonalRow>({});

  const submit = async (): Promise<boolean> => {
    try {
      const values = (await formRef.current?.validate()) ?? {};
      const nextData = { ...formData, ...values };
      const prefix = window.$AESLogin ? 'aescbc:' : 'encode:';
      setLoading(true);

      const response = await personalApi.changePassword({
        username: userInfo.userCode,
        password: `${prefix}${setSecret(String(nextData.password ?? ''))}`,
        newPassword: `${prefix}${setSecret(String(nextData.newPassword ?? ''))}`,
      });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.loading('密码已变更，即将重新登录...', 3, () => {
          void logout().then(() => navigate('/login', { replace: true }));
        });
        return true;
      }
      message.error(payload?.message || '修改失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const afterOpen = (read: () => void): void => {
    setFormData({
      userName: userInfo.userName,
      loginName: userInfo.loginName,
    });
    read();
  };

  const handleClose = (): void => {
  setFormData({});
  formRef.current?.reset();
  setLoading(false);
  };

  return (
    <Modal
      title="修改密码"
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <EditOutlined key="icon" className="blue" style={{ fontSize: 18, marginLeft: 10 }} />
      <Form
        ref={formRef}
        items={setPasswordItems}
        data={formData}
        disabled={loading}
        labelCol={{ span: 6 }}
        onChange={setFormData}
      />
    </Modal>
  );
}


