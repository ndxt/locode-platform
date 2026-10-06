import { useLocaleFormErrors } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { previewText, usePreviewLocale } from '../frontend-i18n';
import { Alert, Button, ConfigProvider, Form, Input, Modal, Spin, message, theme } from 'antd';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import './style.css';

export interface LocodeSendVerifyCodePayload {
  verifyType: 'R' | 'F';
  loginCode: string;
  captchaCode: string;
  userCode?: string;
}

export interface LocodeRegisterPayload {
  userName: string;
  loginName: string;
  loginCode: string;
  verifyCode: string;
  password: string;
}

export interface LocodeResetPasswordPayload {
  loginCode: string;
  verifyCode: string;
  newPassword: string;
}

export interface LocodeReturnToLoginOptions {
  loginName?: string;
}

export const LOCODE_USER_AGREEMENT_URL =
  'https://cloud.centit.com/locode/api/fileserver/fileserver/download/preview/dd16b35cfc7a406dbae1b842b27fa865?closeAuth=true';

const VERIFY_CODE_COUNTDOWN_SECONDS = 60;

function revokeObjectUrl(url?: string): void {
  if (url?.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

export function buildFieldLabel(label: string): React.ReactNode {
  return <span className="locode-login-label">{label}</span>;
}

export function validateLoginNameRule(value: unknown): Promise<void> {
  const text = String(value ?? '').trim();
  if (!text) {
    return Promise.resolve();
  }
  const valid = /^[a-zA-Z][^\s@\u4e00-\u9fa5]*$/.test(text);
  return valid
    ? Promise.resolve()
    : Promise.reject(
        createDisplayError(() =>
          previewText('theLoginNameMustStartWithALetterAndCannotContainSpacesOrChineseCharacters'),
        ),
      );
}

export function validatePasswordRule(
  value: unknown,
  label = previewText('password'),
): Promise<void> {
  const text = String(value ?? '').trim();
  if (!text) {
    return Promise.resolve();
  }
  const valid =
    /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[!@#$%^&*()\-_+=[\]{};:'",.<>?/\\|~]).{8,}$/.test(text);
  return valid
    ? Promise.resolve()
    : Promise.reject(
        createDisplayError(() => previewText('passwordRequirements', { label: label })),
      );
}

export function validateLoginCodeRule(value: unknown): Promise<void> {
  const text = String(value ?? '').trim();
  if (!text) {
    return Promise.resolve();
  }
  if (text.includes('@')) {
    const valid = /^\w+([-.+]\w+)*@\w+([-.]\w+)*\.\w+([-.]\w+)*$/.test(text);
    return valid
      ? Promise.resolve()
      : Promise.reject(createDisplayError(() => previewText('enterAValidEmailAddress')));
  }
  const valid = /^(13[0-9]|14[57]|15[0-35-9]|17[0-35-9]|18[0-9])\d{8}$/.test(text);
  return valid
    ? Promise.resolve()
    : Promise.reject(createDisplayError(() => previewText('enterAValidMobileNumber')));
}

export function LocodeCaptchaPreview({
  loading,
  captchaUrl,
  onRefresh,
}: {
  loading: boolean;
  captchaUrl?: string | undefined;
  onRefresh: () => void | Promise<void>;
}) {
  usePreviewLocale();
  return (
    <button type="button" onClick={() => void onRefresh()} className="locode-login-captcha-trigger">
      {loading ? (
        <Spin size="small" />
      ) : captchaUrl ? (
        <img
          src={captchaUrl}
          alt={previewText('verificationCode')}
          className="locode-login-captcha-image"
        />
      ) : (
        <span className="locode-login-captcha-fallback">{previewText('clickToRefresh')}</span>
      )}
    </button>
  );
}

export function LocodeAuthDialogShell({
  title,
  error,
  children,
}: {
  title: string;
  error?: string | undefined;
  children: ReactNode;
}) {
  usePreviewLocale();
  return (
    <ConfigProvider theme={{ algorithm: theme.defaultAlgorithm }}>
      <div className="locode-login-dialog">
        <div className="locode-login-dialog__header">
          <div className="locode-login-dialog__traffic-lights">
            <span className="locode-login-dialog__traffic-light locode-login-dialog__traffic-light--red" />
            <span className="locode-login-dialog__traffic-light locode-login-dialog__traffic-light--yellow" />
            <span className="locode-login-dialog__traffic-light locode-login-dialog__traffic-light--green" />
          </div>
          <div className="locode-login-dialog__title">{title}</div>
          <div className="locode-login-dialog__title-spacer" />
        </div>

        <div className="locode-login-dialog__scroll">
          <div className="locode-login-dialog__body">
            {error ? (
              <Alert
                className="locode-login-dialog__alert"
                type="error"
                showIcon
                message={<span className="locode-login-error-message">{error}</span>}
              />
            ) : null}
            {children}
          </div>
        </div>
      </div>
    </ConfigProvider>
  );
}

export function LocodeVerifyCodeSuffix({
  title,
  verifyType,
  getLoginCode,
  onValidateBeforeOpen,
  onSendVerifyCode,
  onRefreshVerifyCaptcha,
  userCode,
}: {
  title: string;
  verifyType: 'R' | 'F';
  getLoginCode: () => string;
  onValidateBeforeOpen: () => Promise<unknown>;
  onSendVerifyCode: (payload: LocodeSendVerifyCodePayload) => Promise<void>;
  onRefreshVerifyCaptcha: () => Promise<string>;
  userCode?: string;
}) {
  usePreviewLocale();
  const [verifyForm] = Form.useForm<{ captchaCode: string }>();
  useLocaleFormErrors(verifyForm);
  const [countdown, setCountdown] = useState(0);
  const [verifyDialogOpen, setVerifyDialogOpen] = useState(false);
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const [verifyCaptchaLoading, setVerifyCaptchaLoading] = useState(false);
  const [verifyCaptchaUrl, setVerifyCaptchaUrl] = useState<string>();
  const verifyCaptchaUrlRef = useRef<string | undefined>(undefined);

  const replaceVerifyCaptchaUrl = useCallback((nextUrl?: string) => {
    revokeObjectUrl(verifyCaptchaUrlRef.current);
    verifyCaptchaUrlRef.current = nextUrl;
    setVerifyCaptchaUrl(nextUrl);
  }, []);

  const refreshVerifyCaptcha = useCallback(async () => {
    setVerifyCaptchaLoading(true);
    try {
      const url = await onRefreshVerifyCaptcha();
      replaceVerifyCaptchaUrl(url);
    } finally {
      setVerifyCaptchaLoading(false);
    }
  }, [onRefreshVerifyCaptcha, replaceVerifyCaptchaUrl]);

  useEffect(() => {
    if (countdown === 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setCountdown((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [countdown]);

  useEffect(() => {
    return () => {
      revokeObjectUrl(verifyCaptchaUrlRef.current);
    };
  }, []);

  const resetVerifyDialog = useCallback(() => {
    setVerifyDialogOpen(false);
    verifyForm.resetFields();
    replaceVerifyCaptchaUrl(undefined);
  }, [replaceVerifyCaptchaUrl, verifyForm]);

  const closeVerifyDialog = useCallback(() => {
    if (verifySubmitting) {
      return;
    }
    resetVerifyDialog();
  }, [resetVerifyDialog, verifySubmitting]);

  const handleOpenVerifyDialog = useCallback(async () => {
    if (verifySubmitting || countdown > 0) {
      return;
    }
    try {
      await onValidateBeforeOpen();
      verifyForm.resetFields();
      setVerifyDialogOpen(true);
      await refreshVerifyCaptcha();
    } catch (error: any) {
      if (error?.errorFields) {
        return;
      }
      message.error(
        error instanceof Error && error.message
          ? error.message
          : previewText('failedToLoadTheVerificationCode'),
      );
    }
  }, [countdown, onValidateBeforeOpen, refreshVerifyCaptcha, verifyForm, verifySubmitting]);

  const handleSendVerifyCode = useCallback(async () => {
    try {
      await onValidateBeforeOpen();
      const verifyValues = await verifyForm.validateFields();
      setVerifySubmitting(true);
      await onSendVerifyCode({
        verifyType,
        loginCode: getLoginCode(),
        captchaCode: String(verifyValues.captchaCode ?? ''),
        ...(userCode ? { userCode } : {}),
      });
      message.success(previewText('sent'));
      setCountdown(VERIFY_CODE_COUNTDOWN_SECONDS);
      resetVerifyDialog();
    } catch (error: any) {
      if (error?.errorFields) {
        return;
      }
      const errorMessage =
        error instanceof Error && error.message ? error.message : previewText('sendFailed');
      verifyForm.setFields([{ name: 'captchaCode', value: '', errors: [errorMessage] }]);
      await refreshVerifyCaptcha();
    } finally {
      setVerifySubmitting(false);
    }
  }, [
    getLoginCode,
    onSendVerifyCode,
    onValidateBeforeOpen,
    refreshVerifyCaptcha,
    resetVerifyDialog,
    userCode,
    verifyForm,
    verifyType,
  ]);

  const triggerLabel =
    countdown > 0
      ? previewText('verificationSentCountdown', { count: countdown })
      : previewText('getVerificationCode');
  const triggerDisabled = verifySubmitting || countdown > 0;
  const triggerClassName = `locode-login-verify-suffix${countdown > 0 ? ' is-sent' : ''}${verifySubmitting ? ' is-loading' : ''}`;
  const dialogTitle = getLoginCode().trim() || title;

  const handleTriggerMouseDown = useCallback((event: MouseEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const handleTriggerClick = useCallback(
    (event: MouseEvent<HTMLSpanElement>) => {
      event.preventDefault();
      event.stopPropagation();
      if (triggerDisabled) {
        return;
      }
      void handleOpenVerifyDialog();
    },
    [handleOpenVerifyDialog, triggerDisabled],
  );

  const handleTriggerKeyDown = useCallback(
    (event: KeyboardEvent<HTMLSpanElement>) => {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (triggerDisabled) {
        return;
      }
      void handleOpenVerifyDialog();
    },
    [handleOpenVerifyDialog, triggerDisabled],
  );

  return (
    <>
      <span
        role="button"
        tabIndex={triggerDisabled ? -1 : 0}
        aria-disabled={triggerDisabled}
        className={triggerClassName}
        onMouseDown={handleTriggerMouseDown}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
      >
        {triggerLabel}
      </span>

      <ConfigProvider theme={{ algorithm: theme.defaultAlgorithm }}>
        <Modal
          open={verifyDialogOpen}
          title={previewText('sendVerificationTitle', { title: dialogTitle })}
          width={320}
          centered
          className="locode-login-verify-modal"
          footer={null}
          mask={{ closable: false }}
          zIndex={11000}
          destroyOnHidden
          onCancel={closeVerifyDialog}
        >
          <Form
            form={verifyForm}
            layout="vertical"
            requiredMark={false}
            onFinish={() => void handleSendVerifyCode()}
          >
            <Form.Item
              name="captchaCode"
              rules={[
                {
                  required: true,
                  get message() {
                    return previewText('enterTheVerificationCode');
                  },
                },
              ]}
            >
              <div className="locode-login-verify-modal-row">
                <Input
                  placeholder={previewText('enterTheVerificationCode')}
                  autoComplete="off"
                  className="locode-login-input"
                  suffix={
                    <LocodeCaptchaPreview
                      loading={verifyCaptchaLoading}
                      captchaUrl={verifyCaptchaUrl}
                      onRefresh={refreshVerifyCaptcha}
                    />
                  }
                />
                <Button
                  htmlType="submit"
                  type="primary"
                  loading={verifySubmitting}
                  className="locode-login-button locode-login-button--modal-send"
                >
                  {previewText('send')}
                </Button>
              </div>
            </Form.Item>
          </Form>
        </Modal>
      </ConfigProvider>
    </>
  );
}
