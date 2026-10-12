import { useEffect, useState } from 'react';
import type { LocodeApiClient } from './client';

export function useLoginConfig(client: LocodeApiClient, enabled = true) {
  const [config, setConfig] = useState({ captchaEnabled: true, loginConfigLoading: enabled });
  useEffect(() => {
    let active = true;
    if (!enabled) {
      setConfig({ captchaEnabled: true, loginConfigLoading: false });
      return;
    }
    setConfig({ captchaEnabled: true, loginConfigLoading: true });
    void client
      .request<{ captchaEnabled?: unknown }>('/sys/auth/loginConfig')
      .then((result) => {
        if (active) {
          setConfig({
            captchaEnabled: result?.captchaEnabled !== false,
            loginConfigLoading: false,
          });
        }
      })
      .catch(() => {
        if (active) setConfig({ captchaEnabled: true, loginConfigLoading: false });
      });
    return () => {
      active = false;
    };
  }, [client, enabled]);
  return config;
}
