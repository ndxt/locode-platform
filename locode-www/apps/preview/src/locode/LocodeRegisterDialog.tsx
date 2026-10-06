import { useLocaleFormErrors } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { previewText, usePreviewLocale } from '../frontend-i18n';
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
        userName: String(values.userName ?? ''),
        loginName: String(values.loginName ?? ''),
        loginCode: String(values.loginCode ?? ''),
        verifyCode: String(values.verifyCode ?? ''),
        password: String(values.password ?? ''),
      });
      message.success(previewText('registrationSuccessfulSignIn'));
      form.resetFields();
      onReturnToLogin({ loginName: String(values.loginName ?? '') });
    } catch (error: any) {
      if (error?.errorFields) {
        return;
      }
      setSubmitError(
        error instanceof Error && error.message
          ? error.message
          : previewText('registrationFailedRetry'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LocodeAuthDialogShell title={previewText('register')} error={submitError}>
      <Form
        key={String(open)}
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={{ agree: false }}
        onFinish={() => void handleSubmit()}
      >
        <Form.Item
          label={buildFieldLabel(previewText('name'))}
          name="userName"
          rules={[
            {
              required: true,
              get message() {
                return previewText('enterYourName');
              },
            },
          ]}
        >
          <Input
            placeholder={previewText('enterYourName')}
            autoComplete="name"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel(previewText('loginName'))}
          name="loginName"
          rules={[
            {
              required: true,
              get message() {
                return previewText('enterYourLoginName');
              },
            },
            {
              validator: async (_, value) => {
                await validateLoginNameRule(value);
              },
            },
          ]}
        >
          <Input
            placeholder={previewText('enterYourLoginName')}
            autoComplete="username"
            className="locode-login-input"
          />
        </Form.Item>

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
                title={previewText('register')}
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
          label={buildFieldLabel(previewText('password'))}
          name="password"
          rules={[
            {
              required: true,
              get message() {
                return previewText('enterYourPassword');
              },
            },
            {
              validator: async (_, value) => {
                await validatePasswordRule(value);
              },
            },
          ]}
        >
          <Input.Password
            placeholder={previewText('enterYourPassword')}
            autoComplete="new-password"
            className="locode-login-input"
          />
        </Form.Item>

        <Form.Item
          label={buildFieldLabel(previewText('confirmPassword'))}
          name="password2"
          dependencies={['password']}
          rules={[
            {
              required: true,
              get message() {
                return previewText('enterYourPasswordAgain');
              },
            },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('password') === value) {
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
            placeholder={previewText('enterYourPasswordAgain')}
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
                return Promise.reject(
                  createDisplayError(() => previewText('acceptTheUserAgreementFirst')),
                );
              },
            },
          ]}
          className="locode-login-form-item--checkbox"
        >
          <Checkbox className="locode-login-checkbox">
            {previewText('accept')}
            <button
              type="button"
              onClick={() =>
                window.open(LOCODE_USER_AGREEMENT_URL, '_blank', 'noopener,noreferrer')
              }
              className="locode-login-link locode-login-link--agreement"
            >
              {previewText('userAgreement')}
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
            {previewText('completeRegistration')}
          </Button>
          <Button
            type="default"
            size="large"
            onClick={() => onReturnToLogin()}
            className="locode-login-button locode-login-button--secondary"
          >
            {previewText('backToSignIn')}
          </Button>
        </div>
      </Form>
    </LocodeAuthDialogShell>
  );
}
