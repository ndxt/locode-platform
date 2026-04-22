import { useEffect, useRef, useState } from 'react';
import { Button, message } from 'antd';
import { authApi } from '@/api';
import type { SendVerifyProps } from './types';

function buildPayload(verifyType: 'R' | 'F', sendValue: string): Record<string, unknown> {
  const payload: Record<string, unknown> = { verifyType };
  if (sendValue.includes('@')) {
    payload.verifyChannel = 'E';
    payload.emailNo = sendValue;
  } else {
    payload.verifyChannel = 'P';
    payload.phoneNumber = sendValue;
  }
  return payload;
}

export default function SendVerify({ verifyType, sendValue, checkValue }: SendVerifyProps) {
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (seconds <= 0) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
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

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [seconds]);

  const send = async (): Promise<void> => {
    if (!sendValue) {
      message.error('请先输入手机号/邮箱');
      return;
    }
    try {
      setLoading(true);
      await checkValue?.();
      const response = await authApi.sendVerifyCode(buildPayload(verifyType, sendValue));
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('验证码已发送');
        setSeconds(60);
      } else {
        message.error(payload?.message || '发送失败');
      }
    } catch (error: any) {
      message.error(error?.message || '发送失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button  type="link" onClick={() => void send()} disabled={seconds > 0} loading={loading}>
      {seconds > 0 ? `${seconds}s` : '发送验证码'}
    </Button>
  );
}
