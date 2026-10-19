import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { GatewayDocumentConfigPanel } from './GatewayDocumentConfigPanel';

afterEach(cleanup);

describe('Gateway document module options', () => {
  it.each([
    ['app_common', undefined],
    ['app_common', 'app_common'],
    ['native-current-common', undefined],
    ['existing-common-identity', 'existing-common-identity'],
  ])('shows the native common module %s for stored module %s', async (commonModuleId, moduleId) => {
    const request = vi.fn().mockResolvedValue([
      { applicationId: 'app', moduleId: 'entry', moduleName: '应用入口', moduleType: 'A' },
      { applicationId: 'app', moduleId: commonModuleId, moduleName: '通用模块', moduleType: 'C' },
      {
        applicationId: 'other',
        moduleId: 'foreign-common',
        moduleName: '外部通用模块',
        moduleType: 'C',
      },
    ]);
    const onChange = vi.fn();
    render(
      <GatewayDocumentConfigPanel
        pluginContext={{ backend: { applicationId: 'app', request } } as PluginContext}
        meta={{ moduleId }}
        onChange={onChange}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'moduleId' });
    await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(2));
    expect(within(select).getAllByRole('option', { name: /通用模块/ })).toHaveLength(1);
    expect(select).toHaveValue(`string:${commonModuleId}`);
    expect(within(select).queryByRole('option', { name: '外部通用模块' })).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: 'string:entry' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ moduleId: 'entry' }));
    fireEvent.change(select, { target: { value: `string:${commonModuleId}` } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ moduleId: commonModuleId }),
    );
  });

  it.each(['app_common', 'native-current-common'])(
    'excludes storage containers while preserving the real common module %s',
    async (commonModuleId) => {
      const request = vi.fn().mockResolvedValue([
        ...['_db', '_files', '_flow'].map((suffix) => ({
          applicationId: 'app',
          moduleId: 'app' + suffix,
          moduleName: '内部存储容器' + suffix,
          moduleType: 'C',
        })),
        { applicationId: 'app', moduleId: 'entry', moduleName: '业务模块', moduleType: 'O' },
        { applicationId: 'app', moduleId: commonModuleId, moduleName: '通用模块', moduleType: 'C' },
      ]);
      const onChange = vi.fn();
      render(
        <GatewayDocumentConfigPanel
          pluginContext={{ backend: { applicationId: 'app', request } } as PluginContext}
          onChange={onChange}
        />,
      );
      const select = screen.getByRole('combobox', { name: 'moduleId' });
      await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(2));
      expect(select).toHaveValue(`string:${commonModuleId}`);
      expect(
        within(select).queryByRole('option', { name: /内部存储容器/ }),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it.each(['common-two', 'app_flow_extra', 'app_FILES'])(
    'does not select an ambiguous common identity with %s',
    async (secondModuleId) => {
      const request = vi.fn().mockResolvedValue([
        { applicationId: 'app', moduleId: 'common-one', moduleName: '通用一', moduleType: 'C' },
        { applicationId: 'app', moduleId: secondModuleId, moduleName: '通用二', moduleType: 'C' },
      ]);
      const onChange = vi.fn();
      render(
        <GatewayDocumentConfigPanel
          pluginContext={{ backend: { applicationId: 'app', request } } as PluginContext}
          onChange={onChange}
        />,
      );
      await screen.findByRole('alert');
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('combobox', { name: 'moduleId' })).toHaveValue('string:');
    },
  );
});
