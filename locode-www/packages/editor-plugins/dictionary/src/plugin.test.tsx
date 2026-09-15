import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { createDictionaryPlugin } from './plugin';

const { dictionaryManagementView } = vi.hoisted(() => ({
  dictionaryManagementView: vi.fn(() => null),
}));

vi.mock('./components/DictionarySidebarPanel', () => ({
  DictionarySidebarPanel: () => null,
}));

vi.mock('./components/DictionaryPlaceholderView', () => ({
  DictionaryPlaceholderView: () => null,
}));

vi.mock('./components/ResourceManagementView', () => ({
  DictionaryManagementView: dictionaryManagementView,
  PermissionExpressionsView: () => null,
  ValidationRulesView: () => null,
}));

describe('createDictionaryPlugin', () => {
  it('contributes a dictionary activity linked to its workbench views', () => {
    const plugin = createDictionaryPlugin();

    expect(plugin.contributes?.activityBarItems?.map((item) => item.id)).toEqual(['dict']);
    expect(plugin.contributes?.activityBarItems?.[0]?.target).toEqual({
      type: 'panel',
      panelId: 'dictionary',
    });
    expect(plugin.contributes?.activityBarItems?.[0]?.label).toBe('配置与管理');
    expect(plugin.contributes?.activityBarItems?.[0]?.order).toBe(60);
    expect(plugin.contributes?.activityBarItems?.[0]?.relatedFileTypes).toEqual([
      'dict',
      'db',
      'menu',
    ]);
    expect(plugin.contributes?.activityBarItems?.[0]?.relatedViewIds).toEqual([
      'dictionary.resources',
      'permission.menu',
      'permission.role',
      'permission.grant',
      'dictionary.dict',
      'dictionary.validation',
      'dictionary.permissionExpression',
      'dictionary.constant',
    ]);
    expect(plugin.contributes?.primaryPanels?.map((panel) => panel.id)).toEqual(['dictionary']);
    expect(plugin.contributes?.primaryPanels?.[0]?.label).toBe('配置与管理');
    expect(plugin.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'dictionary.resources',
      'dictionary.dict',
      'dictionary.validation',
      'dictionary.permissionExpression',
      'dictionary.constant',
    ]);
  });

  it('forwards external refresh parameters to the dictionary view', () => {
    const plugin = createDictionaryPlugin();
    const view = plugin.contributes?.workbenchViews?.find(
      (contribution) => contribution.id === 'dictionary.dict',
    );
    const context = {} as any;

    render(
      view?.render(context, {
        fileId: 'workbench:dictionary.dict',
        fileName: '数据字典',
        viewId: 'dictionary.dict',
        params: {
          refreshKey: 2,
          catalogCode: '  ATT_APPLY_TYPE  ',
        },
      }),
    );

    expect(dictionaryManagementView).toHaveBeenCalledWith(
      expect.objectContaining({
        pluginContext: context,
        refreshKey: 2,
        catalogCode: 'ATT_APPLY_TYPE',
      }),
      undefined,
    );
  });
});
