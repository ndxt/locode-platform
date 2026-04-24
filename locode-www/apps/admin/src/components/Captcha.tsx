import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Image } from 'antd';
import { authApi } from '@/api';
import type { CaptchaRef } from './types';

const Captcha = forwardRef<CaptchaRef>(function Captcha(_, ref) {
  const [captcha, setCaptcha] = useState<string | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const loadCaptcha = async (): Promise<void> => {
    const response = await authApi.captcha();
    const blob = response?.data as Blob | undefined;
    if (!blob) {
      setCaptcha(null);
      return;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const next = URL.createObjectURL(blob);
    objectUrlRef.current = next;
    setCaptcha(next);
  };

  useEffect(() => {
    void loadCaptcha();
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      getCaptcha: loadCaptcha,
      loadCaptcha,
    }),
    [],
  );

  if (!captcha) {
    return (
      <span
        style={{ display: 'inline-block', width: 72, height: 22, cursor: 'pointer' }}
        onClick={() => void loadCaptcha()}
      />
    );
  }

  return (
    <Image
      src={captcha}
      width={72}
      preview={false}
      style={{ cursor: 'pointer' }}
      onClick={() => void loadCaptcha()}
    />
  );
});

export default Captcha;
