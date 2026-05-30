import { describe, expect, it, vi } from 'vitest';
import { LayoutDashboard } from 'lucide-react';
import type { AdminHostAdapter } from './admin-host-adapter';
import { adminPlugin, createAdminPlugin } from './plugin';

function getCommand(commandId: string, plugin = adminPlugin) {
  const command = plugin.contributes?.commands?.find((item) => item.id === commandId);
  if (!command) {
    throw new Error(`Missing admin command: ${commandId}`);
  }
  return command;
}

describe('adminPlugin', () => {
  it('opens admin views through workbench mode instead of old admin routing', () => {
    const execute = vi.fn();
    const command = getCommand('admin.openView');

    command.execute({ commands: { execute } }, { viewId: 'admin.system.user' });

    expect(execute).toHaveBeenCalledWith('workbench.enterMode', {
      modeId: 'admin',
      panelId: 'admin',
      viewId: 'admin.system.user',
      label: '用户管理',
    });
  });

  it('uses admin groups as mode-specific activity entries', () => {
    const items = adminPlugin.contributes?.activityBarItems ?? [];

    expect(items.find((item) => item.id === 'admin.entry')?.icon).toBe(LayoutDashboard);
    expect(items.filter((item) => item.modeId === 'admin').map((item) => item.id)).toEqual([
      'admin.group.system',
      'admin.group.application',
      'admin.group.tenant',
      'admin.group.resource',
      'admin.backToIde',
    ]);
    expect(items.find((item) => item.id === 'admin.group.resource')).toMatchObject({
      label: '资源管理',
      target: {
        type: 'workbenchMode',
        modeId: 'admin',
        panelId: 'admin',
        viewId: 'admin.resource.database',
      },
    });
  });

  it('keeps admin host invoke as an explicit admin command boundary', async () => {
    const command = getCommand('admin.invoke');

    await expect(
      command.execute(
        {},
        {
          viewId: 'admin.resource.dictionary',
          action: 'list',
          authorizationScope: 'admin',
        },
      ),
    ).resolves.toMatchObject({
      ok: true,
      reason: 'admin.invoke mock adapter 已响应，真实接口尚未接入',
      data: {
        viewId: 'admin.resource.dictionary',
        authorizationScope: 'admin',
        hostNamespace: 'admin.resource.dictionary',
        mock: true,
        total: 2,
      },
    });
  });

  it('can inject a real host adapter without changing admin page components', async () => {
    const adapter: AdminHostAdapter = {
      id: 'real-placeholder',
      order: 1,
      supports: ({ pageModule }) => pageModule.hostNamespace === 'admin.resource.dictionary',
      invoke: ({ request, pageModule }) => ({
        ok: true,
        reason: 'real adapter placeholder',
        data: {
          viewId: request.viewId,
          hostNamespace: pageModule.hostNamespace,
          adapter: 'real-placeholder',
        },
      }),
    };
    const plugin = createAdminPlugin({ hostAdapters: [adapter], useMockHostAdapter: false });
    const command = getCommand('admin.invoke', plugin);

    await expect(
      command.execute(
        {},
        {
          viewId: 'admin.resource.dictionary',
          action: 'list',
          authorizationScope: 'admin',
        },
      ),
    ).resolves.toEqual({
      ok: true,
      reason: 'real adapter placeholder',
      data: {
        viewId: 'admin.resource.dictionary',
        hostNamespace: 'admin.resource.dictionary',
        adapter: 'real-placeholder',
      },
    });
  });

  it('rejects admin invoke requests with mismatched authorization scope', () => {
    const command = getCommand('admin.invoke');

    expect(
      command.execute(
        {},
        {
          viewId: 'admin.application.authorization',
          action: 'list',
          authorizationScope: 'admin',
        },
      ),
    ).toEqual({ ok: false, reason: 'admin 鉴权范围与页面模块不匹配' });
  });
});
