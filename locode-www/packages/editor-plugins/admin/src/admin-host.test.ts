import { describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { i18n } from '@shenbi/i18n';
import { adminText } from './i18n';
import {
  buildAdminHostInvokeRequest,
  normalizeAdminHostInvokeResult,
  parseAdminHostInvokeRequest,
} from './admin-host';
import { getAdminPageModule } from './admin-page-modules';
import { createAdminPlugin } from './plugin';

vi.mock('./components/AdminWorkbenchView', () => ({ AdminWorkbenchView: () => null }));

describe('admin resource state host action', () => {
  const pageModule = getAdminPageModule('admin.myApplications')!;
  const params = { applicationId: 'application-01' };

  it('keeps local adapter feedback live across locale changes without invoking again', async () => {
    await i18n.changeLanguage('zh-CN');
    const invoke = vi.fn().mockResolvedValue({
      ok: false,
      get reason() {
        return adminText('hostAdapterUnavailable');
      },
    });
    const plugin = createAdminPlugin({
      hostAdapters: [{ id: 'test.local-feedback', supports: () => true, invoke }],
    });
    const command = plugin.contributes!.commands!.find((item) => item.id === 'admin.invoke')!;
    const result = normalizeAdminHostInvokeResult(
      await command.execute(
        {} as PluginContext,
        buildAdminHostInvokeRequest(pageModule, 'resourceState', params),
      ),
    );
    const chinese = (result as { reason: string }).reason;
    try {
      await i18n.changeLanguage('en-US');
      expect((result as { reason: string }).reason).toBe(adminText('hostAdapterUnavailable'));
      expect((result as { reason: string }).reason).not.toBe(chinese);
      expect(invoke).toHaveBeenCalledOnce();
    } finally {
      await i18n.changeLanguage('zh-CN');
    }
  });

  it('accepts the resource state request made by the applications page', () => {
    const request = buildAdminHostInvokeRequest(pageModule, 'resourceState', params);

    expect(parseAdminHostInvokeRequest(request)).toEqual({
      ok: true,
      pageModule,
      request,
    });
  });

  it('dispatches resource state to the host adapter and returns the project generation', async () => {
    const resourceState = { applicationId: params.applicationId, generation: '7' };
    const invoke = vi.fn().mockResolvedValue({ ok: true, data: resourceState });
    const plugin = createAdminPlugin({
      hostAdapters: [
        {
          id: 'test.application-resources',
          supports: (context) => context.request.action === 'resourceState',
          invoke,
        },
      ],
      runtimeContext: { topUnit: 'tenant-01' },
    });
    const command = plugin.contributes!.commands!.find((item) => item.id === 'admin.invoke')!;

    const result = await command.execute(
      {} as PluginContext,
      buildAdminHostInvokeRequest(pageModule, 'resourceState', params),
    );

    expect(result).toMatchObject({ ok: true, data: resourceState });
    expect(invoke).toHaveBeenCalledOnce();
    expect(invoke).toHaveBeenCalledWith({
      request: {
        viewId: 'admin.myApplications',
        action: 'resourceState',
        authorizationScope: 'application',
        params,
      },
      pageModule,
      runtimeContext: {
        topUnit: 'tenant-01',
        authorizationScope: 'application',
        businessDomain: 'application',
        viewId: 'admin.myApplications',
        hostNamespace: 'admin.application.myApplications',
      },
    });
  });

  it('still rejects unknown actions and mismatched authorization scopes', () => {
    const request = buildAdminHostInvokeRequest(pageModule, 'resourceState', params);

    expect(parseAdminHostInvokeRequest({ ...request, action: 'unknown' })).toEqual({
      ok: false,
      reason: '无效的 admin action',
    });
    expect(parseAdminHostInvokeRequest({ ...request, authorizationScope: 'admin' })).toEqual({
      ok: false,
      reason: 'admin 鉴权范围与页面模块不匹配',
    });
  });
});
