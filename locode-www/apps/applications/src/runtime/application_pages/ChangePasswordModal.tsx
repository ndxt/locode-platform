import { applicationsText } from '../../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Form, Input, Modal, Spin, message } from 'antd';
import { LocodeApiClient } from '../../../../locode-shell/src/locode/client';

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
  onPasswordChanged: () => Promise<void>;
}

interface ChangePasswordForm {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
  checkCode: string;
}

const client = new LocodeApiClient();

export function ChangePasswordModal({
  open,
  onClose,
  onPasswordChanged,
}: ChangePasswordModalProps) {
  useCurrentLocale();
  const [form] = Form.useForm<ChangePasswordForm>();
  const [loading, setLoading] = useState(false);
  const [captchaUrl, setCaptchaUrl] = useState('');
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [captchaError, setCaptchaError] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;
  const captchaRequestRef = useRef(0);

  const refreshCaptcha = useCallback(async () => {
    if (!openRef.current) return;
    const requestId = ++captchaRequestRef.current;
    setCaptchaLoading(true);
    setCaptchaError(false);
    try {
      const nextUrl = await client.createObjectUrl(`/sys/auth/captcha?rand=${Math.random()}`);
      if (!openRef.current || requestId !== captchaRequestRef.current) {
        URL.revokeObjectURL(nextUrl);
        return;
      }
      setCaptchaUrl((current) => {
        if (current.startsWith('blob:')) {
          URL.revokeObjectURL(current);
        }
        return nextUrl;
      });
    } catch {
      if (openRef.current && requestId === captchaRequestRef.current) {
        setCaptchaUrl('');
        setCaptchaError(true);
      }
    } finally {
      if (requestId === captchaRequestRef.current) setCaptchaLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void refreshCaptcha();
    }
    return () => {
      captchaRequestRef.current += 1;
    };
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
    let passwordChanged = false;
    try {
      const result = await client.request<{ passwordChanged: boolean; logoutCompleted: boolean }>(
        '/sys/person/changePassword',
        {
          method: 'PUT',
          body: {
            password: values.oldPassword,
            newPassword: values.newPassword,
            checkCode: values.checkCode,
          },
        },
      );
      passwordChanged = result.passwordChanged;
      if (result.logoutCompleted)
        message.success(applicationsText('passwordChangedPleaseSignInAgain'));
      else message.warning(applicationsText('passwordChangedLogoutIncomplete'));
      form.resetFields();
      onClose();
      await onPasswordChanged();
    } catch (err) {
      if (passwordChanged) {
        message.warning(applicationsText('passwordChangedLogoutIncomplete'));
        return;
      }
      const msg = err instanceof Error ? err.message : applicationsText('passwordChangeFailed');
      message.error(msg);
      form.setFieldValue('checkCode', '');
      if (openRef.current) void refreshCaptcha();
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
      closable={!loading}
      keyboard={!loading}
      cancelButtonProps={{ disabled: loading }}
      okButtonProps={{ disabled: captchaLoading || !captchaUrl }}
      confirmLoading={loading}
      destroyOnHidden
      open={open}
      title={applicationsText('changePassword')}
      width={420}
      onCancel={handleCancel}
      onOk={handleOk}
    >
      <Form form={form} labelCol={{ span: 6 }} style={{ marginTop: 20 }} wrapperCol={{ span: 16 }}>
        <Form.Item
          label={applicationsText('currentPassword')}
          name="oldPassword"
          rules={[{ required: true, message: applicationsText('enterYourCurrentPassword') }]}
        >
          <Input.Password
            autoComplete="current-password"
            placeholder={applicationsText('enterYourCurrentPassword')}
          />
        </Form.Item>

        <Form.Item
          label={applicationsText('newPassword')}
          name="newPassword"
          rules={[
            { required: true, message: applicationsText('enterANewPassword') },
            { min: 6, message: applicationsText('passwordMustContainAtLeast6Characters') },
          ]}
        >
          <Input.Password
            autoComplete="new-password"
            placeholder={applicationsText('enterANewPasswordAtLeast6')}
          />
        </Form.Item>

        <Form.Item
          dependencies={['newPassword']}
          label={applicationsText('confirmPassword')}
          name="confirmPassword"
          rules={[
            { required: true, message: applicationsText('enterTheNewPasswordAgain') },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('newPassword') === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error(applicationsText('passwordsDoNotMatch')));
              },
            }),
          ]}
        >
          <Input.Password
            autoComplete="new-password"
            placeholder={applicationsText('enterTheNewPasswordAgain')}
          />
        </Form.Item>

        <Form.Item
          label={applicationsText('verificationCode')}
          name="checkCode"
          rules={[{ required: true, message: applicationsText('enterTheVerificationCode') }]}
        >
          <Input
            autoComplete="off"
            placeholder={applicationsText('enterTheVerificationCode')}
            suffix={
              <button
                aria-label={applicationsText('refreshTheVerificationCode')}
                type="button"
                onClick={() => void refreshCaptcha()}
                title={applicationsText('refreshTheVerificationCode')}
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
                    alt={applicationsText('verificationCode')}
                    width={72}
                    height={22}
                    style={{ objectFit: 'contain' }}
                  />
                ) : (
                  <span style={{ fontSize: 12, color: '#1677ff' }}>
                    {applicationsText(captchaError ? 'captchaLoadFailedRetry' : 'refresh')}
                  </span>
                )}
              </button>
            }
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
