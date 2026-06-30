import { describe, expect, it, vi } from 'vitest';
import { createReactPagePlugin } from './plugin';

vi.mock('./ReactPageEditor', () => ({
  ReactPageEditor: () => null,
}));

vi.mock('@shenbi/editor-plugin-setter', () => ({
  SetterPanel: () => null,
}));

describe('createReactPagePlugin', () => {
  it('registers canvas, file context panels and inspector tabs for react-page', () => {
    const plugin = createReactPagePlugin();

    expect(plugin.contributes?.canvasRenderers?.[0]?.fileTypes).toEqual(['react-page']);
    expect(plugin.contributes?.fileContextPanels?.map((panel) => panel.id)).toEqual([
      'react-page.components',
      'react-page.outline',
      'react-page.context',
    ]);
    expect(plugin.contributes?.inspectorTabs?.map((tab) => tab.id)).toEqual([
      'react-page.props',
      'react-page.style',
      'react-page.source',
    ]);
    expect(plugin.contributes?.inspectorTabs?.every((tab) => tab.fileTypes?.includes('react-page'))).toBe(
      true,
    );
  });
});
