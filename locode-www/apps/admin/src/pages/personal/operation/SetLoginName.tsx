import { EditOutlined } from '@ant-design/icons';
import { Input, message } from 'antd';
import { useRef, useState } from 'react';
import { personalApi } from '@/api';
import { type FormRef, Form, Modal, SendVerify } from '@/components';
import { setLoginNameItems } from '../form_items';
import type { PersonalRow, PersonalUserProps } from '../types';

export default function SetLoginName({ userInfo, onOk }: PersonalUserProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<PersonalRow>({});

  const submit = async (): Promise<boolean> => {
    try {
      const values = (await formRef.current?.validate()) ?? {};
      const nextData = { ...formData, ...values };
      setLoading(true);

      const response = await personalApi.changeLoginName({
        userCode: userInfo.userCode,
        loginName: nextData.loginName,
        verifyChannel: nextData.verifyChannel,
        verifyCode: nextData.verifyCode,
      });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('修改成功');
        onOk?.();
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
      oldLoginName: userInfo.loginName,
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
      title="修改登录名"
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <EditOutlined key="icon" className="blue" />
      <Form
        ref={formRef}
        items={setLoginNameItems}
        data={formData}
        disabled={loading}
        labelCol={{ span: 6 }}
        onChange={setFormData}
      >
        <Input
          key="verifyCode"
          value={String(formData.verifyCode ?? '')}
          onChange={(event) => setFormData((prev) => ({ ...prev, verifyCode: event.target.value }))}
          suffix={
            <SendVerify
              verifyType="V"
              sendValue={String(formData.verifyChannel ?? '')}
              checkValue={() => formRef.current?.form.validateFields(['verifyChannel'])}
            />
          }
        />
      </Form>
    </Modal>
  );
}


