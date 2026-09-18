import { render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { ScenarioRuntimeView } from './ScenarioRuntimeView';

vi.mock('@shenbi/editor-ui', () => ({
  usePageDebugStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      recordActionEvent: vi.fn(),
      createActionDebugController: vi.fn(() => undefined),
      bindRuntime: vi.fn(),
      unbindRuntime: vi.fn(),
      updateRuntimeSnapshot: vi.fn(),
    }),
}));

describe('ScenarioRuntimeView AgentBubble preview', () => {
  beforeAll(() => {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });

  it('renders a visible composer in editor canvas preview', () => {
    const schema: PageSchema = {
      id: 'agent-bubble-preview',
      viewport: { mode: 'fixed', width: 1200, height: 800 },
      body: {
        id: 'agent-bubble-node',
        component: 'AgentBubble',
        props: {
          displayMode: 'inline',
          title: '油料仓库 AI 助手',
          welcomeMessage: '您好，请问有什么可以帮您？',
          placeholder: '输入问题，Enter 发送',
          width: 760,
          height: 620,
        },
      },
    };

    render(<ScenarioRuntimeView schema={schema} designMode />);

    expect(screen.getAllByText(/油料仓库 AI 助手/).length).toBeGreaterThan(0);
    expect(screen.getByPlaceholderText('输入问题，Enter 发送')).toBeInTheDocument();
    const wrapper = document.querySelector('[data-shenbi-node-id="agent-bubble-node"]');
    expect(wrapper).toHaveAttribute('data-shenbi-component-type', 'AgentBubble');
    expect(screen.getByRole('button', { name: '上传文件' })).toBeInTheDocument();
    expect(screen.queryByText('支持文档、PDF 和文本文件')).not.toBeInTheDocument();
  });
});
