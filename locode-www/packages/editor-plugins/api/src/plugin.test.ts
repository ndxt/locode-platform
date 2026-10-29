import { describe, expect, it, vi } from 'vitest';
import { collectPluginContributes, defineEditorPlugin } from './plugin';
import type { InspectorTabContribution } from './contributions';
const SearchIcon = () => null;
const DataIcon = () => null;

describe('defineEditorPlugin', () => {
  it('保持声明对象不变', () => {
    const plugin = defineEditorPlugin({
      id: 'test.plugin',
      name: 'Test Plugin',
    });

    expect(plugin.id).toBe('test.plugin');
    expect(plugin.name).toBe('Test Plugin');
  });
});

describe('collectPluginContributes', () => {
  it('preserves live text getters and contribution identities without reading display text', () => {
    let label = '保存';
    const readText = vi.fn(() => label);
    const execute = vi.fn();
    const render = vi.fn(() => null);
    const command = {
      id: 'live.save',
      get title() {
        return readText();
      },
      execute,
    };
    const getTabLabel = vi.fn((tab: { fileName: string }) => tab.fileName + label);
    const view = {
      id: 'live.view',
      getTabLabel,
      get label() {
        return readText();
      },
      render,
    };
    const menu = {
      id: 'live.menu',
      get label() {
        return readText();
      },
      commandId: command.id,
      target: 'toolbar-start' as const,
    };
    const plugin = defineEditorPlugin({
      id: 'live.plugin',
      name: 'Live Plugin',
      contributes: { commands: [command], workbenchViews: [view], menus: [menu] },
    });
    const resolved = collectPluginContributes([plugin]);

    expect(readText).not.toHaveBeenCalled();
    expect(getTabLabel).not.toHaveBeenCalled();
    expect(resolved.commands[0]).toBe(command);
    expect(resolved.workbenchViews[0]).toBe(view);
    expect(resolved.menus[0]).toBe(menu);
    expect(resolved.commands[0]?.title).toBe('保存');
    label = 'Save';
    expect(resolved.commands[0]?.title).toBe('Save');
    expect(resolved.workbenchViews[0]?.label).toBe('Save');
    expect(resolved.menus[0]?.label).toBe('Save');
    expect(resolved.commands[0]?.execute).toBe(execute);
    expect(resolved.workbenchViews[0]?.render).toBe(render);
  });

  it('preserves same-id inspector candidates and their live labels and subscriptions', () => {
    let label = '页面属性';
    const readText = vi.fn(() => label);
    const unsubscribe = vi.fn();
    const subscribe = vi.fn(() => unsubscribe);
    const shouldRender = vi.fn(() => true);
    const render = vi.fn(() => null);
    const pageTab: InspectorTabContribution = {
      id: 'file-settings',
      get label() {
        return readText();
      },
      order: 20,
      docTypes: ['page'],
      shouldRender,
      subscribe,
      render,
    };
    const apiTab: InspectorTabContribution = {
      id: 'file-settings',
      label: 'API Settings',
      order: 10,
      docTypes: ['api'],
      render: () => null,
    };
    const resolved = collectPluginContributes([
      defineEditorPlugin({
        id: 'page-settings',
        name: 'Page Settings',
        contributes: { inspectorTabs: [pageTab] },
      }),
      defineEditorPlugin({
        id: 'api-settings',
        name: 'API Settings',
        contributes: { inspectorTabs: [apiTab] },
      }),
    ]);

    expect(resolved.inspectorTabs).toHaveLength(2);
    expect(resolved.inspectorTabs[0]).toBe(apiTab);
    expect(resolved.inspectorTabs[1]).toBe(pageTab);
    expect(readText).not.toHaveBeenCalled();
    expect(shouldRender).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
    expect(resolved.inspectorTabs[1]?.label).toBe('页面属性');
    label = 'Page Settings';
    expect(resolved.inspectorTabs[1]?.label).toBe('Page Settings');
    expect(resolved.inspectorTabs[1]?.shouldRender).toBe(shouldRender);
    expect(resolved.inspectorTabs[1]?.render).toBe(render);
    expect(resolved.inspectorTabs[1]?.subscribe).toBe(subscribe);
    const listener = vi.fn();
    const cleanup = resolved.inspectorTabs[1]?.subscribe?.(listener);
    expect(subscribe).toHaveBeenCalledWith(listener);
    cleanup?.();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('聚合并按 id 覆盖贡献项', () => {
    const execute = vi.fn();
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.a',
        name: 'Plugin A',
        contributes: {
          activityBarItems: [{ id: 'search', label: 'Search', icon: SearchIcon, order: 10 }],
          commands: [
            {
              id: 'cmd.save',
              title: 'Save',
              aliases: ['persist schema'],
              keywords: ['save', 'schema'],
              order: 10,
              execute,
            },
          ],
          menus: [
            {
              id: 'menu.save',
              label: 'Save',
              commandId: 'cmd.save',
              target: 'toolbar-start',
              group: 'file',
              order: 10,
            },
          ],
          contextMenus: [
            {
              id: 'context.copy',
              label: 'Copy Node',
              commandId: 'node.copy',
              group: 'edit',
              order: 10,
            },
          ],
          shortcuts: [
            {
              id: 'shortcut.save',
              commandId: 'cmd.save',
              keybinding: 'Mod+S',
              order: 10,
              priority: 1,
              when: 'editorFocused',
            },
          ],
        },
      }),
      defineEditorPlugin({
        id: 'plugin.b',
        name: 'Plugin B',
        contributes: {
          activityBarItems: [
            { id: 'search', label: '搜索', icon: DataIcon, order: 10 },
            { id: 'data', label: 'Data', icon: DataIcon, order: 20 },
          ],
          commands: [
            {
              id: 'cmd.save',
              title: '保存',
              aliases: ['save schema'],
              keywords: ['store'],
              order: 5,
              execute,
            },
          ],
          menus: [
            {
              id: 'menu.save',
              label: '保存',
              commandId: 'cmd.save',
              target: 'toolbar-start',
              group: 'file',
              order: 5,
            },
            {
              id: 'menu.assistant',
              label: 'Assistant',
              commandId: 'cmd.assistant',
              target: 'toolbar-end',
              group: 'assist',
              order: 20,
            },
          ],
          contextMenus: [
            {
              id: 'context.copy',
              label: 'Duplicate Node',
              commandId: 'node.duplicate',
              group: 'edit',
              order: 5,
            },
            {
              id: 'context.delete',
              label: 'Delete Node',
              commandId: 'node.delete',
              group: 'danger',
              order: 20,
            },
          ],
          shortcuts: [
            {
              id: 'shortcut.save',
              commandId: 'cmd.save',
              keybinding: 'Mod+Shift+S',
              order: 5,
              priority: 10,
              when: 'editorFocused && !inputFocused',
            },
          ],
          auxiliaryPanels: [
            {
              id: 'assistant',
              label: 'Assistant',
              order: 10,
              floatable: true,
              render: () => null,
            },
          ],
        },
      }),
    ];

    const resolved = collectPluginContributes(plugins);

    expect(resolved.activityBarItems.map((item) => item.id)).toEqual(['search', 'data']);
    expect(resolved.activityBarItems[0]?.label).toBe('搜索');
    expect(resolved.commands).toHaveLength(1);
    expect(resolved.commands[0]?.title).toBe('保存');
    expect(resolved.commands[0]?.aliases).toEqual(['save schema']);
    expect(resolved.commands[0]?.keywords).toEqual(['store']);
    expect(resolved.menus.map((item) => item.id)).toEqual(['menu.save', 'menu.assistant']);
    expect(resolved.menus[0]?.label).toBe('保存');
    expect(resolved.menus[0]?.target).toBe('toolbar-start');
    expect(resolved.menus[1]?.group).toBe('assist');
    expect(resolved.contextMenus.map((item) => item.id)).toEqual([
      'context.copy',
      'context.delete',
    ]);
    expect(resolved.contextMenus[0]?.label).toBe('Duplicate Node');
    expect(resolved.contextMenus[1]?.group).toBe('danger');
    expect(resolved.shortcuts).toHaveLength(1);
    expect(resolved.shortcuts[0]).toMatchObject({
      id: 'shortcut.save',
      keybinding: 'Mod+Shift+S',
      priority: 10,
      when: 'editorFocused && !inputFocused',
    });
    expect(resolved.auxiliaryPanels.map((item) => item.id)).toEqual(['assistant']);
    expect(resolved.auxiliaryPanels[0]?.floatable).toBe(true);
  });

  it('允许插件返回清理函数作为激活结果', async () => {
    const cleanup = vi.fn();
    const plugin = defineEditorPlugin({
      id: 'plugin.activate',
      name: 'Plugin Activate',
      activate: async () => cleanup,
    });

    const result = await plugin.activate?.({} as never);

    expect(typeof result).toBe('function');
    result?.();
    expect(cleanup).toHaveBeenCalled();
  });

  it('保留 canvas renderer 的可选 matches 匹配函数', () => {
    const matches = vi.fn(() => true);
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.canvas-matches',
        name: 'Canvas Matches Plugin',
        contributes: {
          canvasRenderers: [
            {
              id: 'renderer.db',
              docTypes: ['tableDesign'],
              matches,
              render: () => null,
            },
          ],
        },
      }),
    ];

    const resolved = collectPluginContributes(plugins);

    expect(resolved.canvasRenderers).toHaveLength(1);
    expect(resolved.canvasRenderers[0]?.matches).toBe(matches);
    expect(
      resolved.canvasRenderers[0]?.matches?.({
        file: {
          id: 'db-1',
          name: 'shadow.page.json.txt',
          type: 'tableDesign',
          path: '/shadow.page.json.txt',
        },
        content: { name: 'shadow' },
      }),
    ).toBe(true);
  });
});

it('collects contextual bottom-panel tabs in order without adding a PluginContext service', () => {
  const tabs = collectPluginContributes([
    defineEditorPlugin({
      id: 'one',
      name: 'One',
      contributes: {
        bottomPanelTabs: [
          { id: 'review', label: '评审', order: 20, docTypes: ['ontology'], render: () => null },
          { id: 'fields', label: '字段', order: 10, render: () => null },
        ],
      },
    }),
  ]).bottomPanelTabs;
  expect(tabs.map((tab) => tab.id)).toEqual(['fields', 'review']);
  expect(collectPluginContributes().bottomPanelTabs).toEqual([]);
});
