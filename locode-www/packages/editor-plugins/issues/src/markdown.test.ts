import { describe, expect, it } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  canonicalizeIssueMarkdown,
  createResourceHint,
  createResourceMarker,
  escapeHintHtml,
  materializeIssueMarkdown,
  resolveResourceReferences,
} from './markdown';

const context: PluginContext = {
  filesystem: {
    createFile: async () => '',
    readFile: async () => '',
    writeFile: async () => undefined,
    deleteFile: async () => undefined,
    queryFileOptions: (type) =>
      type === 'page'
        ? [
            {
              label: '订单列表（新）',
              rawValue: 'page-1',
              fileType: 'page',
              filePath: '/orders.page.json',
            },
          ]
        : [{ label: '<保存接口>', rawValue: 'api-1', fileType: 'api', filePath: '/save.api.json' }],
  },
};

describe('Issue Markdown markers', () => {
  it('keeps stable ids while resolving renames and deleted resources', () => {
    const markdown = `${createResourceMarker('page', 'page-1', '订单列表')}\n[@接口 已删除](#locode-resource/api/missing)`;
    expect(resolveResourceReferences(markdown, context)).toMatchObject([
      { fileId: 'page-1', currentLabel: '订单列表（新）', missing: false },
      { fileId: 'missing', missing: true },
    ]);
    expect(materializeIssueMarkdown(markdown, context)).toContain('@页面 订单列表（新）');
    expect(materializeIssueMarkdown(markdown, context)).toContain('资源已不存在');
  });

  it('canonicalizes preview urls and escapes hint html', async () => {
    expect(canonicalizeIssueMarkdown('![图](/apis/locode/file/download/preview/file-1)')).toBe(
      '![图](#locode-file/file-1)',
    );
    expect(escapeHintHtml('<img onerror="x">')).toBe('&lt;img onerror=&quot;x&quot;&gt;');
    const hints = await createResourceHint(context)('保存');
    expect(hints[0]?.html).toContain('&lt;保存接口&gt;');
    expect(hints[0]?.value).toContain('#locode-resource/api/api-1');
  });
});
