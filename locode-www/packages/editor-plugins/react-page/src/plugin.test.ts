import { describe, expect, it, vi } from 'vitest';
import { createReactPagePlugin } from './plugin';

vi.mock('./ReactPageEditor', () => ({
  ReactPageEditor: () => null,
}));

vi.mock('./ReactPageModuleEditor', () => ({
  ReactPageModuleEditor: () => null,
}));

vi.mock('./ReactPagePanels', () => ({
  createReactPageInspectorTabs: () => [
    { id: 'react-page.props', label: '属性', fileTypes: ['react-page'], render: () => null },
    { id: 'react-page.style', label: '样式', fileTypes: ['react-page'], render: () => null },
    { id: 'react-page.events', label: '事件', fileTypes: ['react-page'], render: () => null },
    { id: 'react-page.source', label: '源码', fileTypes: ['react-page'], render: () => null },
  ],
}));

describe('createReactPagePlugin', () => {
  it('registers the react-page canvas renderer and inspector tabs', () => {
    const plugin = createReactPagePlugin();

    expect(plugin.contributes?.canvasRenderers?.map((renderer) => renderer.fileTypes)).toEqual([
      ['react-page'],
      ['react-page-module'],
    ]);
    expect(plugin.contributes?.fileContextPanels).toBeUndefined();
    expect(plugin.contributes?.inspectorTabs?.map((tab) => tab.id)).toEqual([
      'react-page.props',
      'react-page.style',
      'react-page.events',
      'react-page.source',
    ]);
  });
});
