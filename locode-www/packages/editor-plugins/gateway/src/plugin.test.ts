import { beforeEach, describe, expect, it } from 'vitest';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import type { PluginContext, SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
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

  it('resolves gateway schema with HTTP metadata for page callGateway actions', async () => {
    const plugin = createGatewayPlugin();
    const command = plugin.contributes?.commands?.find(
      (item) => item.id === 'locode.schema.resolveGatewaySchema',
    );

    const commandContext: PluginContext = {
      filesystem: {
        createFile: async () => 'api-save',
        readFile: async () => ({
          id: 'api-save',
          name: '保存用户',
          type: 'api-gateway',
          nodes: [
            {
              id: 'start',
              kind: 'start',
              label: '开始',
              position: { x: 0, y: 0 },
              config: {},
            },
            {
              id: 'end',
              kind: 'end',
              label: '结束',
              position: { x: 120, y: 0 },
              config: {},
            },
          ],
          edges: [],
          meta: {
            taskType: 'P',
            routeUrl: '/users',
            requestBodyType: 'obj',
          },
        }),
        writeFile: async () => undefined,
        deleteFile: async () => undefined,
      },
    };

    const result = await command?.execute(commandContext, {
      fileId: 'api-save',
      fileName: '保存用户',
    });

    expect(result).toMatchObject({
      fileId: 'api-save',
      fileName: '保存用户',
      httpMethod: 'POST',
      taskType: 'P',
      requestBodyType: 'obj',
      routeUrl: '/users',
    });
  });

  it('counts shared node issues in the outline without rechecking', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('api-1', {
      gateway: [
        {
          level: 'error',
          code: 'gateway.nodeConfigRequired',
          messageKey: 'validation.gateway.nodeConfigRequired',
          params: { node: 'query', field: 'tableId' },
          target: { path: '/nodes/0/config/tableId', nodeId: 'query', fieldKey: 'tableId' },
        },
      ],
    });

    const plugin = createGatewayPlugin();
    const panels = plugin.contributes?.fileContextPanels ?? [];
    const outline = panels.find((panel) => panel.id === 'outline');
    const context = panels.find((panel) => panel.id === 'context');
    const badgeContext: SidebarTabRenderContext = {
      file: {
        id: 'api-1',
        name: 'demo.api.json',
        type: 'api',
      },
      selection: {},
      commands: {},
      environment: {},
    };

    expect(outline?.badgeCount?.(badgeContext)).toBe(1);
    expect(context?.badgeCount?.(badgeContext)).toBe(0);
    expect(useDiagnosticStore.getState().getFileDiagnostics('api-1')).toHaveLength(1);
  });
});
