import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApplicationsLocaleProvider } from '../locale';
import { createRuntimeConfirmAdapter } from './RuntimePageView';
import { RuntimePageView } from './RuntimePageView';

// Match Vite's browser entry: locale and lazy runtime components must share AntD contexts.
vi.mock('antd', async () => import('antd/es/index.js'));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver ??= ResizeObserverStub as typeof ResizeObserver;

afterEach(() => {
  cleanup();
});

describe('createRuntimeConfirmAdapter', () => {
  it('routes confirm action configs to AntD App modal APIs', async () => {
    const warning = vi.fn();
    const confirm = vi.fn();
    const onOk = vi.fn();
    const container = document.createElement('div');
    const adapter = createRuntimeConfirmAdapter({ confirm, warning }, () => container);

    expect(adapter).toBeTypeOf('function');
    adapter?.({
      type: 'warning',
      centered: true,
      title: '删除确认',
      content: '确认删除该记录？',
      onOk,
    });

    expect(warning).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '删除确认',
        centered: true,
        content: '确认删除该记录？',
        onOk,
        getContainer: expect.any(Function),
      }),
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(warning.mock.calls[0]?.[0].getContainer()).toBe(container);
  });

  it.each([undefined, false])(
    'preserves centered=%s without changing modal defaults',
    (centered) => {
      const confirm = vi.fn();
      const adapter = createRuntimeConfirmAdapter({ confirm }, () => document.body);
      adapter?.({ title: '确认', ...(centered !== undefined ? { centered } : {}) });

      const config = confirm.mock.calls[0]![0];
      if (centered === undefined) {
        expect(config).not.toHaveProperty('centered');
      } else {
        expect(config.centered).toBe(false);
      }
    },
  );

  it('falls back to modal.confirm when the specific modal type is unavailable', () => {
    const confirm = vi.fn();
    const adapter = createRuntimeConfirmAdapter({ confirm }, () => document.body);

    adapter?.({ type: 'error', title: '确认失败' });

    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '确认失败',
      }),
    );
  });
});

describe('RuntimePageView dialogs', () => {
  it.each([
    { label: 'application default', modalProps: {}, closes: false },
    { label: 'explicit mask.closable', modalProps: { mask: { closable: true } }, closes: true },
    { label: 'explicit maskClosable', modalProps: { maskClosable: true }, closes: true },
  ])('opens schema dialogs and honors $label', async ({ modalProps, closes }) => {
    const schema: PageSchema = {
      id: 'dialog-page',
      name: '弹窗测试页',
      body: {
        id: 'root',
        component: 'Container',
        children: [
          {
            id: 'open-dialog',
            component: 'Button',
            events: {
              onClick: [{ type: 'modal', id: 'record-form', open: true, payload: { id: 'new' } }],
            },
            children: '新增',
          },
        ],
      },
      dialogs: [
        {
          id: 'record-form',
          component: 'Modal',
          props: {
            title: '新增记录',
            open: false,
            ...modalProps,
          },
          children: [
            {
              id: 'dialog-content',
              component: 'Typography.Text',
              children: '表单内容',
            },
          ],
        },
      ],
    };

    render(
      <ApplicationsLocaleProvider>
        <BrowserRouter>
          <RuntimePageView
            schema={schema}
            fetcher={vi.fn() as unknown as typeof fetch}
            gatewayExecutor={vi.fn()}
          />
        </BrowserRouter>
      </ApplicationsLocaleProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '新 增' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: '新 增' }));

    await waitFor(() => {
      expect(screen.getByText('表单内容')).toBeInTheDocument();
    });
    const wrapper = screen.getByRole('dialog').closest('.ant-modal-wrap')!;
    fireEvent.mouseDown(wrapper);
    fireEvent.mouseUp(wrapper);
    fireEvent.click(wrapper);
    if (closes) {
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    } else {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
  });
});

it('scopes a shared page and its nested Model to each application host', async () => {
  const nested: PageSchema = {
    body: [],
    lifecycle: {
      onLoad: [
        {
          type: 'callMethod',
          name: 'loadRoles',
          params: { app: { applicationId: 'method-argument' } },
        },
      ],
    },
    methods: {
      loadRoles: {
        body: [
          {
            type: 'fetch',
            url: "{{ '/sys/power/appRole/' + encodeURIComponent(app.applicationId) }}",
          },
        ],
      },
    },
  };
  const page: PageSchema = {
    body: { component: 'Model', props: { fileId: 'role-picker' } },
    dataSources: {
      dictionaries: {
        auto: true,
        api: { url: "{{ '/dictionary/' + encodeURIComponent(app.applicationId) }}" },
      },
    },
  };
  const host = {
    schema: page,
    params: { app: { applicationId: 'page-argument' } },
    fileLoader: vi.fn().mockResolvedValue(nested),
    gatewayExecutor: vi.fn(),
  };
  const first = vi.fn<typeof fetch>().mockImplementation(async () => jsonResponse([]));
  const second = vi.fn<typeof fetch>().mockImplementation(async () => jsonResponse([]));
  render(
    <ApplicationsLocaleProvider>
      <BrowserRouter>
        <RuntimePageView
          {...host}
          applicationId="first"
          fileApplicationId="owner"
          fetcher={first}
        />
        <RuntimePageView {...host} fileApplicationId="second" fetcher={second} />
      </BrowserRouter>
    </ApplicationsLocaleProvider>,
  );
  await waitFor(() => {
    expect(first.mock.calls.map(([url]) => url).sort()).toEqual([
      '/dictionary/first',
      '/sys/power/appRole/first',
    ]);
    expect(second.mock.calls.map(([url]) => url).sort()).toEqual([
      '/dictionary/second',
      '/sys/power/appRole/second',
    ]);
  });
});

describe('mobile Dropdown item content', () => {
  function item(key: string, props: SchemaNode['props'] = {}): SchemaNode {
    return {
      id: `item-${key}`,
      component: 'Dropdown.Item',
      props: { key, title: key, ...props },
      children: [
        {
          component: 'Input',
          props: { placeholder: `${key} value` },
          events: { onChange: [{ type: 'setState', key: 'query', value: '{{ event }}' }] },
        },
      ],
    };
  }

  function renderDropdown(dropdown: SchemaNode) {
    const schema: PageSchema = {
      id: 'dropdown-page',
      surface: 'mobile',
      state: {
        active: { type: 'string', default: null },
        query: { type: 'string', default: '' },
        __permissions: { type: 'array', default: [] },
      },
      body: [
        dropdown,
        {
          component: 'Container',
          children: "{{ (state.active || 'closed') + '/' + state.query }}",
        },
      ],
    };
    render(
      <ApplicationsLocaleProvider>
        <BrowserRouter>
          <RuntimePageView schema={schema} fetcher={vi.fn()} gatewayExecutor={vi.fn()} />
        </BrowserRouter>
      </ApplicationsLocaleProvider>,
    );
  }

  it('opens a single uncontrolled item on demand and closes it through the mask', async () => {
    renderDropdown({ component: 'Dropdown', children: [item('Filter')] });
    const title = await screen.findByText('Filter');
    expect(screen.queryByPlaceholderText('Filter value')).not.toBeInTheDocument();
    fireEvent.click(title);
    const input = await screen.findByPlaceholderText('Filter value');
    expect(input).toBeVisible();
    fireEvent.change(input, { target: { value: 'needle' } });
    expect(await screen.findByText('closed/needle')).toBeVisible();
    fireEvent.click(document.querySelector('.adm-dropdown-popup-mask')!);
    await waitFor(() =>
      expect(title.closest('.adm-dropdown')).not.toHaveClass('adm-dropdown-open'),
    );
  });

  it('switches a controlled activeKey between distinct item bodies', async () => {
    renderDropdown({
      component: 'Dropdown',
      props: { activeKey: '{{ state.active }}' },
      events: { onChange: [{ type: 'setState', key: 'active', value: '{{ event }}' }] },
      children: [item('First', { destroyOnClose: true }), item('Second', { destroyOnClose: true })],
    });
    fireEvent.click(await screen.findByText('First'));
    const first = await screen.findByPlaceholderText('First value');
    expect(screen.getByText('First/')).toBeVisible();
    expect(screen.queryByPlaceholderText('Second value')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Second'));
    expect(await screen.findByPlaceholderText('Second value')).toBeVisible();
    expect(screen.getByText('Second/')).toBeVisible();
    expect(first).not.toBeInTheDocument();
  });

  it('opens the preset key with the matching loop row as the panel context', async () => {
    renderDropdown({
      component: 'Dropdown',
      props: { activeKey: 'Two' },
      children: [
        {
          component: 'Dropdown.Item',
          loop: { data: "{{ ['One', 'Skip', 'Two'] }}", itemKey: 'row', key: '{{ row }}' },
          if: "{{ row !== 'Skip' }}",
          props: { key: '{{ row }}', title: '{{ row }}' },
          children: [{ component: 'Input', props: { placeholder: "{{ row + ' value' }}" } }],
        },
      ],
    });
    expect(await screen.findByPlaceholderText('Two value')).toBeVisible();
    expect(screen.getByText('One')).toBeVisible();
    expect(screen.queryByPlaceholderText('One value')).not.toBeInTheDocument();
    expect(screen.queryByText('Skip')).not.toBeInTheDocument();
  });

  it.each([{ if: '{{ false }}' }, { permission: 'private-filter' }])(
    'keeps an excluded item and its panel out of the DOM with %o',
    async (guard) => {
      renderDropdown({
        component: 'Dropdown',
        props: { activeKey: 'Hidden' },
        children: [
          { ...item('Hidden', { forceRender: true }), ...guard },
          item('Public', { forceRender: true }),
        ],
      });
      await screen.findByPlaceholderText('Public value');
      expect(screen.queryByText('Hidden')).not.toBeInTheDocument();
      expect(screen.queryByPlaceholderText('Hidden value')).not.toBeInTheDocument();
    },
  );
});

describe('RuntimePageView Agent runtime', () => {
  it('fits only the container chain of a dedicated fill-container assistant', async () => {
    const assistant: SchemaNode = {
      component: 'AgentBubble',
      props: { displayMode: 'inline', fillContainer: true },
    };
    const page = (body: PageSchema['body']) => (
      <BrowserRouter>
        <RuntimePageView
          schema={{ id: 'assistant', body }}
          fetcher={vi.fn()}
          gatewayExecutor={vi.fn()}
        />
      </BrowserRouter>
    );
    const { container, rerender } = render(
      page([
        { component: 'Container', children: [{ component: 'Container', children: [assistant] }] },
      ]),
    );
    const layout = '[data-runtime-assistant-layout]';
    await waitFor(() => expect(container.querySelectorAll(layout)).toHaveLength(3));
    expect(container.querySelector(layout + '[data-agent-bubble-fill]')).toBeInTheDocument();
    rerender(page(assistant));
    expect(container.querySelectorAll(layout)).toHaveLength(1);
    rerender(page({ ...assistant, props: { displayMode: 'floating', fillContainer: true } }));
    expect(container.querySelector('[data-agent-bubble-fill]')).toBeNull();
    rerender(page({ component: 'Container', children: [{ component: 'Input' }, assistant] }));
    expect(container.querySelector('[data-agent-bubble-fill]')).toBeInTheDocument();
    expect(container.querySelector(layout)).toBeNull();
  });

  it('keeps AgentBubble requests on the raw agent runtime endpoint', async () => {
    const originalFetch = globalThis.fetch;
    const agentFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions')) {
        return jsonResponse({ sessionId: 'agent-session-1' });
      }
      if (url.endsWith('/api/agent/runtime/sessions/agent-session-1/messages/stream')) {
        return new Response(
          [
            'event: message_delta',
            'data: {"text":"Agent 正常返回"}',
            '',
            'event: message_done',
            'data: {"messageId":"message-1"}',
            '',
          ].join('\n'),
          { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
        );
      }
      throw new Error(`Unexpected agent request: ${url}`);
    }) as unknown as typeof fetch;
    const pageFetcher = vi.fn(
      async () => new Response('Not Found', { status: 404 }),
    ) as unknown as typeof fetch;
    const schema: PageSchema = {
      id: 'agent-runtime-page',
      name: 'Agent 运行页',
      body: [
        {
          id: 'agent-bubble',
          component: 'AgentBubble',
          props: {
            agentProfileId: 'support-agent',
            displayMode: 'inline',
            title: 'AI 助手',
            allowUpload: false,
            showConversationList: false,
          },
        },
      ],
    };

    globalThis.fetch = agentFetch;
    try {
      render(
        <BrowserRouter>
          <RuntimePageView schema={schema} fetcher={pageFetcher} gatewayExecutor={vi.fn()} />
        </BrowserRouter>,
      );

      fireEvent.change(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
        target: { value: '你好' },
      });
      fireEvent.keyDown(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
        key: 'Enter',
        code: 'Enter',
      });

      await waitFor(() => {
        expect(screen.getByText('Agent 正常返回')).toBeInTheDocument();
      });
      expect(agentFetch).toHaveBeenCalledWith(
        '/api/agent/runtime/sessions',
        expect.objectContaining({ method: 'POST' }),
      );
      expect(pageFetcher).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json' },
  });
}
