import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { PreviewCanvasStage } from './PreviewCanvasStage';

vi.mock('@shenbi/editor-ui', () => ({
  usePageDebugRuntimeContext: () => ({ debugActive: false, debugRunEpoch: 0 }),
  usePageDebugStore: (selector: (state: { files: Record<string, unknown> }) => unknown) =>
    selector({ files: {} }),
}));

vi.mock('../runtime/ScenarioRuntimeView', () => ({
  ScenarioRuntimeView: () => <div data-testid="runtime-view" />,
}));

function makeSchema(viewport?: PageSchema['viewport']): PageSchema {
  return {
    id: 'test-page',
    ...(viewport ? { viewport } : {}),
    body: {
      component: 'Container',
      children: '内容',
    },
  };
}

function renderStage(schema: PageSchema) {
  return render(
    <PreviewCanvasStage
      appMode="shell"
      activeScenario="test-page"
      schema={schema}
      shellGenerationLock={false}
      shellGenerationReason=""
    />,
  );
}

describe('PreviewCanvasStage', () => {
  it('固定画布保持满高容器，支持百分比高度布局', () => {
    const { container } = renderStage(makeSchema({ mode: 'fixed', width: 1200, height: 800 }));
    const root = screen.getByTestId('runtime-view').parentElement?.parentElement;

    expect(root).toBe(container.firstElementChild);
    expect(root).toHaveClass('h-full');
    expect(root).toHaveClass('min-h-screen');
    expect(screen.getByTestId('runtime-view').parentElement).toHaveClass('flex-1');
  });

  it('内容画布不再用 min-h-screen 撑高 iframe', () => {
    const { container } = renderStage(makeSchema({ mode: 'content', widthMode: 'fill' }));
    const root = screen.getByTestId('runtime-view').parentElement?.parentElement;

    expect(root).toBe(container.firstElementChild);
    expect(root).not.toHaveClass('h-full');
    expect(root).not.toHaveClass('min-h-screen');
    expect(screen.getByTestId('runtime-view').parentElement).not.toHaveClass('flex-1');
  });
});
