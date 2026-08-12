import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { CanvasRendererHostRuntime } from '@shenbi/editor-plugin-api';
import type { PageSchema } from '@shenbi/schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PageCanvasRenderer,
  buildApplicationsRuntimeUrl,
  resolvePageViewportConfig,
} from './PageCanvasRenderer';

describe('buildApplicationsRuntimeUrl', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/editor');
  });

  it('uses hash routing for the applications runtime page', () => {
    window.history.replaceState({}, '', '/editor?id=app-1&token=token-1&unit=unit-1');

    const url = buildApplicationsRuntimeUrl('page-1');

    expect(url).toContain('/locode2/applications/#/app/app-1/page/page-1?');
    expect(url).toContain('token=token-1');
    expect(url).toContain('unit=unit-1');
  });

  it('uses hash routing without application id', () => {
    const url = buildApplicationsRuntimeUrl('page-1');

    expect(url).toContain('/locode2/applications/#/page/page-1');
  });
});

describe('resolvePageViewportConfig', () => {
  it('keeps legacy pages on a fixed 1200 x 800 viewport', () => {
    expect(resolvePageViewportConfig(undefined)).toMatchObject({
      mode: 'fixed',
      widthMode: 'fixed',
      width: 1200,
      height: 800,
      widthLabel: '1200',
      heightLabel: '800',
      heightMode: 'fixed',
    });
  });

  it('renders content fill pages as 100% x auto without the 800px height floor', () => {
    expect(
      resolvePageViewportConfig({ mode: 'content', widthMode: 'fill' }, { fillWidth: 1200 }),
    ).toMatchObject({
      mode: 'content',
      widthMode: 'fill',
      width: 1200,
      height: 1,
      widthLabel: '100%',
      heightLabel: 'auto',
      heightMode: 'content',
    });
  });

  it('renders content fixed-width pages as px x auto', () => {
    expect(
      resolvePageViewportConfig({ mode: 'content', widthMode: 'fixed', width: 640 }),
    ).toMatchObject({
      mode: 'content',
      widthMode: 'fixed',
      width: 640,
      widthLabel: '640',
      heightLabel: 'auto',
      heightMode: 'content',
    });
  });

  it('uses explicit fixed viewport dimensions', () => {
    expect(resolvePageViewportConfig({ mode: 'fixed', width: 1366, height: 900 })).toMatchObject({
      mode: 'fixed',
      widthMode: 'fixed',
      width: 1366,
      height: 900,
      widthLabel: '1366',
      heightLabel: '900',
    });
  });
});

describe('PageCanvasRenderer viewport chrome', () => {
  it('reveals a schema node through the renderer host runtime', async () => {
    const currentSchema: PageSchema = {
      id: 'page-reveal',
      name: '定位页面',
      body: { id: 'target-card', component: 'Card', props: {}, children: [] },
    };
    let runtime: CanvasRendererHostRuntime | null = null;

    render(
      <PageCanvasRenderer
        file={{ id: 'page-reveal', type: 'page', name: '定位页面' }}
        content={currentSchema}
        environment={{ pluginContext: {} }}
        surface={{
          renderMode: 'direct',
          theme: 'light',
          children: <div data-shenbi-node-id="target-card">目标卡片</div>,
        }}
        canvasHost={{
          selection: {},
          editing: {},
          overlay: {},
          interaction: {
            onRuntimeReady: (nextRuntime) => {
              runtime = nextRuntime;
            },
          },
        }}
      />,
    );

    await waitFor(() => expect(runtime?.revealTarget).toBeTypeOf('function'));
    let result: unknown;
    await act(async () => {
      result = await runtime?.revealTarget?.({ kind: 'schema-node', id: 'target-card' });
    });
    expect(result).toBe('revealed');
  });

  it('does not render the viewport mode switch in the compact toolbar', () => {
    const currentSchema: PageSchema = {
      id: 'page-1',
      name: '测试页面',
      viewport: { mode: 'content', widthMode: 'fill' },
      body: { id: 'root', component: 'Container', props: {}, children: [] },
    };

    render(
      <PageCanvasRenderer
        file={{ id: 'page-1', type: 'page', name: '测试页面' }}
        content={currentSchema}
        environment={{
          pluginContext: {
            document: {
              getSchema: () => currentSchema,
              replaceSchema: vi.fn(),
            },
          },
        }}
        surface={{
          renderMode: 'direct',
          theme: 'light',
          children: <div data-shenbi-page-root>content</div>,
        }}
        canvasHost={{
          selection: {
            breadcrumbItems: [],
          },
          editing: {},
          overlay: {},
          interaction: {},
        }}
      />,
    );

    expect(screen.queryByRole('button', { name: '固定' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '内容' })).not.toBeInTheDocument();
    expect(screen.getAllByText('100%').length).toBeGreaterThan(0);
    expect(screen.getByText('auto')).toBeInTheDocument();
  });

  it('renders mobile files in a fixed phone design window without device switching', () => {
    const currentSchema: PageSchema = {
      id: 'mobile-1',
      name: '手机页面',
      viewport: { mode: 'fixed', width: 1200, height: 800 },
      body: { id: 'root', component: 'Container', props: {}, children: [] },
    };

    const { container } = render(
      <PageCanvasRenderer
        file={{ id: 'mobile-1', type: 'mobile', name: '手机页面' }}
        content={currentSchema}
        environment={{
          pluginContext: {
            document: {
              getSchema: () => currentSchema,
              replaceSchema: vi.fn(),
            },
          },
        }}
        surface={{
          renderMode: 'direct',
          theme: 'light',
          children: <div data-shenbi-page-root>mobile content</div>,
        }}
        canvasHost={{
          selection: {
            breadcrumbItems: [],
          },
          editing: {},
          overlay: {},
          interaction: {},
        }}
      />,
    );

    expect(container.querySelector('.device-frame--phone')).toBeInTheDocument();
    expect(screen.getByText('375')).toBeInTheDocument();
    expect(screen.getByText('667')).toBeInTheDocument();
    expect(screen.queryByTitle('Phone (375px)')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Tablet (768px)')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Desktop (1200px)')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Toggle Device Frame')).not.toBeInTheDocument();
  });
});
