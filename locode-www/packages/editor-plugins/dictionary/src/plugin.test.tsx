import { describe, expect, it, vi } from 'vitest';
import { createDictionaryPlugin } from './plugin';

vi.mock('./components/DictionarySidebarPanel', () => ({
  DictionarySidebarPanel: () => null,
}));

vi.mock('./components/DictionaryPlaceholderView', () => ({
  DictionaryPlaceholderView: () => null,
}));

vi.mock('./components/ResourceManagementView', () => ({
  DictionaryManagementView: () => null,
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
    expect(plugin.contributes?.activityBarItems?.[0]?.relatedFileTypes).toEqual(['dict']);
    expect(plugin.contributes?.activityBarItems?.[0]?.relatedViewIds).toEqual([
      'dictionary.dict',
      'dictionary.validation',
      'dictionary.permissionExpression',
      'dictionary.constant',
    ]);
    expect(plugin.contributes?.primaryPanels?.map((panel) => panel.id)).toEqual(['dictionary']);
    expect(plugin.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'dictionary.dict',
      'dictionary.validation',
      'dictionary.permissionExpression',
      'dictionary.constant',
    ]);
  });
});
