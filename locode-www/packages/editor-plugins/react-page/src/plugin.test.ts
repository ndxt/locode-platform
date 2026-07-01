import { describe, expect, it, vi } from 'vitest';
import { createReactPagePlugin } from './plugin';

vi.mock('./ReactPageEditor', () => ({
  ReactPageEditor: () => null,
}));

describe('createReactPagePlugin', () => {
  it('registers only the react-page canvas renderer', () => {
    const plugin = createReactPagePlugin();

    expect(plugin.contributes?.canvasRenderers?.[0]?.fileTypes).toEqual(['react-page']);
    expect(plugin.contributes?.fileContextPanels).toBeUndefined();
    expect(plugin.contributes?.inspectorTabs).toBeUndefined();
  });
});
