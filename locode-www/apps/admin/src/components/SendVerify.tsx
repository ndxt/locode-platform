import { Button, Form, Input, message, Space } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { authApi } from '@/api';
import { useStore } from '@/store';
import Captcha from './Captcha';
import Modal from './Modal';
import type { CaptchaRef, ModalRef, SendVerifyForm, SendVerifyProps } from './types';

function buildPayload(
  verifyType: string,
  sendValue: string,
  userCode: unknown,
  captchaCode: string,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    userCode,
    captchaCode,
    verifyType,
    verifyChannel: sendValue,
  };

  if (!['P', 'E'].includes(sendValue)) {
    if (sendValue.includes('@')) {
      payload.verifyChannel = 'E';
      payload.emailNo = sendValue;
    } else {
      payload.verifyChannel = 'P';
      payload.phoneNumber = sendValue;
    }
  }

  return payload;
}

export default function SendVerify({ verifyType, sendValue, checkValue }: SendVerifyProps) {
  const [form] = Form.useForm<SendVerifyForm>();
  const modalRef = useRef<ModalRef>(null);
  const captchaRef = useRef<CaptchaRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const timerRef = useRef<number | null>(null);
  const sended = seconds > 0;

  const title = useMemo(() => {
    if (sendValue === 'P') return '手机';
    if (sendValue === 'E') return '邮箱';
    return sendValue;
  }, [sendValue]);

  useEffect(
    () => () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
      }
    },
    [],
  );

  const startCountdown = (): void => {
    setSeconds(60);
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
    }
    timerRef.current = window.setInterval(() => {
      setSeconds((prev) => {
        if (prev <= 1) {
          if (timerRef.current) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const before = async (): Promise<boolean> => {
    if (loading || sended) return false;
    if (!checkValue) return true;

    try {
      return Boolean(await checkValue());
    } catch {
      return false;
    }
  };

  const close = (): void => {
    form.resetFields();
    setLoading(false);
  };

  const send = async (values: SendVerifyForm): Promise<void> => {
    try {
      setLoading(true);
      const response = await authApi.sendVerifyCode(
        buildPayload(verifyType, sendValue, userInfo?.userCode, values.captchaCode ?? ''),
      );
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        startCountdown();
        message.success('发送成功');
        await modalRef.current?.cancel();
        return;
      }

      message.error(payload?.message || '发送失败');
      form.resetFields();
      await captchaRef.current?.loadCaptcha();
    } catch (error: any) {
      message.error(error?.message || '发送失败');
      await captchaRef.current?.loadCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      ref={modalRef}
      title={`发送验证码 - ${title}`}
      width={320}
      footer={null}
      before={before}
      close={close}
    >
      <span key="icon" className={`send${loading ? ' loading' : ''}${sended ? ' sended' : ''}`}>
        {sended ? `已发送 ${seconds}` : '获取验证码'}
      </span>
      <Form form={form} disabled={loading} onFinish={(values) => void send(values)}>
        <Form.Item name="captchaCode" rules={[{ required: true, message: '请输入校验码' }]}>
          <Space.Compact block>
            <Input placeholder="请输入校验码" suffix={<Captcha ref={captchaRef} />} />
            <Button className="blue" htmlType="submit" loading={loading}>
              发送
            </Button>
          </Space.Compact>
        </Form.Item>
      </Form>
    </Modal>
  );
}
