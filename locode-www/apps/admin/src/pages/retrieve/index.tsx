import { Button, Form as AntForm, Input, message } from 'antd';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { personalApi } from '@/api';
import { type FormRef, Form, SendVerify } from '@/components';
import { retrieveItems } from './form_items';
import '../login/style.less';

function toVerifyPayload(loginCode: string): Record<string, unknown> {
  if (loginCode.includes('@')) return { verifyChannel: 'E', emailNo: loginCode };
  return { verifyChannel: 'P', phoneNumber: loginCode };
}

export default function RetrievePage() {
  const navigate = useNavigate();
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({ verifyCode: '' });

  const submit = async (): Promise<void> => {
    try {
      setLoading(true);
      await formRef.current?.validate();
      if (!formData.verifyCode) {
        message.error('请输入验证码');
        return;
      }
      const response = await personalApi.resetPassword({
        userCode: formData.loginCode,
        verifyCode: formData.verifyCode,
        newPassword: formData.newPassword,
        ...toVerifyPayload(String(formData.loginCode ?? '')),
      });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('密码已重置');
        navigate('/login');
      } else {
        message.error(payload?.message || '重置失败');
      }
    } catch (error: any) {
      message.error(error?.message || '重置失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login_bg">
      <div className="login_form_panel">
        <div className="auth_panel_title">找回密码</div>
        <Form ref={formRef} items={retrieveItems} data={formData} onChange={setFormData} />
        <AntForm.Item>
          <Input
            placeholder="验证码"
            value={String(formData.verifyCode ?? '')}
            onChange={(event) =>
              setFormData((prev) => ({ ...prev, verifyCode: event.target.value }))
            }
            suffix={
              <SendVerify
                verifyType="F"
                sendValue={String(formData.loginCode ?? '')}
                checkValue={async () => formRef.current?.form.validateFields(['loginCode'])}
              />
            }
          />
        </AntForm.Item>
        <div className="auth_actions">
          <Button type="primary" onClick={() => void submit()} loading={loading} block>
            确定
          </Button>
          <Button onClick={() => navigate('/login')} block>
            返回
          </Button>
        </div>
      </div>
    </div>
  );
}
