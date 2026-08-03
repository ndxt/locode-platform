import { useEffect, useMemo, useState } from 'react';
import { Button, Form, Input, message } from 'antd';
import {
  LocodeCaptchaPreview,
  LocodeAuthDialogShell,
  buildFieldLabel,
} from './locode-auth-dialog-shared';
import { invokeLoginHostAction } from '../../../locode-shell/src/locode/auth';

export interface LocodeSetPassDialogProps {
  open: boolean;
  initialUsername: string;
  noticeMessage?: string | undefined;
  onRefreshCaptcha: () => Promise<string>;
  onSuccess: (options?: { loginName?: string }) => void;
  onReturnToLogin: (options?: { loginName?: string }) => void;
}

function validateSetPasswordRule(value: unknown, label = '新密码'): Promise<void> {
  const text = String(value ?? '').trim();
  if (!text) {
    return Promise.resolve();
  }
  const valid =
    /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[!@#$%^&*()\-_=+\[\]{};:'",.<>?/\\|~]).{8,}$/.test(
      text,
    );
  return valid
    ? Promise.resolve()
    : Promise.reject(new Error(`${label}至少为8位，包含数字、大小写字母、特殊字符`));
}

export function LocodeSetPassDialog({
  open,
  initialUsername,
  noticeMessage,
  onRefreshCaptcha,
  onSuccess,
  onReturnToLogin,
}: LocodeSetPassDialogProps) {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  const [captchaUrl, setCaptchaUrl] = useState<string>();
  const [captchaLoading, setCaptchaLoading] = useState(false);

  const refreshCaptcha = useMemo(
    () => async () => {
      setCaptchaLoading(true);
      try {
        const nextCaptchaUrl = await onRefreshCaptcha();
        setCaptchaUrl(nextCaptchaUrl);
      } finally {
        setCaptchaLoading(false);
      }
    },
    [onRefreshCaptcha],
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    void refreshCaptcha();
  }, [open, refreshCaptcha]);

  const handleSubmit = async () => {
    setSubmitError(undefined);
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const result = await invokeLoginHostAction('changePassword', {
        username: initialUsername,
        password: String(values.password ?? ''),
        newPassword: String(values.newPassword ?? ''),
        checkCode: String(values.checkCode ?? ''),
      });
      if (!result.ok) {
        throw new Error(result.reason ?? '修改失败，请重试');
      }
      message.success('密码已变更，请重新登录');
      form.resetFields();
      onSuccess({ loginName: initialUsername });
    } catch (error: any) {
      if (error?.errorFields) {
        return;
      }
      void refreshCaptcha();
      setSubmitError(
        error instanceof Error && error.message ? error.message : '修改失败，请重试',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LocodeAuthDialogShell title="修改密码" error={submitError ?? noticeMessage}>
      <Form
        key={`${String(open)}-${initialUsername}`}
        form={form}
        layout="vertical"
        requiredMark={false}
        onFinish={() => void handleSubmit()}
      >
        <Form.Item label={buildFieldLabel('登录名')}>
          <Input value={initialUsername} disabled style={{ border: 'none' }} />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel('旧密码')}
          name="password"
          rules={[{ required: true, message: '请输入旧密码' }]}
        >
          <Input.Password
            placeholder="请输入旧密码"
            autoComplete="current-password"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel('新密码')}
          name="newPassword"
          rules={[
            { required: true, message: '请输入新密码' },
            {
              validator: async (_, value) => {
                await validateSetPasswordRule(value, '新密码');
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
                return Promise.reject(new Error('密码不一致'));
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

        <Form.Item
          label={buildFieldLabel('验证码')}
          name="checkCode"
          rules={[{ required: true, message: '请输入验证码' }]}
        >
          <Input
            placeholder="请输入验证码"
            autoComplete="off"
            className="locode-login-input"
            suffix={
              <LocodeCaptchaPreview
                loading={captchaLoading}
                captchaUrl={captchaUrl}
                onRefresh={refreshCaptcha}
              />
            }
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
            确认修改
          </Button>
          <Button
            type="default"
            size="large"
            onClick={() => onReturnToLogin({ loginName: initialUsername })}
            className="locode-login-button locode-login-button--secondary"
          >
            返回登录
          </Button>
        </div>
      </Form>
    </LocodeAuthDialogShell>
  );
}
