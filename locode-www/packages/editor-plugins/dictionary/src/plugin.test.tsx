import { describe, expect, it } from 'vitest';
import { createDictionaryPlugin } from './plugin';

describe('createDictionaryPlugin', () => {
  it('contributes dictionary activity, sidebar panel, and workbench views', () => {
    const plugin = createDictionaryPlugin();

    expect(plugin.contributes?.activityBarItems?.map((item) => item.id)).toEqual(['dict']);
    expect(plugin.contributes?.activityBarItems?.[0]?.target).toEqual({
      type: 'panel',
      panelId: 'dictionary',
    });
    expect(plugin.contributes?.primaryPanels?.map((panel) => panel.id)).toEqual(['dictionary']);
    expect(plugin.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'dictionary.dict',
      'dictionary.validation',
      'dictionary.permissionExpression',
      'dictionary.constant',
    ]);
  });
});
