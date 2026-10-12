import { useLocaleFormErrors } from '@shenbi/i18n';
import { previewText, usePreviewLocale } from '../frontend-i18n';
import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Form, Input, Select } from 'antd';
import {
  LocodeAuthDialogShell,
  LocodeCaptchaPreview,
  buildFieldLabel,
} from './locode-auth-dialog-shared';

export interface LocodeLdapDirectoryOption {
  directoryId: string;
  directoryName: string;
}

export interface LocodeLoginDialogProps {
  captchaEnabled?: boolean;
  loginConfigLoading?: boolean;
  open: boolean;
  loading?: boolean;
  onClose?: () => void;
  refreshSeed?: string | number;
  onSubmit: (payload: {
    username: string;
    password: string;
    checkCode?: string;
    autoLogin?: boolean;
    mode: 'password' | 'ldap';
    directoryId?: string;
  }) => Promise<void>;
  onRefreshCaptcha: () => Promise<string>;
  ldapDirectories?: LocodeLdapDirectoryOption[];
  ldapDirectoriesLoading?: boolean;
  initialUsername?: string | undefined;
  onOpenRegister?: () => void;
  onOpenForgotPassword?: () => void;
}

type LoginTabKey = 'password' | 'ldap';

const LOCODE_CACHE_KEY = 'locode2_store';
const LOCODE_LOGIN_MODE_KEY = 'loginMode';
const DEFAULT_LOCODE_LOGIN_MODE: LoginTabKey = 'ldap';

export function normalizeLocodeLoginMode(value: unknown): LoginTabKey {
  return value === 'password' ? 'password' : DEFAULT_LOCODE_LOGIN_MODE;
}

function readLocodeLoginMode(): LoginTabKey {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_LOCODE_LOGIN_MODE;
  }
  try {
    const cache = JSON.parse(localStorage.getItem(LOCODE_CACHE_KEY) || '{}') as Record<
      string,
      unknown
    >;
    return normalizeLocodeLoginMode(cache[LOCODE_LOGIN_MODE_KEY]);
  } catch {
    return DEFAULT_LOCODE_LOGIN_MODE;
  }
}

function writeLocodeLoginMode(mode: LoginTabKey): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    const cache = JSON.parse(localStorage.getItem(LOCODE_CACHE_KEY) || '{}') as Record<
      string,
      unknown
    >;
    localStorage.setItem(
      LOCODE_CACHE_KEY,
      JSON.stringify({ ...cache, [LOCODE_LOGIN_MODE_KEY]: mode }),
    );
  } catch {
    try {
      localStorage.setItem(LOCODE_CACHE_KEY, JSON.stringify({ [LOCODE_LOGIN_MODE_KEY]: mode }));
    } catch {
      // Ignore storage failures so login remains usable when browser storage is unavailable.
    }
  }
}

export function LocodeLoginDialog({
  captchaEnabled = true,
  loginConfigLoading = false,
  open,
  loading = false,
  onSubmit,
  onRefreshCaptcha,
  ldapDirectories = [],
  ldapDirectoriesLoading = false,
  refreshSeed,
  initialUsername,
  onOpenRegister,
  onOpenForgotPassword,
}: LocodeLoginDialogProps) {
  usePreviewLocale();
  const [activeTab, setActiveTab] = useState<LoginTabKey>(() => readLocodeLoginMode());
  const [passwordForm] = Form.useForm();
  useLocaleFormErrors(passwordForm);
  const [ldapForm] = Form.useForm();
  useLocaleFormErrors(ldapForm);
  const [captchaUrl, setCaptchaUrl] = useState<string>();
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string>();

  const refreshCaptcha = useMemo(
    () => async () => {
      if (!captchaEnabled || loginConfigLoading) return;
      setCaptchaLoading(true);
      try {
        const url = await onRefreshCaptcha();
        setCaptchaUrl(url);
      } finally {
        setCaptchaLoading(false);
      }
    },
    [onRefreshCaptcha, captchaEnabled, loginConfigLoading],
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    void refreshCaptcha();
  }, [open, refreshCaptcha, refreshSeed]);

  useEffect(() => {
    writeLocodeLoginMode(activeTab);
  }, [activeTab]);

  useEffect(() => {
    setSubmitError(undefined);
  }, [activeTab]);

  useEffect(() => {
    if (!initialUsername) {
      return;
    }
    passwordForm.setFieldValue('username', initialUsername);
  }, [initialUsername, passwordForm]);

  useEffect(() => {
    if (activeTab !== 'ldap') {
      return;
    }
    const currentValue = ldapForm.getFieldValue('directoryId');
    const firstDirectory = ldapDirectories[0];
    if (!currentValue && firstDirectory) {
      ldapForm.setFieldValue('directoryId', firstDirectory.directoryId);
    }
  }, [activeTab, ldapDirectories, ldapForm]);

  const handleSubmit = async (mode: LoginTabKey) => {
    setSubmitError(undefined);
    const form = mode === 'password' ? passwordForm : ldapForm;
    try {
      const values = await form.validateFields();
      await onSubmit({
        username: values.username,
        password: values.password,
        ...(captchaEnabled && values.checkCode ? { checkCode: values.checkCode } : {}),
        autoLogin: Boolean(values.autoLogin),
        mode,
        ...(mode === 'ldap' && values.directoryId ? { directoryId: values.directoryId } : {}),
      });
      form.resetFields(['password', 'checkCode']);
    } catch (error: unknown) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return;
      }
      setSubmitError(
        error instanceof Error && error.message ? error.message : previewText('loginFailedRetry'),
      );
      void refreshCaptcha();
    }
  };

  const renderForm = (mode: LoginTabKey) => {
    const isPasswordMode = mode === 'password';
    const form = isPasswordMode ? passwordForm : ldapForm;
    return (
      <Form
        key={mode}
        form={form}
        layout="vertical"
        requiredMark={false}
        onFinish={() => void handleSubmit(mode)}
      >
        {!isPasswordMode ? (
          <Form.Item
            label={buildFieldLabel(previewText('enterpriseDirectory'))}
            name="directoryId"
            rules={[
              {
                required: true,
                get message() {
                  return previewText('selectAnEnterpriseDirectory');
                },
              },
            ]}
          >
            <Select
              placeholder={
                ldapDirectoriesLoading
                  ? previewText('loadingEnterpriseDirectories')
                  : previewText('selectAnEnterpriseDirectory')
              }
              loading={ldapDirectoriesLoading}
              options={ldapDirectories.map((item) => ({
                value: item.directoryId,
                label: item.directoryName,
              }))}
              className="locode-login-input locode-login-select"
              disabled={ldapDirectoriesLoading || ldapDirectories.length === 0}
            />
          </Form.Item>
        ) : null}

        <Form.Item
          label={buildFieldLabel(previewText('loginName'))}
          name="username"
          rules={[
            {
              required: true,
              get message() {
                return previewText('enterYourLoginName');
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
          label={buildFieldLabel(previewText('password'))}
          name="password"
          rules={[
            {
              required: true,
              get message() {
                return previewText('enterYourPassword');
              },
            },
          ]}
        >
          <Input.Password
            placeholder={previewText('enterYourPassword')}
            autoComplete="current-password"
            className="locode-login-input"
          />
        </Form.Item>

        {captchaEnabled && !loginConfigLoading && (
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
        )}

        <Form.Item
          name="autoLogin"
          valuePropName="checked"
          initialValue
          className="locode-login-form-item--checkbox"
        >
          <Checkbox className="locode-login-checkbox">{previewText('rememberMe')}</Checkbox>
        </Form.Item>

        <Button
          htmlType="submit"
          type="primary"
          block
          size="large"
          loading={loading || loginConfigLoading}
          className="locode-login-button"
        >
          {previewText('signIn')}
        </Button>

        {(onOpenForgotPassword || onOpenRegister) && (
          <div className="locode-login-entry-actions">
            {onOpenForgotPassword ? (
              <button type="button" className="locode-login-link" onClick={onOpenForgotPassword}>
                {previewText('forgotPassword')}
              </button>
            ) : (
              <span />
            )}
            {onOpenRegister ? (
              <button type="button" className="locode-login-link" onClick={onOpenRegister}>
                {previewText('register')}
              </button>
            ) : null}
          </div>
        )}
      </Form>
    );
  };

  return (
    <LocodeAuthDialogShell title={previewText('locodeSignIn')} error={submitError}>
      <div className="locode-login-tabs">
        <button
          type="button"
          onClick={() => setActiveTab('password')}
          className={`locode-login-tab${activeTab === 'password' ? ' is-active' : ''}`}
        >
          {previewText('personalSignIn')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ldap')}
          className={`locode-login-tab${activeTab === 'ldap' ? ' is-active' : ''}`}
        >
          {previewText('enterpriseSignIn')}
        </button>
      </div>

      <div>{renderForm(activeTab)}</div>
    </LocodeAuthDialogShell>
  );
}
