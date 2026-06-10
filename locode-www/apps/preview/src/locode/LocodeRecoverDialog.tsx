import { useState } from 'react';
import { Button, Form, Input, message } from 'antd';
import {
  LocodeAuthDialogShell,
  LocodeVerifyCodeSuffix,
  buildFieldLabel,
  validateLoginCodeRule,
  validatePasswordRule,
  type LocodeResetPasswordPayload,
  type LocodeSendVerifyCodePayload,
} from './locode-auth-dialog-shared';

export interface LocodeRecoverDialogProps {
  open: boolean;
  onSubmit: (payload: LocodeResetPasswordPayload) => Promise<void>;
  onSendVerifyCode: (payload: LocodeSendVerifyCodePayload) => Promise<void>;
  onRefreshVerifyCaptcha: () => Promise<string>;
  onReturnToLogin: () => void;
}

export function LocodeRecoverDialog({
  open,
  onSubmit,
  onSendVerifyCode,
  onRefreshVerifyCaptcha,
  onReturnToLogin,
}: LocodeRecoverDialogProps) {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();

  const handleSubmit = async () => {
    setSubmitError(undefined);
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      await onSubmit({
        loginCode: String(values.loginCode ?? ''),
        verifyCode: String(values.verifyCode ?? ''),
        newPassword: String(values.newPassword ?? ''),
      });
      message.success('密码重置成功，请重新登录');
      form.resetFields();
      onReturnToLogin();
    } catch (error: any) {
      if (error?.errorFields) {
        return;
      }
      setSubmitError(
        error instanceof Error && error.message ? error.message : '密码重置失败，请重试',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LocodeAuthDialogShell title="忘记密码" error={submitError}>
      <Form
        key={String(open)}
        form={form}
        layout="vertical"
        requiredMark={false}
        onFinish={() => void handleSubmit()}
      >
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
                title="忘记密码"
                verifyType="F"
                getLoginCode={() => String(form.getFieldValue('loginCode') ?? '')}
                onValidateBeforeOpen={async () => await form.validateFields(['loginCode'])}
                onSendVerifyCode={onSendVerifyCode}
                onRefreshVerifyCaptcha={onRefreshVerifyCaptcha}
              />
            }
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel('新密码')}
          name="newPassword"
          rules={[
            { required: true, message: '请输入新密码' },
            {
              validator: async (_, value) => {
                await validatePasswordRule(value, '新密码');
              },
            },
          ]}
        >
          <Input.Password
            placeholder="请输入新密码"
            autoComplete="new-password"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel('确认密码')}
          name="password2"
          dependencies={['newPassword']}
          rules={[
            { required: true, message: '请再次输入新密码' },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('newPassword') === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error('两次密码输入不一致'));
              },
            }),
          ]}
        >
          <Input.Password
            placeholder="请再次输入新密码"
            autoComplete="new-password"
            className="locode-login-input"
          />
        </Form.Item>

        <div className="locode-login-submit-row">
          <Button
            htmlType="submit"
            type="primary"
            size="large"
            loading={submitting}
            className="locode-login-button"
          >
            重置密码
          </Button>
          <Button
            type="default"
            size="large"
            onClick={onReturnToLogin}
            className="locode-login-button locode-login-button--secondary"
          >
            返回登录
          </Button>
        </div>
      </Form>
    </LocodeAuthDialogShell>
  );
}
