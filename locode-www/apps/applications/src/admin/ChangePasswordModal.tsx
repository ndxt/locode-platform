import { useCallback, useEffect, useState } from 'react';
import { Form, Input, Modal, Spin, message } from 'antd';
import { LocodeApiClient } from '../../../locode-shell/src/locode/client';

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
}

interface ChangePasswordForm {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
  checkCode: string;
}

const client = new LocodeApiClient();

export function ChangePasswordModal({ open, onClose }: ChangePasswordModalProps) {
  const [form] = Form.useForm<ChangePasswordForm>();
  const [loading, setLoading] = useState(false);
  const [captchaUrl, setCaptchaUrl] = useState('');
  const [captchaLoading, setCaptchaLoading] = useState(false);

  const refreshCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    try {
      const nextUrl = await client.createObjectUrl(`/sys/auth/captcha?rand=${Math.random()}`);
      setCaptchaUrl((current) => {
        if (current.startsWith('blob:')) {
          URL.revokeObjectURL(current);
        }
        return nextUrl;
      });
    } catch {
      // 验证码加载失败时保留“点击刷新”兜底
    } finally {
      setCaptchaLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void refreshCaptcha();
    }
  }, [open, refreshCaptcha]);

  useEffect(() => {
    return () => {
      if (captchaUrl.startsWith('blob:')) {
        URL.revokeObjectURL(captchaUrl);
      }
    };
  }, [captchaUrl]);

  const handleOk = async () => {
    const values = await form.validateFields();
    setLoading(true);
    try {
      await client.request('/sys/person/changePassword', {
        method: 'PUT',
        body: {
          password: values.oldPassword,
          newPassword: values.newPassword,
          checkCode: values.checkCode,
        },
      });
      message.success('密码修改成功，请重新登录');
      form.resetFields();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '密码修改失败';
      message.error(msg);
      form.setFieldValue('checkCode', '');
      void refreshCaptcha();
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    form.resetFields();
    onClose();
  };

  return (
    <Modal
      mask={{ blur: true, closable: false }}
      confirmLoading={loading}
      destroyOnHidden
      open={open}
      title="修改密码"
      width={420}
      onCancel={handleCancel}
      onOk={handleOk}
    >
      <Form form={form} labelCol={{ span: 6 }} style={{ marginTop: 20 }} wrapperCol={{ span: 16 }}>
        <Form.Item
          label="原密码"
          name="oldPassword"
          rules={[{ required: true, message: '请输入原密码' }]}
        >
          <Input.Password autoComplete="current-password" placeholder="请输入原密码" />
        </Form.Item>

        <Form.Item
          label="新密码"
          name="newPassword"
          rules={[
            { required: true, message: '请输入新密码' },
            { min: 6, message: '密码长度不能少于6位' },
          ]}
        >
          <Input.Password autoComplete="new-password" placeholder="请输入新密码（至少6位）" />
        </Form.Item>

        <Form.Item
          dependencies={['newPassword']}
          label="确认密码"
          name="confirmPassword"
          rules={[
            { required: true, message: '请再次输入新密码' },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('newPassword') === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error('两次输入的密码不一致'));
              },
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" placeholder="请再次输入新密码" />
        </Form.Item>

        <Form.Item
          label="验证码"
          name="checkCode"
          rules={[{ required: true, message: '请输入验证码' }]}
        >
          <Input
            autoComplete="off"
            placeholder="请输入验证码"
            suffix={
              <button
                type="button"
                onClick={() => void refreshCaptcha()}
                title="点击刷新验证码"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 72,
                  height: 22,
                  border: 'none',
                  background: 'transparent',
                  overflow: 'hidden',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                {captchaLoading ? (
                  <Spin size="small" />
                ) : captchaUrl ? (
                  <img
                    src={captchaUrl}
                    alt="验证码"
                    width={72}
                    height={22}
                    style={{ objectFit: 'contain' }}
                  />
                ) : (
                  <span style={{ fontSize: 12, color: '#1677ff' }}>点击刷新</span>
                )}
              </button>
            }
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
