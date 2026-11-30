import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import { ScenarioRuntimeView } from './ScenarioRuntimeView';

vi.mock('@shenbi/editor-ui', () => ({
  usePageDebugStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      recordActionEvent: vi.fn(),
      createActionDebugController: () => undefined,
      bindRuntime: vi.fn(),
      unbindRuntime: vi.fn(),
      updateRuntimeSnapshot: vi.fn(),
    }),
}));

function makeFileUploadSchema(): PageSchema & { body: SchemaNode } {
  return {
    id: 'file-upload-preview',
    body: {
      component: 'FileUpload',
      props: {
        buttonText: '选择文件',
      },
    },
  };
}

describe('ScenarioRuntimeView FileUpload', () => {
  it.each(['page', 'mobile'] as const)('在 %s 画布中显示文件选择按钮', (surface) => {
    render(<ScenarioRuntimeView schema={makeFileUploadSchema()} surface={surface} designMode />);

    expect(screen.queryByText('未知组件: FileUpload')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '选择文件' })).toBeInTheDocument();
  });
  it('在受控模式只回显当前值的文件名，不创建原生链接', () => {
    const schema = makeFileUploadSchema();
    schema.body!.props = {
      value: ['current-file'],
      fileAccessMode: 'controlled',
      fileInfos: [
        { fileId: 'current-file', fileName: '申请材料.pdf' },
        { fileId: 'other', fileName: '其他办件.pdf' },
      ],
    };
    const { container } = render(<ScenarioRuntimeView schema={schema} />);
    expect(screen.getByText('申请材料.pdf')).toBeInTheDocument();
    expect(screen.queryByText('其他办件.pdf')).not.toBeInTheDocument();
    expect(container.querySelector('a[href]')).toBeNull();
    expect(container.querySelector('img[src]')).toBeNull();
  });
});
