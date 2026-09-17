import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { GatewayDocumentConfigPanel } from './GatewayDocumentConfigPanel';

afterEach(cleanup);

describe('Gateway document module options', () => {
  it.each([undefined, 'app_common'])(
    'shows one common module for stored module %s',
    async (moduleId) => {
      const request = vi.fn().mockResolvedValue([
        { moduleId: 'entry', moduleName: '应用入口', moduleType: 'A' },
        { moduleId: 'app_common', moduleName: '通用模块', moduleType: 'C' },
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
      expect(select).toHaveValue('string:app_common');
      expect(onChange).not.toHaveBeenCalled();
      fireEvent.change(select, { target: { value: 'string:entry' } });
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ moduleId: 'entry' }));
      fireEvent.change(select, { target: { value: 'string:app_common' } });
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ moduleId: 'app_common' }),
      );
    },
  );
});
