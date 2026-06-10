import { useState } from 'react';
import { Button, Checkbox, Form, Input, message } from 'antd';
import {
  LOCODE_USER_AGREEMENT_URL,
  LocodeAuthDialogShell,
  LocodeVerifyCodeSuffix,
  buildFieldLabel,
  validateLoginCodeRule,
  validateLoginNameRule,
  validatePasswordRule,
  type LocodeRegisterPayload,
  type LocodeReturnToLoginOptions,
  type LocodeSendVerifyCodePayload,
} from './locode-auth-dialog-shared';

export interface LocodeRegisterDialogProps {
  open: boolean;
  onSubmit: (payload: LocodeRegisterPayload) => Promise<void>;
  onSendVerifyCode: (payload: LocodeSendVerifyCodePayload) => Promise<void>;
  onRefreshVerifyCaptcha: () => Promise<string>;
  onReturnToLogin: (options?: LocodeReturnToLoginOptions) => void;
}

export function LocodeRegisterDialog({
  open,
  onSubmit,
  onSendVerifyCode,
  onRefreshVerifyCaptcha,
  onReturnToLogin,
}: LocodeRegisterDialogProps) {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();

  const handleSubmit = async () => {
    setSubmitError(undefined);
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      await onSubmit({
        userName: String(values.userName ?? ''),
        loginName: String(values.loginName ?? ''),
        loginCode: String(values.loginCode ?? ''),
        verifyCode: String(values.verifyCode ?? ''),
        password: String(values.password ?? ''),
      });
      message.success('注册成功，请登录');
      form.resetFields();
      onReturnToLogin({ loginName: String(values.loginName ?? '') });
    } catch (error: any) {
      if (error?.errorFields) {
        return;
      }
      setSubmitError(error instanceof Error && error.message ? error.message : '注册失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LocodeAuthDialogShell title="注册账号" error={submitError}>
      <Form
        key={String(open)}
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={{ agree: false }}
        onFinish={() => void handleSubmit()}
      >
        <Form.Item
          label={buildFieldLabel('姓名')}
          name="userName"
          rules={[{ required: true, message: '请输入姓名' }]}
        >
          <Input placeholder="请输入姓名" autoComplete="name" className="locode-login-input" />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel('登录名')}
          name="loginName"
          rules={[
            { required: true, message: '请输入登录名' },
            {
              validator: async (_, value) => {
                await validateLoginNameRule(value);
              },
            },
          ]}
        >
          <Input
            placeholder="请输入登录名"
            autoComplete="username"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel('手机号/邮箱')}
          name="loginCode"
          rules={[
            { required: true, message: '请输入手机号或邮箱' },
            {
              validator: async (_, value) => {
                await validateLoginCodeRule(value);
              },
            },
          ]}
        >
          <Input
            placeholder="请输入手机号或邮箱"
            autoComplete="email"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel('验证码')}
          name="verifyCode"
          rules={[{ required: true, message: '请输入验证码' }]}
        >
          <Input
            placeholder="请输入验证码"
            className="locode-login-input"
            suffix={
              <LocodeVerifyCodeSuffix
                title="注册账号"
                verifyType="R"
                getLoginCode={() => String(form.getFieldValue('loginCode') ?? '')}
                onValidateBeforeOpen={async () => await form.validateFields(['loginCode'])}
                onSendVerifyCode={onSendVerifyCode}
                onRefreshVerifyCaptcha={onRefreshVerifyCaptcha}
              />
            }
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel('密码')}
          name="password"
          rules={[
            { required: true, message: '请输入密码' },
            {
              validator: async (_, value) => {
                await validatePasswordRule(value);
              },
            },
          ]}
        >
          <Input.Password
            placeholder="请输入密码"
            autoComplete="new-password"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel('确认密码')}
          name="password2"
          dependencies={['password']}
          rules={[
            { required: true, message: '请再次输入密码' },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('password') === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error('两次密码输入不一致'));
              },
            }),
          ]}
        >
          <Input.Password
            placeholder="请再次输入密码"
            autoComplete="new-password"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          name="agree"
          valuePropName="checked"
          rules={[
            {
              validator: async (_, value) => {
                if (value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error('请先同意用户使用协议'));
              },
            },
          ]}
          className="locode-login-form-item--checkbox"
        >
          <Checkbox className="locode-login-checkbox">
            同意
            <button
              type="button"
              onClick={() => window.open(LOCODE_USER_AGREEMENT_URL, '_blank', 'noopener,noreferrer')}
              className="locode-login-link locode-login-link--agreement"
            >
              用户使用协议
            </button>
          </Checkbox>
        </Form.Item>

        <div className="locode-login-submit-row">
          <Button
            htmlType="submit"
            type="primary"
            size="large"
            loading={submitting}
            className="locode-login-button"
          >
            完成注册
          </Button>
          <Button
            type="default"
            size="large"
            onClick={() => onReturnToLogin()}
            className="locode-login-button locode-login-button--secondary"
          >
            返回登录
          </Button>
        </div>
      </Form>
    </LocodeAuthDialogShell>
  );
}
