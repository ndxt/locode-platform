import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createShadowDocsViewerPlugin, isShadowDocMatch, resolveShadowDocKind } from './plugin';

function createCanvasRenderContext() {
  return {
    surface: {},
    environment: {},
    canvasHost: {
      selection: {},
      editing: {},
      overlay: {},
      interaction: {},
    },
    document: undefined,
  };
}

describe('createShadowDocsViewerPlugin', () => {
  it('注册 db 文件的 canvas renderer，并只匹配 shadow docs 文件名', () => {
    const plugin = createShadowDocsViewerPlugin();
    const renderer = plugin.contributes?.canvasRenderers?.[0];

    expect(renderer?.fileTypes).toEqual(['db']);
    expect(resolveShadowDocKind({ name: 'opportunity.page.json.txt', type: 'db' })).toBe('page');
    expect(resolveShadowDocKind({ path: '/shadow/customer.api.json.txt', type: 'db' })).toBe('api');
    expect(resolveShadowDocKind({ name: 'customer.model.json.txt', type: 'db' })).toBe('model');
    expect(resolveShadowDocKind({ name: 'plain.txt', type: 'db' })).toBeNull();
    expect(
      isShadowDocMatch({
        file: {
          id: 'db-1',
          name: 'opportunityList.page.json.txt',
          path: '/shadow/opportunityList.page.json.txt',
          type: 'db',
        },
        content: { route: '/opportunity/list' },
      }),
    ).toBe(true);
    expect(
      isShadowDocMatch({
        file: {
          id: 'db-2',
          name: 'notes.txt',
          type: 'db',
        },
      }),
    ).toBe(false);
  });

  it('渲染中文说明和只读 JSON 预览', () => {
    const plugin = createShadowDocsViewerPlugin();
    const renderer = plugin.contributes?.canvasRenderers?.[0];
    expect(renderer).toBeDefined();

    render(
      <div>
        {renderer?.render({
          ...createCanvasRenderContext(),
          file: {
            id: 'db-1',
            name: 'opportunityList.page.json.txt',
            path: '/shadow/opportunityList.page.json.txt',
            type: 'db',
          },
          content: {
            route: '/opportunity/list',
            columns: [{ key: 'opportunityName', title: '商机名称' }],
          },
        })}
      </div>,
    );

    expect(screen.getByText('页面 Shadow Docs')).toBeInTheDocument();
    expect(screen.getByText('opportunityList.page.json.txt')).toBeInTheDocument();
    expect(
      screen.getByText(
        '这是页面 shadow docs，目前没有专用可视化编辑器，可先查看 JSON 内容或在对应编辑器中继续调整。',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/"route": "\/opportunity\/list"/)).toBeInTheDocument();
    expect(screen.getByText(/"opportunityName"/)).toBeInTheDocument();
  });
});
