import { beforeEach, describe, expect, it } from 'vitest';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import { createGatewayPlugin } from './plugin';

describe('createGatewayPlugin', () => {
  beforeEach(() => {
    useDiagnosticStore.getState().clearAllDiagnostics();
  });

  it('creates manifest with correct id', () => {
    const plugin = createGatewayPlugin();
    expect(plugin.id).toBe('shenbi.plugin.gateway');
    expect(plugin.name).toBe('API 工作流编辑器');
  });

  it('registers fileContextPanels for api file type', () => {
    const plugin = createGatewayPlugin();
    const panels = plugin.contributes?.fileContextPanels;
    expect(panels).toHaveLength(3);
    expect(panels?.[0].id).toBe('components');
    expect(panels?.[1].id).toBe('outline');
    expect(panels?.[2].id).toBe('context');
    expect(panels?.[0].fileTypes).toEqual(['api']);
  });

  it('registers canvasRenderers for api file type', () => {
    const plugin = createGatewayPlugin();
    const renderers = plugin.contributes?.canvasRenderers;
    expect(renderers).toHaveLength(1);
    expect(renderers?.[0].id).toBe('gateway-canvas');
    expect(renderers?.[0].fileTypes).toEqual(['api']);
  });

  it('registers inspectorTabs for api property panel overrides', () => {
    const plugin = createGatewayPlugin();
    const tabs = plugin.contributes?.inspectorTabs;
    expect(tabs).toHaveLength(2);
    expect(tabs?.[0].id).toBe('gateway-props');
    expect(tabs?.[0].fileTypes).toEqual(['api']);
    expect(tabs?.[1].id).toBe('gateway-logic');
    expect(tabs?.[1].fileTypes).toEqual(['api']);
  });

  it('registers gateway diagnostic provider', () => {
    const plugin = createGatewayPlugin();
    const providers = plugin.contributes?.diagnosticProviders;
    expect(providers).toHaveLength(1);
    expect(providers?.[0].id).toBe('shenbi.diagnostics.gateway');
    expect(providers?.[0].fileTypes).toEqual(['api']);
  });

  it('counts commandEnum node diagnostics in both outline and context badges', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('api-1', {
      gateway: [
        {
          id: 'diag-command-enum',
          level: 'error',
          code: 'GW_COMMAND_ENUM_SELECTED_VALUE_MISSING',
          message: '当前选择的数据不存在或无可用数据，请重新选择',
          file: { id: 'api-1', type: 'api', name: 'demo.api.json' } as any,
          anchors: {
            fileId: 'api-1',
            nodeId: 'query',
            fieldKey: 'tableId',
          },
          chain: {
            reference: 'api-1',
            scope: 'gateway',
            page: 'demo.api.json',
          },
        },
      ],
    });

    const plugin = createGatewayPlugin();
    const panels = plugin.contributes?.fileContextPanels ?? [];
    const outline = panels.find((panel) => panel.id === 'outline');
    const context = panels.find((panel) => panel.id === 'context');
    const badgeContext = {
      file: {
        id: 'api-1',
        name: 'demo.api.json',
        type: 'api',
      },
    } as any;

    expect(outline?.badgeCount?.(badgeContext)).toBe(1);
    expect(context?.badgeCount?.(badgeContext)).toBe(1);
  });
});
