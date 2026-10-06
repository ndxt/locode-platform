import { useLocaleFormErrors } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { previewText, usePreviewLocale } from '../frontend-i18n';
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

function validateSetPasswordRule(
  value: unknown,
  label = previewText('newPassword'),
): Promise<void> {
  const text = String(value ?? '').trim();
  if (!text) {
    return Promise.resolve();
  }
  const valid =
    /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[!@#$%^&*()\-_=+\[\]{};:'",.<>?/\\|~]).{8,}$/.test(text);
  return valid
    ? Promise.resolve()
    : Promise.reject(
        createDisplayError(() => previewText('passwordRequirements', { label: label })),
      );
}

export function LocodeSetPassDialog({
  open,
  initialUsername,
  noticeMessage,
  onRefreshCaptcha,
  onSuccess,
  onReturnToLogin,
}: LocodeSetPassDialogProps) {
  usePreviewLocale();
  const [form] = Form.useForm();
  useLocaleFormErrors(form);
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
        throw new Error(result.reason ?? previewText('updateFailed'));
      }
      message.success(previewText('passwordChangedSignInAgain'));
      form.resetFields();
      onSuccess({ loginName: initialUsername });
    } catch (error: any) {
      if (error?.errorFields) {
        return;
      }
      void refreshCaptcha();
      setSubmitError(
        error instanceof Error && error.message ? error.message : previewText('updateFailedRetry'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LocodeAuthDialogShell
      title={previewText('changePassword')}
      error={submitError ?? noticeMessage}
    >
      <Form
        key={`${String(open)}-${initialUsername}`}
        form={form}
        layout="vertical"
        requiredMark={false}
        onFinish={() => void handleSubmit()}
      >
        <Form.Item label={buildFieldLabel(previewText('loginName'))}>
          <Input value={initialUsername} disabled style={{ border: 'none' }} />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel(previewText('currentPassword'))}
          name="password"
          rules={[
            {
              required: true,
              get message() {
                return previewText('enterYourCurrentPassword');
              },
            },
          ]}
        >
          <Input.Password
            placeholder={previewText('enterYourCurrentPassword')}
            autoComplete="current-password"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel(previewText('newPassword'))}
          name="newPassword"
          rules={[
            {
              required: true,
              get message() {
                return previewText('enterANewPassword');
              },
            },
            {
              validator: async (_, value) => {
                await validateSetPasswordRule(value, previewText('newPassword'));
              },
            },
          ]}
        >
          <Input.Password
            placeholder={previewText('enterANewPassword')}
            autoComplete="new-password"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel(previewText('confirmPassword'))}
          name="password2"
          dependencies={['newPassword']}
          rules={[
            {
              required: true,
              get message() {
                return previewText('enterTheNewPasswordAgain');
              },
            },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('newPassword') === value) {
                  return Promise.resolve();
                }
                return Promise.reject(createDisplayError(() => previewText('passwordsDoNotMatch')));
              },
            }),
          ]}
        >
          <Input.Password
            placeholder={previewText('enterTheNewPasswordAgain')}
            autoComplete="new-password"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel(previewText('verificationCode'))}
          name="checkCode"
          rules={[
            {
              required: true,
              get message() {
                return previewText('locodeLoginDialogEnterTheVerificationCode');
              },
            },
          ]}
        >
          <Input
            placeholder={previewText('locodeLoginDialogEnterTheVerificationCode')}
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
            {previewText('confirmChanges')}
          </Button>
          <Button
            type="default"
            size="large"
            onClick={() => onReturnToLogin({ loginName: initialUsername })}
            className="locode-login-button locode-login-button--secondary"
          >
            {previewText('backToSignIn')}
          </Button>
        </div>
      </Form>
    </LocodeAuthDialogShell>
  );
}
