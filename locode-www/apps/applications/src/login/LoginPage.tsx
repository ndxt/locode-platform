import { useEffect, useRef, useState } from 'react';
import { Alert, Button, ConfigProvider, Form, Input } from 'antd';
import { LockOutlined, SafetyOutlined, UserOutlined } from '@ant-design/icons';
import zhCN from 'antd/locale/zh_CN';
import './login.css';

interface LoginFormValues {
  username: string;
  password: string;
  checkCode: string;
}

interface LoginPageProps {
  appName?: string | undefined;
  loadCaptcha: () => Promise<string>;
  onLogin: (values: LoginFormValues) => Promise<void>;
}

export function LoginPage({ appName, loadCaptcha, onLogin }: LoginPageProps) {
  const [form] = Form.useForm<LoginFormValues>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captchaUrl, setCaptchaUrl] = useState<string | null>(null);
  const captchaRequestIdRef = useRef(0);

  const refreshCaptcha = async () => {
    const requestId = ++captchaRequestIdRef.current;
    try {
      const url = await loadCaptcha();
      if (captchaRequestIdRef.current === requestId) {
        setCaptchaUrl(url);
      }
    } catch {
      // ignore captcha load failure
    }
  };

  useEffect(() => {
    void refreshCaptcha();
    return () => {
      captchaRequestIdRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFinish = async (values: LoginFormValues) => {
    setError(null);
    setLoading(true);
    try {
      await onLogin(values);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '登录失败，请重试';
      setError(msg);
      form.setFieldValue('checkCode', '');
      void refreshCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <ConfigProvider locale={zhCN} theme={{ token: { colorPrimary: '#1677ff', borderRadius: 8 } }}>
      <div className="login-page">
        <div className="login-card">
          <div className="login-header">
            <img
              alt="logo"
              className="login-logo"
              src="/locode/logo.png"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <h1 className="login-title">{appName ?? '乐扣低代码平台'}</h1>
            <p className="login-subtitle">请登录您的账号</p>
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
            <Form.Item name="username" rules={[{ required: true, message: '请输入账号' }]}>
              <Input
                autoComplete="username"
                placeholder="账号"
                prefix={<UserOutlined style={{ color: '#9ca3af' }} />}
              />
            </Form.Item>

            <Form.Item name="password" rules={[{ required: true, message: '请输入密码' }]}>
              <Input.Password
                autoComplete="current-password"
                placeholder="密码"
                prefix={<LockOutlined style={{ color: '#9ca3af' }} />}
              />
            </Form.Item>

            <Form.Item name="checkCode" rules={[{ required: true, message: '请输入验证码' }]}>
              <div className="login-captcha-row">
                <Input
                  autoComplete="off"
                  placeholder="验证码"
                  prefix={<SafetyOutlined style={{ color: '#9ca3af' }} />}
                />
                {captchaUrl ? (
                  <img
                    alt="验证码"
                    className="login-captcha-img"
                    src={captchaUrl}
                    title="点击刷新验证码"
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
                    加载中...
                  </div>
                )}
              </div>
            </Form.Item>

            <Form.Item style={{ marginBottom: 0 }}>
              <Button
                block
                className="login-submit-btn"
                htmlType="submit"
                loading={loading}
                type="primary"
              >
                登录
              </Button>
            </Form.Item>
          </Form>
        </div>
      </div>
    </ConfigProvider>
  );
}
