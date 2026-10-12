/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient } from './client';
import { useLoginConfig } from './login-config';

describe('login captcha policy', () => {
  it.each([false, true, undefined, 'false', 'offline'])(
    'reads %s and enables captcha on invalid policy or failure',
    async (policy) => {
      const request =
        policy === 'offline'
          ? vi.fn().mockRejectedValue(new Error('offline'))
          : vi.fn().mockResolvedValue({ captchaEnabled: policy });
      const client = { request } as unknown as LocodeApiClient;
      let config: ReturnType<typeof useLoginConfig> | undefined;
      function Harness() {
        config = useLoginConfig(client);
        return null;
      }
      const container = document.createElement('div');
      const root = createRoot(container);
      await act(async () => {
        root.render(<Harness />);
      });
      expect(config?.loginConfigLoading).toBe(false);
      expect(config?.captchaEnabled).toBe(policy !== false);
      expect(request).toHaveBeenCalledWith('/sys/auth/loginConfig');
      await act(async () => {
        root.unmount();
      });
    },
  );
});
