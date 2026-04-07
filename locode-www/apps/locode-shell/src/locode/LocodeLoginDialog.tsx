import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Form, Input, Spin } from 'antd';
import { X } from 'lucide-react';

export interface LocodeLoginDialogProps {
  open: boolean;
  loading?: boolean;
  fixedDirectoryId: string;
  onClose?: () => void;
  onSubmit: (payload: {
    username: string;
    password: string;
    checkCode?: string;
    autoLogin?: boolean;
    mode: 'password' | 'ldap';
  }) => Promise<void>;
  onRefreshCaptcha: () => Promise<string>;
}

type LoginTabKey = 'password' | 'ldap';

const inputStyle: React.CSSProperties = {
  height: 42,
  borderRadius: 8,
  fontSize: 14,
  background: 'var(--bg-panel)',
  borderColor: 'var(--border-ide)',
  color: 'var(--text-primary)',
};

export function LocodeLoginDialog({
  open,
  loading = false,
  fixedDirectoryId,
  onClose,
  onSubmit,
  onRefreshCaptcha,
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
    if (!open || activeTab !== 'password') {
      return;
    }
    void refreshCaptcha();
  }, [activeTab, open, refreshCaptcha]);

  useEffect(() => {
    return () => {
      if (captchaUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(captchaUrl);
      }
    };
  }, [captchaUrl]);

  const handleSubmit = async (mode: LoginTabKey) => {
    setSubmitError(undefined);
    try {
      const form = mode === 'password' ? passwordForm : ldapForm;
      const values = await form.validateFields();
      await onSubmit({
        username: values.username,
        password: values.password,
        ...(values.checkCode ? { checkCode: values.checkCode } : {}),
        autoLogin: Boolean(values.autoLogin),
        mode,
      });
      form.resetFields(['password', 'checkCode']);
    } catch (error: any) {
      if (error instanceof Error && error.message) {
        setSubmitError(error.message);
        void refreshCaptcha();
      }
    }
  };

  const passwordPanel = (
    <Form form={passwordForm} layout="vertical" requiredMark={false}>
      <Form.Item
        label={<span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 13 }}>登录名</span>}
        name="username"
        rules={[{ required: true, message: '请输入登录名' }]}
      >
        <Input placeholder="请输入登录名" autoComplete="username" style={inputStyle} className="theme-input" />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 13 }}>密码</span>}
        name="password"
        rules={[{ required: true, message: '请输入密码' }]}
      >
        <Input.Password placeholder="请输入密码" autoComplete="current-password" style={inputStyle} className="theme-input" />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 13 }}>验证码</span>}
        name="checkCode"
        rules={[{ required: true, message: '请输入验证码' }]}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
          <Input
            placeholder="请输入验证码"
            autoComplete="off"
            style={{ ...inputStyle, flex: 1 }}
            className="theme-input"
          />
          <button
            type="button"
            onClick={() => void refreshCaptcha()}
            style={{
              width: 120,
              height: 42,
              borderRadius: 8,
              border: '1px solid var(--border-ide)',
              background: 'var(--bg-sidebar)',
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
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)', fontSize: 12, fontWeight: 600 }}>
                点击刷新
              </div>
            )}
          </button>
        </div>
      </Form.Item>

      <Form.Item name="autoLogin" valuePropName="checked" initialValue style={{ marginBottom: 20 }}>
        <Checkbox style={{ color: 'var(--text-secondary)', fontSize: 13 }}>记住我</Checkbox>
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
    <Form form={ldapForm} layout="vertical" requiredMark={false}>
      <Form.Item
        label={<span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 13 }}>登录名</span>}
        name="username"
        rules={[{ required: true, message: '请输入登录名' }]}
      >
        <Input placeholder="请输入登录名" autoComplete="username" style={inputStyle} className="theme-input" />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 13 }}>密码</span>}
        name="password"
        rules={[{ required: true, message: '请输入密码' }]}
      >
        <Input.Password placeholder="请输入密码" autoComplete="current-password" style={inputStyle} className="theme-input" />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: 13 }}>验证码</span>}
        name="checkCode"
        rules={[{ required: true, message: '请输入验证码' }]}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
          <Input
            placeholder="请输入验证码"
            autoComplete="off"
            style={{ ...inputStyle, flex: 1 }}
            className="theme-input"
          />
          <button
            type="button"
            onClick={() => void refreshCaptcha()}
            style={{
              width: 120,
              height: 42,
              borderRadius: 8,
              border: '1px solid var(--border-ide)',
              background: 'var(--bg-sidebar)',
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
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)', fontSize: 12, fontWeight: 600 }}>
                点击刷新
              </div>
            )}
          </button>
        </div>
      </Form.Item>

      <Form.Item name="autoLogin" valuePropName="checked" initialValue style={{ marginBottom: 20 }}>
        <Checkbox style={{ color: 'var(--text-secondary)', fontSize: 13 }}>记住我</Checkbox>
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
    <div className="flex flex-col w-full overflow-hidden bg-[var(--bg-panel)] text-[var(--text-primary)]">
      {/* ─── Body Content ─── */}
      <div className="p-8 pb-4">
        {submitError ? (
          <Alert
            style={{ marginBottom: 20, borderRadius: 8 }}
            type="error"
            showIcon
            message={submitError}
          />
        ) : null}

        <div style={{ display: 'flex', borderBottom: '1px solid var(--border-ide)', marginBottom: 20 }}>
          <button
            type="button"
            onClick={() => setActiveTab('password')}
            style={{
              flex: 1,
              height: 40,
              background: 'transparent',
              border: 'none',
              borderBottom: activeTab === 'password' ? '2px solid var(--primary)' : '2px solid transparent',
              color: activeTab === 'password' ? 'var(--primary)' : 'var(--text-secondary)',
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
              borderBottom: activeTab === 'ldap' ? '2px solid var(--primary)' : '2px solid transparent',
              color: activeTab === 'ldap' ? 'var(--primary)' : 'var(--text-secondary)',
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
  );
}
