import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Form, Input, Spin, Tabs, Typography } from 'antd';

export interface LocodeLoginDialogProps {
  open: boolean;
  loading?: boolean;
  fixedDirectoryId: string;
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

const panelStyle: React.CSSProperties = {
  width: 520,
  padding: 0,
  borderRadius: 18,
  background: '#ffffff',
  color: '#111827',
  overflow: 'hidden',
};

const inputStyle: React.CSSProperties = {
  height: 46,
  borderRadius: 12,
  fontSize: 15,
};

export function LocodeLoginDialog({
  open,
  loading = false,
  fixedDirectoryId,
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
        ...(mode === 'password' && values.checkCode ? { checkCode: values.checkCode } : {}),
        autoLogin: Boolean(values.autoLogin),
        mode,
      });
      form.resetFields(['password', 'checkCode']);
    } catch (error) {
      if (error instanceof Error && error.message) {
        setSubmitError(error.message);
        if (mode === 'password') {
          void refreshCaptcha();
        }
      }
    }
  };

  const passwordPanel = (
    <Form form={passwordForm} layout="vertical" requiredMark={false}>
      <Form.Item
        label={<span style={{ color: '#374151', fontWeight: 500 }}>登录名 / 手机号 / 邮箱</span>}
        name="username"
        rules={[{ required: true, message: '请输入登录名/手机号/邮箱' }]}
      >
        <Input placeholder="请输入登录名/手机号/邮箱" autoComplete="username" style={inputStyle} />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: '#374151', fontWeight: 500 }}>密码</span>}
        name="password"
        rules={[{ required: true, message: '请输入密码' }]}
      >
        <Input.Password placeholder="请输入密码" autoComplete="current-password" style={inputStyle} />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: '#374151', fontWeight: 500 }}>验证码</span>}
        name="checkCode"
        rules={[{ required: true, message: '请输入验证码' }]}
      >
        <div style={{ display: 'flex', gap: 12, alignItems: 'stretch' }}>
          <Input
            placeholder="请输入验证码"
            autoComplete="off"
            style={{ ...inputStyle, flex: 1 }}
          />
          <button
            type="button"
            onClick={() => void refreshCaptcha()}
            style={{
              width: 132,
              height: 46,
              borderRadius: 12,
              border: '1px solid #d8e2f0',
              background: '#f8fbff',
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
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb', fontSize: 12, fontWeight: 600 }}>
                点击刷新
              </div>
            )}
          </button>
        </div>
      </Form.Item>

      <Form.Item name="autoLogin" valuePropName="checked" initialValue style={{ marginBottom: 18 }}>
        <Checkbox style={{ color: '#4b5563' }}>记住我</Checkbox>
      </Form.Item>

      <Button
        type="primary"
        block
        size="large"
        loading={loading}
        onClick={() => void handleSubmit('password')}
        style={{ height: 48, borderRadius: 12, fontWeight: 600, fontSize: 16 }}
      >
        登录
      </Button>
    </Form>
  );

  const ldapPanel = (
    <Form form={ldapForm} layout="vertical" requiredMark={false}>
      <Alert
        style={{ marginBottom: 20, borderRadius: 12 }}
        type="info"
        showIcon
        message="企业目录"
        description={fixedDirectoryId}
      />

      <Form.Item
        label={<span style={{ color: '#374151', fontWeight: 500 }}>企业账号</span>}
        name="username"
        rules={[{ required: true, message: '请输入企业账号' }]}
      >
        <Input placeholder="请输入企业账号" autoComplete="username" style={inputStyle} />
      </Form.Item>

      <Form.Item
        label={<span style={{ color: '#374151', fontWeight: 500 }}>密码</span>}
        name="password"
        rules={[{ required: true, message: '请输入企业账号密码' }]}
      >
        <Input.Password placeholder="请输入企业账号密码" autoComplete="current-password" style={inputStyle} />
      </Form.Item>

      <Button
        type="primary"
        block
        size="large"
        loading={loading}
        onClick={() => void handleSubmit('ldap')}
        style={{ height: 48, borderRadius: 12, fontWeight: 600, fontSize: 16 }}
      >
        企业登录
      </Button>
    </Form>
  );

  return (
    <div style={panelStyle}>
      <div
        style={{
          padding: '28px 32px 20px',
          background: 'linear-gradient(135deg, #eff6ff 0%, #ffffff 55%, #f8fafc 100%)',
          borderBottom: '1px solid #e5e7eb',
        }}
      >
        <Typography.Title level={3} style={{ margin: 0, color: '#111827' }}>
          登录乐扣后台
        </Typography.Title>
        <div style={{ marginTop: 10, fontSize: 14, color: '#4b5563', lineHeight: 1.7 }}>
          使用后台账号完成登录后，再继续打开页面和接口资源。
        </div>
      </div>

      <div style={{ padding: 28 }}>
        {submitError ? (
          <Alert
            style={{ marginBottom: 18, borderRadius: 12 }}
            type="error"
            showIcon
            message={submitError}
          />
        ) : null}

        <Tabs
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key as LoginTabKey)}
          tabBarStyle={{ marginBottom: 24 }}
          items={[
            {
              key: 'password',
              label: <span style={{ fontWeight: 700, fontSize: 15 }}>密码登录</span>,
              children: passwordPanel,
            },
            {
              key: 'ldap',
              label: <span style={{ fontWeight: 700, fontSize: 15 }}>企业账号登录</span>,
              children: ldapPanel,
            },
          ]}
        />
      </div>
    </div>
  );
}
