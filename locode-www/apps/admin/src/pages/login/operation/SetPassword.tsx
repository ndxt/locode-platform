import { message } from 'antd';
import { forwardRef, useRef, useState } from 'react';
import { personalApi } from '@/api';
import { type FormRef, type ModalRef, Form, Modal } from '@/components';
import { setSecret } from '@/utils';
import { setPasswordItems } from '../form_items';
import type { LoginSetPasswordForm, LoginSetPasswordProps } from '../types';

const SetPassword = forwardRef<ModalRef, LoginSetPasswordProps>(function SetPassword(
  { username = '' },
  ref,
) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<LoginSetPasswordForm>({});

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = ((await formRef.current?.validate()) ?? {}) as LoginSetPasswordForm;
      const prefix = (window as any).$AESLogin ? 'aescbc:' : 'encode:';
      const response = await personalApi.changePassword({
        ...formData,
        ...values,
        password: `${prefix}${setSecret(String(values.password ?? ''))}`,
        newPassword: `${prefix}${setSecret(String(values.newPassword ?? ''))}`,
      });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('密码已重置');
        return true;
      }
      message.error(payload?.message || '修改失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const afterOpen = (read: () => void): void => {
    setFormData({ username });
    read();
  };

  const handleClose = (): void => {
  formRef.current?.reset();
  setLoading(false);
  };

  return (
    <Modal
      ref={ref}
      title="修改密码"
      width={300}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <Form
        ref={formRef}
        items={setPasswordItems}
        data={formData}
        disabled={loading}
        labelCol={{ span: 8 }}
        onChange={setFormData}
      />
    </Modal>
  );
});

export default SetPassword;
