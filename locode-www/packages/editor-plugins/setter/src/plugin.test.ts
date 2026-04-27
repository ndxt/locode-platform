import { describe, expect, it } from 'vitest';
import { createSetterPlugin } from './plugin';

describe('createSetterPlugin', () => {
  it('creates builtin inspector tabs', () => {
    const plugin = createSetterPlugin();

    expect(plugin.id).toBe('shenbi.plugin.setter');
    expect(plugin.contributes?.inspectorTabs?.map((tab) => tab.id)).toEqual([
      'props',
      'events',
      'logic',
      'style',
    ]);
    expect(plugin.contributes?.inspectorTabs?.map((tab) => tab.label)).toEqual([
      '属性',
      '事件',
      '高级',
      '样式',
    ]);
    expect(plugin.contributes?.inspectorTabs?.every((tab) => tab.icon)).toBe(true);
  });
});
