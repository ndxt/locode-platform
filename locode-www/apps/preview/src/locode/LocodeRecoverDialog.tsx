import { useLocaleFormErrors } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { previewText, usePreviewLocale } from '../frontend-i18n';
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
  usePreviewLocale();
  const [form] = Form.useForm();
  useLocaleFormErrors(form);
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
      message.success(previewText('passwordResetSignInAgain'));
      form.resetFields();
      onReturnToLogin();
    } catch (error: any) {
      if (error?.errorFields) {
        return;
      }
      setSubmitError(
        error instanceof Error && error.message
          ? error.message
          : previewText('passwordResetFailedRetry'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LocodeAuthDialogShell title={previewText('forgotPassword')} error={submitError}>
      <Form
        key={String(open)}
        form={form}
        layout="vertical"
        requiredMark={false}
        onFinish={() => void handleSubmit()}
      >
        <Form.Item
          label={buildFieldLabel(previewText('mobileEmail'))}
          name="loginCode"
          rules={[
            {
              required: true,
              get message() {
                return previewText('enterYourMobileNumberOrEmail');
              },
            },
            {
              validator: async (_, value) => {
                await validateLoginCodeRule(value);
              },
            },
          ]}
        >
          <Input
            placeholder={previewText('enterYourMobileNumberOrEmail')}
            autoComplete="email"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel(previewText('verificationCode'))}
          name="verifyCode"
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
            className="locode-login-input"
            suffix={
              <LocodeVerifyCodeSuffix
                title={previewText('forgotPassword')}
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
                await validatePasswordRule(value, previewText('newPassword'));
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
                return Promise.reject(
                  createDisplayError(() => previewText('thePasswordsDoNotMatch')),
                );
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

        <div className="locode-login-submit-row">
          <Button
            htmlType="submit"
            type="primary"
            size="large"
            loading={submitting}
            className="locode-login-button"
          >
            {previewText('resetPassword')}
          </Button>
          <Button
            type="default"
            size="large"
            onClick={onReturnToLogin}
            className="locode-login-button locode-login-button--secondary"
          >
            {previewText('backToSignIn')}
          </Button>
        </div>
      </Form>
    </LocodeAuthDialogShell>
  );
}
