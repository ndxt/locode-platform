import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Form, Input, Select, Spin, ConfigProvider, theme } from 'antd';

export interface LocodeLdapDirectoryOption {
  directoryId: string;
  directoryName: string;
}

export interface LocodeLoginDialogProps {
  open: boolean;
  loading?: boolean;
  onClose?: () => void;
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
  themeMode?: 'light' | 'dark';
}

type LoginTabKey = 'password' | 'ldap';

const LOCODE_CACHE_KEY = 'locode2_store';
const LOCODE_LOGIN_MODE_KEY = 'loginMode';
const DEFAULT_LOCODE_LOGIN_MODE: LoginTabKey = 'ldap';

const inputStyle: React.CSSProperties = {
  height: 34,
  borderRadius: 6,
  fontSize: 13,
  background: 'var(--bg-panel)',
  borderColor: 'var(--border-ide)',
  color: 'var(--text-primary)',
};

const errorMessageStyle: React.CSSProperties = {
  color: '#b42318',
  fontWeight: 600,
  lineHeight: 1.4,
};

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
  open,
  loading = false,
  onSubmit,
  onRefreshCaptcha,
  ldapDirectories = [],
  ldapDirectoriesLoading = false,
  themeMode = 'light',
}: LocodeLoginDialogProps) {
  const [activeTab, setActiveTab] = useState<LoginTabKey>(() => readLocodeLoginMode());
  const [passwordForm] = Form.useForm();
  const [ldapForm] = Form.useForm();
  const [captchaUrl, setCaptchaUrl] = useState<string>();
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  const captchaInitializedRef = useRef(false);

  const refreshCaptcha = useMemo(
    () => async () => {
      setCaptchaLoading(true);
      try {
        const url = await onRefreshCaptcha();
        setCaptchaUrl((previous) => {
          if (previous?.startsWith('blob:')) {
            URL.revokeObjectURL(previous);
          }
          return url;
        });
      } finally {
        setCaptchaLoading(false);
      }
    },
    [onRefreshCaptcha],
  );

  useEffect(() => {
    if (!open) {
      captchaInitializedRef.current = false;
      return;
    }
    if (captchaInitializedRef.current) {
      return;
    }
    captchaInitializedRef.current = true;
    void refreshCaptcha();
  }, [open, refreshCaptcha]);

  useEffect(() => {
    writeLocodeLoginMode(activeTab);
  }, [activeTab]);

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

  useEffect(() => {
    return () => {
      if (captchaUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(captchaUrl);
      }
    };
  }, [captchaUrl]);

  const handleSubmit = async (mode: LoginTabKey) => {
    setSubmitError(undefined);
    const form = mode === 'password' ? passwordForm : ldapForm;
    try {
      const values = await form.validateFields();
      await onSubmit({
        username: values.username,
        password: values.password,
        ...(values.checkCode ? { checkCode: values.checkCode } : {}),
        autoLogin: Boolean(values.autoLogin),
        mode,
        ...(mode === 'ldap' && values.directoryId ? { directoryId: values.directoryId } : {}),
      });
      form.resetFields(['password', 'checkCode']);
    } catch (error: any) {
      if (error?.errorFields) {
        return;
      }
      setSubmitError(error instanceof Error && error.message ? error.message : '登录失败，请重试');
      void refreshCaptcha();
    }
  };

  const passwordPanel = (
    <Form
      key="passwordForm"
      form={passwordForm}
      layout="vertical"
      requiredMark={false}
      onFinish={() => void handleSubmit('password')}
    >
      <Form.Item
        label={
          <span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 12 }}>
            登录名
          </span>
        }
        name="username"
        rules={[{ required: true, message: '请输入登录名' }]}
      >
        <Input placeholder="请输入登录名" autoComplete="username" style={inputStyle} />
      </Form.Item>

      <Form.Item
        label={
          <span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 12 }}>
            密码
          </span>
        }
        name="password"
        rules={[{ required: true, message: '请输入密码' }]}
      >
        <Input.Password
          placeholder="请输入密码"
          autoComplete="current-password"
          style={inputStyle}
        />
      </Form.Item>

      <Form.Item
        label={
          <span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 12 }}>
            验证码
          </span>
        }
        name="checkCode"
        rules={[{ required: true, message: '请输入验证码' }]}
      >
        <Input
          placeholder="请输入验证码"
          autoComplete="off"
          style={inputStyle}
          suffix={
            <button
              type="button"
              onClick={() => void refreshCaptcha()}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 80,
                height: 26,
                border: 'none',
                background: 'transparent',
                overflow: 'hidden',
                cursor: 'pointer',
                padding: 0,
                borderRadius: 4,
              }}
            >
              {captchaLoading ? (
                <Spin size="small" />
              ) : captchaUrl ? (
                <img
                  src={captchaUrl}
                  alt="验证码"
                  style={{ height: '100%', objectFit: 'contain' }}
                />
              ) : (
                <span style={{ color: 'var(--primary)', fontSize: 11, fontWeight: 600 }}>
                  点击刷新
                </span>
              )}
            </button>
          }
        />
      </Form.Item>

      <Form.Item name="autoLogin" valuePropName="checked" initialValue style={{ marginBottom: 14 }}>
        <Checkbox style={{ color: 'var(--text-secondary)', fontSize: 13 }}>记住我</Checkbox>
      </Form.Item>

      <Button
        htmlType="submit"
        type="primary"
        block
        size="large"
        loading={loading}
        style={{ height: 34, borderRadius: 6, fontWeight: 600, fontSize: 13 }}
      >
        登录
      </Button>
    </Form>
  );

  const ldapPanel = (
    <Form
      key="ldapForm"
      form={ldapForm}
      layout="vertical"
      requiredMark={false}
      onFinish={() => void handleSubmit('ldap')}
      initialValues={{
        directoryId: ldapDirectories[0]?.directoryId,
      }}
    >
      <Form.Item
        label={
          <span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 12 }}>
            企业目录
          </span>
        }
        name="directoryId"
        rules={[{ required: true, message: '请选择企业目录' }]}
      >
        <Select
          placeholder={ldapDirectoriesLoading ? '正在加载企业目录...' : '请选择企业目录'}
          loading={ldapDirectoriesLoading}
          options={ldapDirectories.map((item) => ({
            value: item.directoryId,
            label: item.directoryName,
          }))}
          style={{ ...inputStyle, width: '100%' }}
          disabled={ldapDirectoriesLoading || ldapDirectories.length === 0}
        />
      </Form.Item>

      <Form.Item
        label={
          <span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 12 }}>
            登录名
          </span>
        }
        name="username"
        rules={[{ required: true, message: '请输入登录名' }]}
      >
        <Input placeholder="请输入登录名" autoComplete="username" style={inputStyle} />
      </Form.Item>

      <Form.Item
        label={
          <span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 12 }}>
            密码
          </span>
        }
        name="password"
        rules={[{ required: true, message: '请输入密码' }]}
      >
        <Input.Password
          placeholder="请输入密码"
          autoComplete="current-password"
          style={inputStyle}
        />
      </Form.Item>

      <Form.Item
        label={
          <span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 12 }}>
            验证码
          </span>
        }
        name="checkCode"
        rules={[{ required: true, message: '请输入验证码' }]}
      >
        <Input
          placeholder="请输入验证码"
          autoComplete="off"
          style={inputStyle}
          suffix={
            <button
              type="button"
              onClick={() => void refreshCaptcha()}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 80,
                height: 26,
                border: 'none',
                background: 'transparent',
                overflow: 'hidden',
                cursor: 'pointer',
                padding: 0,
                borderRadius: 4,
              }}
            >
              {captchaLoading ? (
                <Spin size="small" />
              ) : captchaUrl ? (
                <img
                  src={captchaUrl}
                  alt="验证码"
                  style={{ height: '100%', objectFit: 'contain' }}
                />
              ) : (
                <span style={{ color: 'var(--primary)', fontSize: 11, fontWeight: 600 }}>
                  点击刷新
                </span>
              )}
            </button>
          }
        />
      </Form.Item>

      <Form.Item name="autoLogin" valuePropName="checked" initialValue style={{ marginBottom: 14 }}>
        <Checkbox style={{ color: 'var(--text-secondary)', fontSize: 13 }}>记住我</Checkbox>
      </Form.Item>

      <Button
        htmlType="submit"
        type="primary"
        block
        size="large"
        loading={loading}
        style={{ height: 34, borderRadius: 6, fontWeight: 600, fontSize: 13 }}
      >
        登录
      </Button>
    </Form>
  );

  const antdThemeAlgorithm = themeMode === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm;
  const shellStyle: React.CSSProperties =
    themeMode === 'dark'
      ? {
          background: 'rgba(8, 12, 22, 0)',
          backdropFilter: 'blur(10px) saturate(140%)',
          WebkitBackdropFilter: 'blur(10px) saturate(140%)',
          border: '1px solid rgba(148, 163, 184, 0.22)',
          boxShadow: '0 24px 72px rgba(0, 0, 0, 0.36)',
        }
      : {
          background: 'rgba(255, 255, 255, 0)',
          backdropFilter: 'blur(10px) saturate(132%)',
          WebkitBackdropFilter: 'blur(10px) saturate(132%)',
          border: '1px solid rgba(203, 213, 225, 0.62)',
          boxShadow: '0 22px 64px rgba(71, 85, 105, 0.2)',
        };
  const headerStyle: React.CSSProperties =
    themeMode === 'dark'
      ? {
          borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
          background: 'rgba(8, 12, 22, 0)',
        }
      : {
          borderBottom: '1px solid rgba(203, 213, 225, 0.56)',
          background: 'rgba(255, 255, 255, 0)',
        };

  return (
    <ConfigProvider theme={{ algorithm: antdThemeAlgorithm }}>
      <div
        className={`theme-${themeMode}`}
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: 400,
          overflow: 'hidden',
          color: 'var(--text-primary)',
          borderRadius: 12,
          ...shellStyle,
        }}
      >
        <style>{`
          input:-webkit-autofill,
          input:-webkit-autofill:hover, 
          input:-webkit-autofill:focus, 
          input:-webkit-autofill:active {
            -webkit-box-shadow: 0 0 0 30px var(--bg-panel) inset !important;
            -webkit-text-fill-color: var(--text-primary) !important;
            transition: background-color 5000s ease-in-out 0s;
          }
        `}</style>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            ...headerStyle,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#ff5f56' }} />
            <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#ffbd2e' }} />
            <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#27c93f' }} />
          </div>
          <div
            style={{
              flex: 1,
              textAlign: 'center',
              fontSize: 13,
              color: 'var(--text-secondary)',
              fontWeight: 600,
            }}
          >
            乐扣登录
          </div>
          <div style={{ width: 48 }} />
        </div>

        <div
          style={{
            minHeight: 380,
          }}
        >
          <div className="p-5">
            {submitError ? (
              <Alert
                style={{ marginBottom: 20, borderRadius: 8 }}
                type="error"
                showIcon
                message={<span style={errorMessageStyle}>{submitError}</span>}
              />
            ) : null}

            <div
              style={{
                display: 'flex',
                borderBottom: '1px solid var(--border-ide)',
                marginBottom: 14,
              }}
            >
              <button
                type="button"
                onClick={() => setActiveTab('password')}
                style={{
                  flex: 1,
                  height: 36,
                  background: 'transparent',
                  border: 'none',
                  borderBottom:
                    activeTab === 'password' ? '2px solid var(--primary)' : '2px solid transparent',
                  color: activeTab === 'password' ? 'var(--primary)' : 'var(--text-secondary)',
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  margin: 0,
                  padding: 0,
                }}
              >
                个人登录
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ldap')}
                style={{
                  flex: 1,
                  height: 36,
                  background: 'transparent',
                  border: 'none',
                  borderBottom:
                    activeTab === 'ldap' ? '2px solid var(--primary)' : '2px solid transparent',
                  color: activeTab === 'ldap' ? 'var(--primary)' : 'var(--text-secondary)',
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  margin: 0,
                  padding: 0,
                }}
              >
                企业登录
              </button>
            </div>

            <div>{activeTab === 'password' ? passwordPanel : ldapPanel}</div>
          </div>
        </div>
      </div>
    </ConfigProvider>
  );
}
