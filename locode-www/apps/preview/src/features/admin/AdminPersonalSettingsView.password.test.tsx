import { App as AntdApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { fireEvent, render, screen, waitFor, within, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAdminPageModule, type AdminHostInvokeRequest } from '@shenbi/editor-plugin-admin';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { AdminPersonalSettingsView } from '../../../../../packages/editor-plugins/admin/src/components/AdminPersonalSettingsView';
import { createLocodePersonalAdminHostAdapter } from './personal-admin-host';
import { createLocodeAdminCommandBindings } from '../../../../locode-shell/src/locode/admin-command-bindings';
import { LocodeApiClient, clearLocodeAuthCache } from '../../../../locode-shell/src/locode/client';

const pageModule = getAdminPageModule('admin.personalSettings')!;

function setup(userCode = 'U000000', loginName = 'admin', failure?: string) {
  const bodies: Record<string, unknown>[] = [];
  let captchaLoads = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      let data: unknown = [];
      if (url.includes('/captcha')) {
        captchaLoads++;
        return new Response('captcha', { headers: { 'content-type': 'image/png' } });
      }
      if (url.includes('/changePassword')) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        bodies.push(body);
        // Backend treats username as a login name, never as a user code.
        if (body.username !== undefined && body.username !== loginName) {
          return Response.json({ code: 403, message: '用户只能操作自己的账户！' });
        }
        if (failure) return Response.json({ code: 611, message: failure });
        data = { passwordChanged: true, logoutCompleted: true };
      } else if (url.includes('/currentUser')) {
        data = { userCode, loginName, userName: '测试管理员' };
      } else if (url.includes('/canCreateTenant')) data = false;
      return Response.json({ code: 0, data });
    }),
  );
  const client = new LocodeApiClient();
  const bindings = createLocodeAdminCommandBindings({
    locodeDatabaseApiClient: client,
    locodeDatabaseApi: undefined,
    locodeFlowApi: undefined,
    locodeFlowInstanceApi: undefined,
    locodeDatabaseHost: undefined,
    locodeDatabaseCommandContext: undefined,
    locodeFlowCommandContext: undefined,
  });
  const adapter = createLocodePersonalAdminHostAdapter({
    executeCommand: async (id, payload) => {
      const handler = bindings[id];
      if (!handler) throw new Error(`Missing command: ${id}`);
      return handler(payload);
    },
  });
  const execute = vi.fn(async (_id: string, request: AdminHostInvokeRequest) => {
    try {
      return await adapter.invoke({
        request,
        pageModule,
        runtimeContext: { userCode, topUnit: 'system' },
      });
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  });
  render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <AdminPersonalSettingsView
          viewId="admin.personalSettings"
          pageModule={pageModule}
          pluginContext={{ commands: { execute } } as PluginContext}
        />
      </AntdApp>
    </ConfigProvider>,
  );
  return { bodies, captchaLoads: () => captchaLoads };
}

async function openAndFill() {
  await screen.findByText('测试管理员');
  // The icon button is labelled by its enclosing tooltip.
  const icon = document.querySelector('.lucide-key-round')!;
  await userEvent.click(icon.closest('button')!);
  const dialog = await screen.findByRole('dialog');
  const inputs = dialog.querySelectorAll('input');
  fireEvent.change(inputs[0]!, { target: { value: 'OldPassword!123' } });
  fireEvent.change(inputs[1]!, { target: { value: 'NewPassword!456' } });
  fireEvent.change(inputs[2]!, { target: { value: 'NewPassword!456' } });
  fireEvent.change(inputs[3]!, { target: { value: 'TEST' } });
  return dialog;
}

describe('personal password change through the real host and HTTP client', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }));
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: vi.fn(() => 'blob:test-captcha'),
        revokeObjectURL: vi.fn(),
      }),
    );
  });
  afterEach(() => {
    cleanup();
    clearLocodeAuthCache();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ['U000000', 'admin'],
    ['tenant-admin-code', 'jituo-admin'],
  ])(
    'passes user code %s without confusing it with the login name',
    async (userCode, loginName) => {
      const { bodies } = setup(userCode, loginName);
      const requireLogin = vi.fn();
      window.addEventListener('locode-auth-required', requireLogin);
      try {
        const dialog = await openAndFill();
        await userEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }));
        await waitFor(() => expect(requireLogin).toHaveBeenCalledTimes(1));
        expect(bodies).toEqual([
          {
            userCode,
            topUnit: 'system',
            password: 'OldPassword!123',
            newPassword: 'NewPassword!456',
            checkCode: 'TEST',
          },
        ]);
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      } finally {
        window.removeEventListener('locode-auth-required', requireLogin);
      }
    },
  );

  it.each(['旧密码不匹配', '验证码错误'])(
    'keeps the dialog and refreshes captcha on HTTP 200 business failure: %s',
    async (failure) => {
      const state = setup('U000000', 'admin', failure);
      const requireLogin = vi.fn();
      window.addEventListener('locode-auth-required', requireLogin);
      try {
        const dialog = await openAndFill();
        await userEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }));
        await screen.findByText(failure);
        await waitFor(() => expect(state.captchaLoads()).toBe(2));
        expect(requireLogin).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog')).toBeTruthy();
        expect(dialog.querySelectorAll('input')[3]!.value).toBe('');
        expect(state.bodies).toHaveLength(1);
      } finally {
        window.removeEventListener('locode-auth-required', requireLogin);
      }
    },
  );

  it('blocks the write when password confirmation does not match', async () => {
    const { bodies } = setup();
    const dialog = await openAndFill();
    fireEvent.change(dialog.querySelectorAll('input')[2]!, { target: { value: 'Different!123' } });
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }));
    expect((await screen.findAllByText('密码不一致')).length).toBeGreaterThan(0);
    expect(bodies).toHaveLength(0);
  });
});
