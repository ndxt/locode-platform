import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { createDictionaryPlugin } from './plugin';
import { i18n } from '@shenbi/i18n';

const { dictionaryManagementView } = vi.hoisted(() => ({
  dictionaryManagementView: vi.fn(() => null),
}));

vi.mock('./components/DictionarySidebarPanel', () => ({
  DictionarySidebarPanel: () => null,
}));

vi.mock('./components/ResourceManagementView', () => ({
  DictionaryManagementView: dictionaryManagementView,
  PermissionExpressionsView: () => null,
  ValidationRulesView: () => null,
}));

describe('createDictionaryPlugin', () => {
  it('projects fixed refresh tab captions and preserves genuine catalog titles', async () => {
    await i18n.changeLanguage('zh-CN');
    const plugin = createDictionaryPlugin();
    const view = plugin.contributes!.workbenchViews!.find((item) => item.id === 'dictionary.dict')!;
    const fixedTab = {
      fileId: 'workbench:dictionary.dict',
      fileName: '数据字典',
      viewId: 'dictionary.dict',
      params: { catalogCode: 'ATT_APPLY_TYPE', platformTitle: true },
    };
    const businessTab = {
      ...fixedTab,
      fileName: '申请类别字典',
      params: { catalogCode: 'ATT_APPLY_TYPE' },
    };
    expect(view.getTabLabel!(fixedTab)).toBe('数据字典');
    try {
      await i18n.changeLanguage('en-US');
      expect(view.getTabLabel!(fixedTab)).toBe('Data Dictionaries');
      expect(view.getTabLabel!(businessTab)).toBe('申请类别字典');
      expect(fixedTab.fileName).toBe('数据字典');
    } finally {
      await i18n.changeLanguage('zh-CN');
    }
  });
  it('contributes a dictionary activity linked to its workbench views', () => {
    const plugin = createDictionaryPlugin();

    expect(plugin.contributes?.activityBarItems?.map((item) => item.id)).toEqual(['dict']);
    expect(plugin.contributes?.activityBarItems?.[0]?.target).toEqual({
      type: 'panel',
      panelId: 'dictionary',
    });
    expect(plugin.contributes?.activityBarItems?.[0]?.label).toBe('配置与管理');
    expect(plugin.contributes?.activityBarItems?.[0]?.order).toBe(60);
    expect(plugin.contributes?.activityBarItems?.[0]?.relatedFileTypes).toBeUndefined();
    expect(plugin.contributes?.activityBarItems?.[0]?.relatedViewIds).toEqual([
      'dictionary.resources',
      'permission.menu',
      'permission.role',
      'permission.grant',
      'dictionary.dict',
      'dictionary.validation',
      'dictionary.permissionExpression',
    ]);
    expect(plugin.contributes?.primaryPanels?.map((panel) => panel.id)).toEqual(['dictionary']);
    expect(plugin.contributes?.primaryPanels?.[0]?.label).toBe('配置与管理');
    expect(plugin.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'dictionary.resources',
      'dictionary.dict',
      'dictionary.validation',
      'dictionary.permissionExpression',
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
