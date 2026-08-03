import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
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

function makeFileUploadSchema(): PageSchema {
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
  it('在 preview 画布中注册 FileUpload，避免显示未知组件', () => {
    render(<ScenarioRuntimeView schema={makeFileUploadSchema()} designMode />);

    expect(screen.queryByText('未知组件: FileUpload')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '选择文件' })).toBeInTheDocument();
  });
});
