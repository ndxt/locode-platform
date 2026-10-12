/// <reference types="vite/client" />
import { ApplicationsLanguageSelector } from '../../../locale';

import { applicationsText } from '../../../i18n';
import { useCurrentLocale } from '@shenbi/i18n';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, ConfigProvider, Form, Input, Radio, Select } from 'antd';
import type { RadioChangeEvent } from 'antd';
import { LockOutlined, SafetyOutlined, UserOutlined } from '@ant-design/icons';
import './styles.css';

export type LoginMode = 'password' | 'ldap';

export interface LoginFormValues {
  username: string;
  password: string;
  checkCode?: string;
  mode: LoginMode;
  directoryId?: string;
}

export interface LoginDirectoryOption {
  directoryId: string;
  directoryName: string;
}

export interface LoginDirectoryModeConfig {
  /** 目录登录模式显示名称（单选项、下拉、校验提示），默认"活动目录" */
  label?: string;
  /** 隐藏整个登录方式切换（如租户无可登录目录时，只剩普通账号密码表单） */
  hidden?: boolean;
  /** 初始选中的登录模式，覆盖 localStorage 缓存与环境变量默认值 */
  initialMode?: LoginMode;
}

export interface LoginPageProps {
  captchaEnabled?: boolean;
  loginConfigLoading?: boolean;
  appName?: string | undefined;
  loadCaptcha: () => Promise<string>;
  onLogin: (values: LoginFormValues) => Promise<void>;
  ldapDirectories?: readonly LoginDirectoryOption[];
  ldapDirectoriesLoading?: boolean;
  /** 目录登录模式的展示与可用性配置（企业登录场景）；缺省时保持"活动目录"默认行为 */
  directoryMode?: LoginDirectoryModeConfig | undefined;
}

type LoginFields = Omit<LoginFormValues, 'mode'>;

const LOGIN_CACHE_KEY = 'locode2_store';
const LOGIN_MODE_CACHE_KEY = 'loginMode';
const DEFAULT_LOGIN_MODE: LoginMode = 'ldap';
const EMPTY_LDAP_DIRECTORIES: readonly LoginDirectoryOption[] = [];

function parseLoginMode(value: unknown): LoginMode | undefined {
  return value === 'password' || value === 'ldap' ? value : undefined;
}

function readConfiguredLoginMode(): LoginMode {
  const configuredValue = import.meta.env.VITE_APPLICATIONS_DEFAULT_LOGIN_MODE;
  const configuredMode = parseLoginMode(configuredValue);
  if (configuredMode) {
    return configuredMode;
  }
  if (typeof configuredValue === 'string' && configuredValue.trim()) {
    console.warn(
      `Invalid VITE_APPLICATIONS_DEFAULT_LOGIN_MODE "${configuredValue}"; falling back to "ldap".`,
    );
  }
  return DEFAULT_LOGIN_MODE;
}

function readLoginMode(): LoginMode {
  if (typeof localStorage === 'undefined') {
    return readConfiguredLoginMode();
  }
  try {
    const cache = JSON.parse(localStorage.getItem(LOGIN_CACHE_KEY) || '{}') as unknown;
    if (cache && typeof cache === 'object' && !Array.isArray(cache)) {
      const storedMode = parseLoginMode((cache as Record<string, unknown>)[LOGIN_MODE_CACHE_KEY]);
      if (storedMode) {
        return storedMode;
      }
    }
  } catch {
    // Ignore malformed cache data and use the configured default.
  }
  return readConfiguredLoginMode();
}

function writeLoginMode(mode: LoginMode): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    const parsed = JSON.parse(localStorage.getItem(LOGIN_CACHE_KEY) || '{}') as unknown;
    const cache =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    localStorage.setItem(
      LOGIN_CACHE_KEY,
      JSON.stringify({ ...cache, [LOGIN_MODE_CACHE_KEY]: mode }),
    );
  } catch {
    try {
      localStorage.setItem(LOGIN_CACHE_KEY, JSON.stringify({ [LOGIN_MODE_CACHE_KEY]: mode }));
    } catch {
      // Ignore storage failures so login remains usable.
    }
  }
}

export function LoginPage({
  captchaEnabled = true,
  loginConfigLoading = false,
  appName,
  loadCaptcha,
  onLogin,
  ldapDirectories = EMPTY_LDAP_DIRECTORIES,
  ldapDirectoriesLoading = false,
  directoryMode,
}: LoginPageProps) {
  useCurrentLocale();
  const [form] = Form.useForm<LoginFields>();
  const directoryLabel = directoryMode?.label ?? applicationsText('activeDirectory');
  const directoryModeHidden = directoryMode?.hidden ?? false;
  const [mode, setMode] = useState<LoginMode>(() => {
    if (directoryModeHidden) {
      return 'password';
    }
    return directoryMode?.initialMode ?? readLoginMode();
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captchaUrl, setCaptchaUrl] = useState<string | null>(null);
  const captchaRequestIdRef = useRef(0);
  const autoSelectedDirectoryIdRef = useRef<string | undefined>(undefined);

  const refreshCaptcha = useCallback(async () => {
    if (!captchaEnabled || loginConfigLoading) return;
    const requestId = ++captchaRequestIdRef.current;
    try {
      const url = await loadCaptcha();
      if (captchaRequestIdRef.current === requestId) {
        setCaptchaUrl(url);
      }
    } catch {
      // ignore captcha load failure
    }
  }, [captchaEnabled, loginConfigLoading, loadCaptcha]);

  useEffect(() => {
    void refreshCaptcha();
    return () => {
      captchaRequestIdRef.current += 1;
    };
  }, [refreshCaptcha]);

  useEffect(() => {
    writeLoginMode(mode);
    setError(null);
  }, [mode]);

  useEffect(() => {
    if (directoryModeHidden && mode === 'ldap') {
      setMode('password');
    }
  }, [directoryModeHidden, mode]);

  useEffect(() => {
    if (mode !== 'ldap') {
      return;
    }

    const selectedDirectoryId = form.getFieldValue('directoryId');
    if (ldapDirectories.length === 1) {
      const onlyDirectory = ldapDirectories[0];
      if (!onlyDirectory) {
        return;
      }
      if (selectedDirectoryId !== onlyDirectory.directoryId) {
        form.setFieldValue('directoryId', onlyDirectory.directoryId);
      }
      autoSelectedDirectoryIdRef.current = onlyDirectory.directoryId;
      return;
    }

    if (
      selectedDirectoryId &&
      (selectedDirectoryId === autoSelectedDirectoryIdRef.current ||
        !ldapDirectories.some((item) => item.directoryId === selectedDirectoryId))
    ) {
      form.resetFields(['directoryId']);
    }
    autoSelectedDirectoryIdRef.current = undefined;
  }, [form, ldapDirectories, mode]);

  const handleModeChange = (event: RadioChangeEvent) => {
    setMode(event.target.value as LoginMode);
  };

  const handleFinish = async (values: LoginFields) => {
    setError(null);
    setLoading(true);
    try {
      await onLogin({
        username: values.username,
        password: values.password,
        ...(captchaEnabled && values.checkCode ? { checkCode: values.checkCode } : {}),
        mode,
        ...(mode === 'ldap' && values.directoryId ? { directoryId: values.directoryId } : {}),
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : applicationsText('signInFailedPleaseTryAgain');
      setError(msg);
      form.setFieldValue('checkCode', '');
      void refreshCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <ConfigProvider theme={{ token: { colorPrimary: '#1677ff', borderRadius: 8 } }}>
      <div className="login-page">
        <div className="login-card">
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
            <ApplicationsLanguageSelector />
          </div>
          <div className="login-header">
            <img
              alt={applicationsText('logo')}
              className="login-logo"
              src="/locode/logo.png"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <h1 className="login-title">{appName ?? applicationsText('locodePlatform')}</h1>
            <p className="login-subtitle">{applicationsText('signInToYourAccount')}</p>
          </div>

          {error ? (
            <Alert
              closable
              message={error}
              showIcon
              style={{ marginBottom: 20 }}
              type="error"
              onClose={() => setError(null)}
            />
          ) : null}

          <Form
            autoComplete="off"
            form={form}
            layout="vertical"
            requiredMark={false}
            size="large"
            onFinish={handleFinish}
          >
            {directoryModeHidden ? null : (
              <div className="login-mode-switch">
                <Radio.Group
                  buttonStyle="solid"
                  optionType="button"
                  options={[
                    { label: applicationsText('accountAndPassword'), value: 'password' },
                    { label: directoryLabel, value: 'ldap' },
                  ]}
                  value={mode}
                  onChange={handleModeChange}
                />
              </div>
            )}

            {mode === 'ldap' ? (
              <Form.Item
                name="directoryId"
                rules={[
                  {
                    required: true,
                    message: applicationsText('selectDirectory', { value0: directoryLabel }),
                  },
                ]}
              >
                <Select
                  aria-label={directoryLabel}
                  disabled={ldapDirectoriesLoading || ldapDirectories.length === 0}
                  loading={ldapDirectoriesLoading}
                  options={ldapDirectories.map((item) => ({
                    label: item.directoryName,
                    value: item.directoryId,
                  }))}
                  placeholder={
                    ldapDirectoriesLoading
                      ? applicationsText('loadingDirectory', { value0: directoryLabel })
                      : applicationsText('selectDirectory', { value0: directoryLabel })
                  }
                />
              </Form.Item>
            ) : null}

            <Form.Item
              name="username"
              rules={[{ required: true, message: applicationsText('enterYourAccount') }]}
            >
              <Input
                autoComplete="username"
                placeholder={applicationsText('account')}
                prefix={<UserOutlined style={{ color: '#9ca3af' }} />}
              />
            </Form.Item>

            <Form.Item
              name="password"
              rules={[{ required: true, message: applicationsText('enterYourPassword') }]}
            >
              <Input.Password
                autoComplete="current-password"
                placeholder={applicationsText('password')}
                prefix={<LockOutlined style={{ color: '#9ca3af' }} />}
              />
            </Form.Item>

            {captchaEnabled && !loginConfigLoading && (
              <Form.Item
                name="checkCode"
                rules={[{ required: true, message: applicationsText('enterTheVerificationCode') }]}
              >
                <div className="login-captcha-row">
                  <Input
                    autoComplete="off"
                    placeholder={applicationsText('verificationCode')}
                    prefix={<SafetyOutlined style={{ color: '#9ca3af' }} />}
                  />
                  {captchaUrl ? (
                    <img
                      alt={applicationsText('verificationCode')}
                      className="login-captcha-img"
                      src={captchaUrl}
                      title={applicationsText('refreshTheVerificationCode')}
                      onClick={() => void refreshCaptcha()}
                    />
                  ) : (
                    <div
                      className="login-captcha-img"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 12,
                        color: '#9ca3af',
                      }}
                      onClick={() => void refreshCaptcha()}
                    >
                      {applicationsText('loading')}
                    </div>
                  )}
                </div>
              </Form.Item>
            )}

            <Form.Item style={{ marginBottom: 0 }}>
              <Button
                block
                className="login-submit-btn"
                htmlType="submit"
                loading={loading || loginConfigLoading}
                type="primary"
              >
                {applicationsText('signIn')}
              </Button>
            </Form.Item>
          </Form>
        </div>
      </div>
    </ConfigProvider>
  );
}
