import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import { collectGatewayDiagnostics } from './gateway-diagnostics';
import { buildGatewayPaletteAssets } from './components/gateway-palette-assets';
import { GatewayDocumentConfigPanel } from './components/GatewayDocumentConfigPanel';
import { createGatewayPlugin } from './plugin';
import type { GatewayDocumentSchema } from './types';

afterEach(async () => {
  cleanup();
  useDiagnosticStore.getState().clearAllDiagnostics();
  await i18n.changeLanguage('zh-CN');
});

it('updates palette captions and stable contributions while retaining canonical drag payloads', async () => {
  await i18n.changeLanguage('zh-CN');
  const plugin = createGatewayPlugin();
  const panels = plugin.contributes!.fileContextPanels!;
  const renderPanel = panels[0]!.render;
  const zh = buildGatewayPaletteAssets('zh-CN');
  const payloads = zh.flatMap((group) => group.assets.map((asset) => asset.dragPayload));
  const original = JSON.stringify(payloads);
  await i18n.changeLanguage('en-US');
  const en = buildGatewayPaletteAssets('en-US');
  expect(en.find((group) => group.id === 'database')!.name).toBe('Database');
  expect(panels[0]!.label).toBe('Components');
  expect(panels[0]!.render).toBe(renderPanel);
  expect(en.flatMap((group) => group.assets.map((asset) => asset.dragPayload))).toEqual(payloads);
  expect(JSON.stringify(payloads)).toBe(original);
  await i18n.changeLanguage('zh-CN');
  expect(panels[0]!.label).toBe('组件');
});

it('refreshes stored diagnostic getters and display projections with stable IDs and data', async () => {
  await i18n.changeLanguage('zh-CN');
  const document: GatewayDocumentSchema = {
    id: 'user-file',
    name: '用户接口',
    type: 'api-gateway',
    nodes: [
      {
        id: 'user-query',
        kind: 'sql-query',
        label: '用户查询名称',
        position: { x: 0, y: 0 },
        config: {},
      },
    ],
    edges: [],
  };
  const original = JSON.stringify(document);
  const context = {
    file: { id: document.id, type: 'api', name: document.name },
    content: document,
  };
  const diagnostics = await collectGatewayDiagnostics(context);
  const missing =
    diagnostics.find((entry) => entry.code === 'GW_NODE_REQUIRED_PROP') ??
    diagnostics.find((entry) => entry.anchors?.nodeId === 'user-query');
  expect(missing).toBeDefined();
  useDiagnosticStore.getState().replaceFileDiagnostics(document.id, { gateway: diagnostics });
  const id = missing!.id;
  expect(missing!.message).toContain('用户查询名称');
  expect(missing!.message).toContain('必填');
  await i18n.changeLanguage('en-US');
  expect(
    useDiagnosticStore
      .getState()
      .getFileDiagnostics(document.id)
      .find((entry) => entry.id === id),
  ).toBe(missing);
  expect(missing!.message).toContain('required configuration');
  expect(
    useDiagnosticStore.getState().getFileProjection(document.id).nodeFirstMessage['user-query'],
  ).toContain('required configuration');
  const recollected = await collectGatewayDiagnostics(context);
  expect(recollected.map((entry) => entry.id).sort()).toEqual(
    diagnostics.map((entry) => entry.id).sort(),
  );
  expect(JSON.stringify(document)).toBe(original);
  await i18n.changeLanguage('zh-CN');
  expect(missing!.message).toContain('必填');
});

it('keeps an unsaved API settings draft and module request across language changes without writes', async () => {
  await i18n.changeLanguage('zh-CN');
  const request = vi
    .fn()
    .mockResolvedValue([
      { applicationId: 'app', moduleId: 'common', moduleName: '用户通用模块', moduleType: 'C' },
    ]);
  const onChange = vi.fn();
  const meta = {
    taskType: 'G' as const,
    routeUrl: '/original',
    requestBodyType: 'obj',
    optDesc: '用户接口正文',
  };
  const original = JSON.stringify(meta);
  render(
    <GatewayDocumentConfigPanel
      fileId="api-settings-file"
      pluginContext={{ backend: { applicationId: 'app', request } }}
      meta={meta}
      onChange={onChange}
    />,
  );
  await waitFor(() =>
    expect(screen.getByRole('option', { name: '用户通用模块' })).toBeInTheDocument(),
  );
  expect(screen.queryByText('api-settings-file')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '复制文件ID' })).not.toBeInTheDocument();
  const draft = screen.getByRole('textbox', { name: 'routeUrl' });
  act(() => {
    draft.textContent = '/unsaved';
    fireEvent.input(draft);
  });
  const writes = onChange.mock.calls.length;
  await act(async () => {
    await i18n.changeLanguage('en-US');
  });
  expect(screen.getByText('API settings')).toBeInTheDocument();
  expect(screen.queryByText('api-settings-file')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Copy file ID' })).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'routeUrl' })).toBe(draft);
  expect(draft.textContent).toBe('/unsaved');
  expect(screen.getByRole('option', { name: '用户通用模块' })).toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledTimes(writes);
  expect(JSON.stringify(meta)).toBe(original);
  await act(async () => {
    await i18n.changeLanguage('zh-CN');
  });
  expect(screen.getByRole('textbox', { name: 'routeUrl' })).toBe(draft);
  expect(draft.textContent).toBe('/unsaved');
  expect(onChange).toHaveBeenCalledTimes(writes);
});
