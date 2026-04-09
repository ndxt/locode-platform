import { useEffect, useMemo, useState } from 'react';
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
}

type LoginTabKey = 'password' | 'ldap';

const inputStyle: React.CSSProperties = {
  height: 42,
  borderRadius: 8,
  fontSize: 14,
  background: 'var(--color-bg-panel)',
  borderColor: 'var(--color-border-ide)',
  color: 'var(--color-text-primary)',
};

export function LocodeLoginDialog({
  open,
  loading = false,
  onSubmit,
  onRefreshCaptcha,
  ldapDirectories = [],
  ldapDirectoriesLoading = false,
}: LocodeLoginDialogProps) {
  const [activeTab, setActiveTab] = useState<LoginTabKey>('password');
  const [passwordForm] = Form.useForm();
  const [ldapForm] = Form.useForm();
  const [captchaUrl, setCaptchaUrl] = useState<string>();
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string>();

  const refreshCaptcha = useMemo(() => async () => {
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
  }, [onRefreshCaptcha]);

  useEffect(() => {
    if (!open) {
      return;
    }
    void refreshCaptcha();
  }, [activeTab, open, refreshCaptcha]);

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
    <Form key="passwordForm" form={passwordForm} layout="vertical" requiredMark={false}>
      <Form.Item
        label={<span style={{ color: 'var(--color-text-secondary)', fontWeight: 500, fontSize: 13 }}>登录名</span>}
        name="username"
        rules={[{ required: true, message: '请输入登录名' }]}
      >
        <Input placeholder="请输入登录名" autoComplete="username" style={inputStyle} />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: 'var(--color-text-secondary)', fontWeight: 500, fontSize: 13 }}>密码</span>}
        name="password"
        rules={[{ required: true, message: '请输入密码' }]}
      >
        <Input.Password placeholder="请输入密码" autoComplete="current-password" style={inputStyle} />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: 'var(--color-text-secondary)', fontWeight: 500, fontSize: 13 }}>验证码</span>}
        name="checkCode"
        rules={[{ required: true, message: '请输入验证码' }]}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
          <Input
            placeholder="请输入验证码"
            autoComplete="off"
            style={{ ...inputStyle, flex: 1 }}
          />
          <button
            type="button"
            onClick={() => void refreshCaptcha()}
            style={{
              width: 120,
              height: 42,
              borderRadius: 8,
              border: '1px solid var(--color-border-ide)',
              background: 'var(--color-bg-activity-bar)',
              overflow: 'hidden',
              cursor: 'pointer',
              padding: 0,
              flexShrink: 0,
            }}
          >
            {captchaLoading ? (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Spin size="small" />
              </div>
            ) : captchaUrl ? (
              <img
                src={captchaUrl}
                alt="验证码"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-primary)', fontSize: 12, fontWeight: 600 }}>
                点击刷新
              </div>
            )}
          </button>
        </div>
      </Form.Item>

      <Form.Item name="autoLogin" valuePropName="checked" initialValue style={{ marginBottom: 20 }}>
        <Checkbox style={{ color: 'var(--color-text-secondary)', fontSize: 13 }}>记住我</Checkbox>
      </Form.Item>

      <Button
        type="primary"
        block
        size="large"
        loading={loading}
        onClick={() => void handleSubmit('password')}
        style={{ height: 42, borderRadius: 8, fontWeight: 600, fontSize: 14 }}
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
      initialValues={{
        directoryId: ldapDirectories[0]?.directoryId,
      }}
    >
      <Form.Item
        label={<span style={{ color: 'var(--color-text-secondary)', fontWeight: 500, fontSize: 13 }}>企业目录</span>}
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
          style={{ width: '100%' }}
          disabled={ldapDirectoriesLoading || ldapDirectories.length === 0}
          size="large"
        />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: 'var(--color-text-secondary)', fontWeight: 500, fontSize: 13 }}>登录名</span>}
        name="username"
        rules={[{ required: true, message: '请输入登录名' }]}
      >
        <Input placeholder="请输入登录名" autoComplete="username" style={inputStyle} />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: 'var(--color-text-secondary)', fontWeight: 500, fontSize: 13 }}>密码</span>}
        name="password"
        rules={[{ required: true, message: '请输入密码' }]}
      >
        <Input.Password placeholder="请输入密码" autoComplete="current-password" style={inputStyle} />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: 'var(--color-text-secondary)', fontWeight: 500, fontSize: 13 }}>验证码</span>}
        name="checkCode"
        rules={[{ required: true, message: '请输入验证码' }]}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
          <Input
            placeholder="请输入验证码"
            autoComplete="off"
            style={{ ...inputStyle, flex: 1 }}
          />
          <button
            type="button"
            onClick={() => void refreshCaptcha()}
            style={{
              width: 120,
              height: 42,
              borderRadius: 8,
              border: '1px solid var(--color-border-ide)',
              background: 'var(--color-bg-activity-bar)',
              overflow: 'hidden',
              cursor: 'pointer',
              padding: 0,
              flexShrink: 0,
            }}
          >
            {captchaLoading ? (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Spin size="small" />
              </div>
            ) : captchaUrl ? (
              <img
                src={captchaUrl}
                alt="验证码"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-primary)', fontSize: 12, fontWeight: 600 }}>
                点击刷新
              </div>
            )}
          </button>
        </div>
      </Form.Item>

      <Form.Item name="autoLogin" valuePropName="checked" initialValue style={{ marginBottom: 20 }}>
        <Checkbox style={{ color: 'var(--color-text-secondary)', fontSize: 13 }}>记住我</Checkbox>
      </Form.Item>

      <Button
        type="primary"
        block
        size="large"
        loading={loading}
        onClick={() => void handleSubmit('ldap')}
        style={{ height: 42, borderRadius: 8, fontWeight: 600, fontSize: 14 }}
      >
        登录
      </Button>
    </Form>
  );

  return (
    <ConfigProvider theme={{ algorithm: theme.darkAlgorithm }}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          overflow: 'hidden',
          background: 'var(--color-bg-editor)',
          color: 'var(--color-text-primary)',
          borderRadius: 12,
          boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
          border: '1px solid var(--color-border-ide)',
        }}
      >
        <style>{`
          input:-webkit-autofill,
          input:-webkit-autofill:hover, 
          input:-webkit-autofill:focus, 
          input:-webkit-autofill:active {
            -webkit-box-shadow: 0 0 0 30px var(--color-bg-panel) inset !important;
            -webkit-text-fill-color: var(--color-text-primary) !important;
            transition: background-color 5000s ease-in-out 0s;
          }
        `}</style>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: '1px solid var(--color-border-ide)',
            background: 'var(--color-bg-panel)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#ff5f56' }} />
            <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#ffbd2e' }} />
            <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#27c93f' }} />
          </div>
          <div style={{ flex: 1, textAlign: 'center', fontSize: 13, color: 'var(--color-text-secondary)', fontWeight: 600 }}>
            乐扣登录
          </div>
          <div style={{ width: 48 }} />
        </div>

        <div
          style={{
            minHeight: 460,
          }}
        >
          <div className="p-8 pb-4">
          {submitError ? (
            <Alert
              style={{ marginBottom: 20, borderRadius: 8 }}
              type="error"
              showIcon
              message={submitError}
            />
          ) : null}

          <div style={{ display: 'flex', borderBottom: '1px solid var(--color-border-ide)', marginBottom: 20 }}>
            <button
              type="button"
              onClick={() => setActiveTab('password')}
              style={{
                flex: 1,
                height: 40,
                background: 'transparent',
                border: 'none',
                borderBottom: activeTab === 'password' ? '2px solid var(--color-primary)' : '2px solid transparent',
                color: activeTab === 'password' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                fontWeight: 600,
                fontSize: 15,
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
                height: 40,
                background: 'transparent',
                border: 'none',
                borderBottom: activeTab === 'ldap' ? '2px solid var(--color-primary)' : '2px solid transparent',
                color: activeTab === 'ldap' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                fontWeight: 600,
                fontSize: 15,
                cursor: 'pointer',
                transition: 'all 0.2s',
                margin: 0,
                padding: 0,
              }}
            >
              企业登录
            </button>
          </div>

          <div>
            {activeTab === 'password' ? passwordPanel : ldapPanel}
          </div>
        </div>
        </div>
      </div>
    </ConfigProvider>
  );
}
