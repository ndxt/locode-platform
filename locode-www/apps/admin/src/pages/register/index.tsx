import { Button, Checkbox, Form as AntForm, Input, message } from 'antd';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { personalApi } from '@/api';
import { type FormRef, Form, SendVerify } from '@/components';
import { registerItems } from './form_items';
import '../login/style.less';

function toVerifyPayload(loginCode: string): Record<string, unknown> {
  if (loginCode.includes('@')) return { verifyChannel: 'E', emailNo: loginCode };
  return { verifyChannel: 'P', phoneNumber: loginCode };
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({
    agree: false,
    verifyCode: '',
  });

  const submit = async (): Promise<void> => {
    try {
      setLoading(true);
      await formRef.current?.validate();
      if (!formData.verifyCode) {
        message.error('请输入验证码');
        return;
      }
      if (!formData.agree) {
        message.error('请先同意用户使用协议');
        return;
      }

      const response = await personalApi.register({
        userName: formData.userName,
        loginName: formData.loginName,
        verifyCode: formData.verifyCode,
        password: formData.password,
        ...toVerifyPayload(String(formData.loginCode ?? '')),
      });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('注册成功');
        navigate('/login');
      } else {
        message.error(payload?.message || '注册失败');
      }
    } catch (error: any) {
      message.error(error?.message || '注册失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login_bg">
      <div className="login_form_panel">
        <div className="auth_panel_title">注册账号</div>
        <Form ref={formRef} items={registerItems} data={formData} onChange={setFormData} />
        <AntForm.Item>
          <Input
            placeholder="验证码"
            value={String(formData.verifyCode ?? '')}
            onChange={(event) =>
              setFormData((prev) => ({ ...prev, verifyCode: event.target.value }))
            }
            suffix={
              <SendVerify
                verifyType="R"
                sendValue={String(formData.loginCode ?? '')}
                checkValue={async () => formRef.current?.form.validateFields(['loginCode'])}
              />
            }
          />
        </AntForm.Item>
        <AntForm.Item>
          <Checkbox
            className="auth_agreement"
            checked={Boolean(formData.agree)}
            onChange={(event) =>
              setFormData((prev) => ({ ...prev, agree: event.target.checked }))
            }
          >
            <a
              onClick={() =>
                window.open(
                  'https://cloud.centit.com/locode/api/fileserver/fileserver/download/preview/dd16b35cfc7a406dbae1b842b27fa865?closeAuth=true',
                )
              }
              style={{ textDecoration: 'underline' }}
            >
              同意用户使用协议
            </a>
          </Checkbox>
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
