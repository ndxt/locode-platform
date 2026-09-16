import { App } from 'antd';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { createAdminPlugin } from '../../../../../packages/editor-plugins/admin/src/plugin';
import { AdminDictsBlock } from '../../../../../packages/editor-plugins/admin/src/block/AdminDictsBlock';

vi.mock('../../../../../packages/editor-plugins/admin/src/components/AdminWorkbenchView', () => ({
  AdminWorkbenchView: () => null,
}));

afterEach(cleanup);

describe('organization administrator dictionary options', () => {
  function setup(fail = false) {
    const invoke = vi.fn(async () => {
      if (fail) throw new Error('后台拒绝跨租户读取');
      return { ok: true, data: [{ dataCode: 'PT', dataValue: '日常岗位' }] };
    });
    const plugin = createAdminPlugin({
      runtimeContext: { topUnit: 'Toftxj8v', tenantRole: 'orgAdmin' },
      hostAdapters: [{ id: 'dictionary-test', supports: () => true, invoke }],
    });
    const command = plugin.contributes!.commands!.find((item) => item.id === 'admin.invoke')!;
    const execute = vi.fn((_id, payload) => command.execute({} as never, payload));
    const context = {
      pluginId: `dictionary-${Math.random()}`,
      backend: { topUnit: 'Toftxj8v' },
      commands: { execute },
    } as unknown as PluginContext;
    return { invoke, execute, context, command };
  }

  it.each([
    ['ST', 'Toftxj8v-ST'],
    ['RT', 'Toftxj8v-RT'],
    ['PR', 'Toftxj8v-PR'],
    ['RL', 'Toftxj8v-RL'],
  ])(
    'loads %s through the host without querying tenant administration',
    async (catalogCode, expectedCode) => {
      const { context, execute, invoke } = setup();
      render(
        <App>
          <AdminDictsBlock pluginContext={context} catalogCode={catalogCode} value="PT" />
        </App>,
      );
      await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
      expect(execute).toHaveBeenCalledTimes(1);
      expect(execute.mock.calls[0]?.[1]).toMatchObject({
        viewId: 'admin.resource.dictionary',
        action: 'detail',
        params: { catalogCode: expectedCode },
      });
    },
  );

  it('preserves backend rejection and blocks tenant management', async () => {
    const { command, invoke } = setup(true);
    const request = {
      viewId: 'admin.resource.dictionary',
      authorizationScope: 'admin',
      params: { catalogCode: 'other-ST' },
    };
    expect(await command.execute({} as never, { ...request, action: 'detail' })).toMatchObject({
      ok: false,
      reason: '后台拒绝跨租户读取',
    });
    for (const action of ['getCurrentTenant', 'update']) {
      expect(
        await command.execute({} as never, { ...request, viewId: 'admin.tenant.current', action }),
      ).toMatchObject({
        ok: false,
      });
    }
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
