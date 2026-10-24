import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { i18n } from '@shenbi/i18n';

vi.mock('../canvas/iframe-pool', () => {
  function createMockIframe(): HTMLIFrameElement {
    const iframe = document.createElement('iframe');
    const iframeDocument = document.implementation.createHTMLDocument('shenbi-iframe');
    const rootElement = iframeDocument.createElement('div');
    rootElement.id = 'shenbi-iframe-root';
    iframeDocument.body.appendChild(rootElement);
    Object.defineProperty(iframeDocument, 'defaultView', {
      configurable: true,
      value: window,
    });

    Object.defineProperty(iframe, 'contentDocument', {
      configurable: true,
      value: iframeDocument,
    });
    Object.defineProperty(iframe, 'contentWindow', {
      configurable: true,
      value: window,
    });
    Object.defineProperty(iframe, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        top: 0,
        left: 0,
        right: 1200,
        bottom: 800,
        width: 1200,
        height: 800,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      }),
    });

    return iframe;
  }

  return {
    acquireIframeFromPool: vi.fn(async () => createMockIframe()),
    disposePooledIframe: vi.fn((iframe: HTMLIFrameElement | null | undefined) => iframe?.remove()),
  };
});

import { AppShell as RawAppShell } from './AppShell';
import { createPageCanvasPlugin } from '@shenbi/editor-plugin-page-canvas';

const pageCanvasPlugin = createPageCanvasPlugin();

type AppShellProps = Omit<React.ComponentProps<typeof RawAppShell>, 'workspaceId'> & {
  workspaceId?: string;
};

function AppShell(props: AppShellProps) {
  const mergedPlugins = React.useMemo(() => {
    const base = props.plugins ?? [];
    return [pageCanvasPlugin, ...base];
  }, [props.plugins]);
  return (
    <RawAppShell
      {...props}
      plugins={mergedPlugins}
      workspaceId={props.workspaceId ?? 'test-workspace'}
    />
  );
}

const getIframeDocument = Object.getOwnPropertyDescriptor(
  HTMLIFrameElement.prototype,
  'contentDocument',
)!.get!;

beforeEach(() => {
  vi.spyOn(HTMLIFrameElement.prototype, 'contentDocument', 'get').mockImplementation(function (
    this: HTMLIFrameElement,
  ) {
    const frameDocument = getIframeDocument.call(this) as Document | null;
    if (frameDocument && !vi.isMockFunction(frameDocument.addEventListener)) {
      vi.spyOn(frameDocument, 'addEventListener');
    }
    return frameDocument;
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function waitForSurfaceSelection(container: HTMLElement): Promise<HTMLIFrameElement> {
  let readyIframe!: HTMLIFrameElement;
  await waitFor(() => {
    const iframe = container.querySelector('iframe');
    expect(iframe?.contentDocument?.addEventListener).toHaveBeenCalledWith(
      'click',
      expect.any(Function),
      true,
    );
    readyIframe = iframe!;
  });
  return readyIframe;
}
describe('AppShell iframe canvas mode', () => {
  it('内容高度模式会把画布内容挂载到 iframe 文档内，并同步为像素高度', async () => {
    const view = render(
      <AppShell
        renderMode="iframe"
        pluginContext={{
          document: {
            getSchema: () => ({
              id: 'iframe-page',
              viewport: { mode: 'content', widthMode: 'fill' },
              body: { id: 'node-1', component: 'Container', props: {} },
            }),
            replaceSchema: vi.fn(),
          },
        }}
      >
        <div data-shenbi-node-id="node-1">Iframe Node</div>
      </AppShell>,
    );

    await waitFor(() => {
      const iframe = view.container.querySelector('iframe');
      expect(iframe).not.toBeNull();
      expect(iframe?.contentDocument?.getElementById('shenbi-iframe-root')?.textContent).toContain(
        'Iframe Node',
      );
    });

    const iframe = await waitForSurfaceSelection(view.container);
    const iframeRoot = iframe?.contentDocument?.getElementById('shenbi-iframe-root');
    const node = iframeRoot?.querySelector('[data-shenbi-node-id="node-1"]');
    expect(node).not.toBeNull();
    expect(iframe?.style.height).toMatch(/px$/);
  });

  it('iframe 模式下宿主层仍会保留 selection overlay', async () => {
    const view = render(
      <AppShell renderMode="iframe" selectedNodeSchemaId="node-1">
        <div data-shenbi-node-id="node-1" data-shenbi-component-type="Card">
          Iframe Node
        </div>
      </AppShell>,
    );

    await waitFor(() => {
      const iframe = view.container.querySelector('iframe');
      expect(iframe).not.toBeNull();
      expect(iframe?.contentDocument?.getElementById('shenbi-iframe-root')?.textContent).toContain(
        'Iframe Node',
      );
    });

    const iframe = await waitForSurfaceSelection(view.container);
    const iframeNode = iframe?.contentDocument?.querySelector('[data-shenbi-node-id="node-1"]');
    Object.defineProperty(iframeNode ?? {}, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        top: 96,
        left: 128,
        right: 288,
        bottom: 180,
        width: 160,
        height: 84,
        x: 128,
        y: 96,
        toJSON: () => undefined,
      }),
    });
    fireEvent(window, new Event('resize'));
    expect(iframe?.contentDocument?.getElementById('shenbi-iframe-root')?.textContent).toContain(
      'Iframe Node',
    );
    expect(view.container.querySelector('.selection-overlay')).not.toBeNull();
  });

  it('iframe 模式下点击节点选中，点击空白取消选中', async () => {
    const onCanvasSelectNode = vi.fn();
    const onCanvasDeselectNode = vi.fn();
    const view = render(
      <AppShell
        renderMode="iframe"
        onCanvasSelectNode={onCanvasSelectNode}
        onCanvasDeselectNode={onCanvasDeselectNode}
      >
        <div data-shenbi-node-id="node-1">Iframe Node</div>
      </AppShell>,
    );

    await waitFor(() => {
      const iframe = view.container.querySelector('iframe');
      expect(iframe?.contentDocument?.getElementById('shenbi-iframe-root')?.textContent).toContain(
        'Iframe Node',
      );
    });

    const iframe = await waitForSurfaceSelection(view.container);
    const iframeNode = iframe?.contentDocument?.querySelector('[data-shenbi-node-id="node-1"]');
    expect(iframeNode).not.toBeNull();

    fireEvent.click(iframeNode as Element);
    await waitFor(() => {
      expect(onCanvasSelectNode).toHaveBeenCalledWith('node-1');
    });

    fireEvent.click(iframe?.contentDocument?.body as HTMLBodyElement);
    await waitFor(() => {
      expect(onCanvasDeselectNode).toHaveBeenCalled();
    });
  });

  it('iframe 模式下点击交互控件会选中节点但不会触发控件业务', async () => {
    const onCanvasSelectNode = vi.fn();
    const onButtonClick = vi.fn();
    const view = render(
      <AppShell renderMode="iframe" onCanvasSelectNode={onCanvasSelectNode}>
        <button type="button" data-shenbi-node-id="node-1" onClick={onButtonClick}>
          Iframe Button
        </button>
      </AppShell>,
    );

    await waitFor(() => {
      const iframe = view.container.querySelector('iframe');
      expect(iframe?.contentDocument?.getElementById('shenbi-iframe-root')?.textContent).toContain(
        'Iframe Button',
      );
    });

    const iframe = await waitForSurfaceSelection(view.container);
    const iframeButton = iframe?.contentDocument?.querySelector('[data-shenbi-node-id="node-1"]');
    expect(iframeButton).not.toBeNull();

    fireEvent.pointerDown(iframeButton as Element);
    fireEvent.click(iframeButton as Element);

    expect(onCanvasSelectNode).toHaveBeenCalledWith('node-1');
    expect(onButtonClick).not.toHaveBeenCalled();
  });

  it('iframe 模式下宿主 action 条点击不会误触发取消选中', async () => {
    const duplicateExecute = vi.fn();
    const onCanvasDeselectNode = vi.fn();
    const view = render(
      <AppShell
        renderMode="iframe"
        selectedNodeSchemaId="node-1"
        selectedNodeTreeId="body.0"
        canDuplicateSelectedNode
        canDeleteSelectedNode
        onCanvasDeselectNode={onCanvasDeselectNode}
        pluginContext={{
          selection: {
            getSelectedNodeId: () => 'body.0',
          },
        }}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.canvas-actions',
            name: 'Canvas Actions',
            contributes: {
              commands: [
                {
                  id: 'canvas.duplicateSelectedNode',
                  title: 'Duplicate',
                  execute: duplicateExecute,
                },
                {
                  id: 'canvas.moveSelectedNodeUp',
                  title: 'Move Up',
                  enabledWhen: 'canCanvasMoveSelectionUp',
                  execute: () => undefined,
                },
                {
                  id: 'canvas.moveSelectedNodeDown',
                  title: 'Move Down',
                  enabledWhen: 'canCanvasMoveSelectionDown',
                  execute: () => undefined,
                },
                {
                  id: 'canvas.deleteSelectedNode',
                  title: 'Delete',
                  enabledWhen: 'canCanvasDeleteSelection',
                  execute: () => undefined,
                },
              ],
            },
          }),
        ]}
      >
        <div data-shenbi-node-id="node-1" data-shenbi-component-type="Card">
          Iframe Node
        </div>
      </AppShell>,
    );

    await waitFor(() => {
      const iframe = view.container.querySelector('iframe');
      expect(iframe?.contentDocument?.getElementById('shenbi-iframe-root')?.textContent).toContain(
        'Iframe Node',
      );
    });

    const iframe = await waitForSurfaceSelection(view.container);
    const iframeNode = iframe?.contentDocument?.querySelector('[data-shenbi-node-id="node-1"]');
    Object.defineProperty(iframeNode ?? {}, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        top: 72,
        left: 96,
        right: 256,
        bottom: 144,
        width: 160,
        height: 72,
        x: 96,
        y: 72,
        toJSON: () => undefined,
      }),
    });
    fireEvent(window, new Event('resize'));

    await waitFor(() => {
      expect(
        screen.getByRole('toolbar', {
          name: i18n.t('shellChrome.selection.actions', { ns: 'editorUi' }),
        }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTitle(i18n.t('selectionActions.duplicate', { ns: 'editorUi' })));
    expect(duplicateExecute).toHaveBeenCalled();
    expect(onCanvasDeselectNode).not.toHaveBeenCalled();
  });

  it('iframe 模式下支持通过 Ctrl 滚轮缩放画布', async () => {
    const view = render(
      <AppShell renderMode="iframe">
        <div data-shenbi-node-id="node-1">Iframe Node</div>
      </AppShell>,
    );

    await waitFor(() => {
      const iframe = view.container.querySelector('iframe');
      expect(iframe).not.toBeNull();
      expect(iframe?.contentDocument?.getElementById('shenbi-iframe-root')?.textContent).toContain(
        'Iframe Node',
      );
    });

    const zoomButton = view.container.querySelector(
      '.canvas-zoom-hud__scale',
    ) as HTMLButtonElement | null;
    expect(zoomButton?.textContent).toBe('100%');

    const iframe = await waitForSurfaceSelection(view.container);
    fireEvent.wheel(iframe?.contentDocument as Document, {
      ctrlKey: true,
      deltaY: -120,
      clientX: 320,
      clientY: 240,
    });

    await waitFor(() => {
      expect(zoomButton?.textContent).not.toBe('100%');
    });
  });

  it('iframe 模式下输入框聚焦时 Ctrl+S 仍会走宿主保存而不是浏览器默认保存', async () => {
    const hostExecute = vi.fn();
    const view = render(
      <AppShell
        renderMode="iframe"
        pluginContext={{
          commands: {
            execute: hostExecute,
          },
        }}
      >
        <input aria-label="iframe-editor-input" />
      </AppShell>,
    );

    await waitFor(() => {
      const iframe = view.container.querySelector('iframe');
      expect(iframe?.contentDocument?.getElementById('shenbi-iframe-root')).not.toBeNull();
    });

    const iframe = await waitForSurfaceSelection(view.container);
    const input = iframe?.contentDocument?.querySelector(
      '[aria-label="iframe-editor-input"]',
    ) as HTMLInputElement | null;
    expect(input).not.toBeNull();

    act(() => {
      input?.focus();
    });

    await waitFor(() => {
      fireEvent.keyDown(input as HTMLInputElement, { key: 's', ctrlKey: true });
      expect(hostExecute).toHaveBeenCalledWith('file.saveSchema', undefined);
    });
  });
});
