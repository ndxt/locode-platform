import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import type { PageSchema } from '@shenbi/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RuntimePageView } from '../RuntimePageView';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver ??= ResizeObserverStub as typeof ResizeObserver;

afterEach(() => {
  cleanup();
});

describe('AgentBubble runtime component', () => {
  it('passes editor DOM markers to a stable wrapper without creating a session eagerly', async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({ sessionId: 'unexpected' }),
    ) as unknown as typeof fetch;
    const schema: PageSchema = {
      id: 'agent-page',
      body: {
        id: 'agent-bubble-node',
        component: 'AgentBubble',
        className: 'agent-bubble-shell',
        style: { marginTop: 12 },
        props: {
          agentProfileId: 'support-agent',
          title: '业务助手',
          displayMode: 'inline',
          allowUpload: false,
        },
      },
    };

    render(
      <BrowserRouter>
        <RuntimePageView
          schema={schema}
          fetcher={fetcher}
          agentRuntimeFetcher={fetcher}
          gatewayExecutor={vi.fn()}
          applicationId="demo-app"
        />
      </BrowserRouter>,
    );

    expect((await screen.findAllByText('业务助手')).length).toBeGreaterThan(0);
    const wrapper = document.querySelector('[data-shenbi-node-id="agent-bubble-node"]');
    expect(wrapper).toHaveAttribute('data-shenbi-component-type', 'AgentBubble');
    expect(wrapper).toHaveClass('agent-bubble-shell');
    expect(wrapper).toHaveStyle({ marginTop: '12px' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('opens a floating chat and streams an assistant answer', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions')) {
        expect(JSON.parse(String(init?.body))).toEqual({
          profileId: 'support-agent',
          applicationId: 'demo-app',
          modelProvider: 'openai',
          model: 'gpt-4o',
          knowledgeBaseId: 'kb-hr',
          knowledgeFileIds: ['leave-policy', 'expense-policy'],
          toolSetId: 'oa-tools',
        });
        return jsonResponse({ sessionId: 'session-1' });
      }
      if (url.endsWith('/api/agent/runtime/sessions/session-1/messages/stream')) {
        return new Response(
          [
            'event: source',
            'data: {"id":"doc-1","title":"报销制度"}',
            '',
            'event: message_delta',
            'data: {"text":"需要提交发票"}',
            '',
            'event: message_done',
            'data: {"messageId":"message-1"}',
            '',
          ].join('\n'),
          { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
        );
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as unknown as typeof fetch;
    const schema: PageSchema = {
      id: 'agent-page',
      body: [
        {
          component: 'AgentBubble',
          props: {
            agentProfileId: 'support-agent',
            title: '业务助手',
            defaultOpen: false,
            allowUpload: false,
            modelSelection: 'openai::gpt-4o',
            knowledgeBaseId: 'kb-hr',
            knowledgeFileIds: ['leave-policy', 'expense-policy'],
            toolSetId: 'oa-tools',
          },
        },
      ],
    };

    render(
      <BrowserRouter>
        <RuntimePageView
          schema={schema}
          fetcher={fetcher}
          agentRuntimeFetcher={fetcher}
          gatewayExecutor={vi.fn()}
          applicationId="demo-app"
        />
      </BrowserRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: '打开 AI 助手' }));
    expect((await screen.findAllByText('业务助手')).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
      target: { value: '报销要求是什么？' },
    });
    fireEvent.keyDown(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
      key: 'Enter',
      code: 'Enter',
    });

    await waitFor(() => {
      expect(screen.getByText('需要提交发票')).toBeInTheDocument();
      expect(screen.getByText('报销制度')).toBeInTheDocument();
    });
  });

  it('renders assistant deltas while the SSE stream is still open', async () => {
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
    const encoder = new TextEncoder();
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions')) {
        return jsonResponse({ sessionId: 'session-1' });
      }
      if (url.endsWith('/api/agent/runtime/sessions/session-1/messages/stream')) {
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              streamController = controller;
            },
          }),
          { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
        );
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as unknown as typeof fetch;
    const schema: PageSchema = {
      id: 'agent-page',
      body: [
        {
          component: 'AgentBubble',
          props: {
            agentProfileId: 'support-agent',
            title: '业务助手',
            displayMode: 'inline',
            allowUpload: false,
            showConversationList: false,
          },
        },
      ],
    };

    render(
      <BrowserRouter>
        <RuntimePageView
          schema={schema}
          fetcher={fetcher}
          agentRuntimeFetcher={fetcher}
          gatewayExecutor={vi.fn()}
          applicationId="demo-app"
        />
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
      expect(streamController).toBeDefined();
    });

    streamController?.enqueue(
      encoder.encode(['event: message_delta', 'data: {"text":"第一段"}', '', ''].join('\n')),
    );

    await waitFor(() => {
      expect(screen.getByText('第一段')).toBeInTheDocument();
    });

    streamController?.enqueue(
      encoder.encode(
        [
          'event: message_delta',
          'data: {"text":"\\n\\n**第二段**"}',
          '',
          'event: message_done',
          'data: {"messageId":"message-1"}',
          '',
          '',
        ].join('\n'),
      ),
    );
    streamController?.close();

    await waitFor(() => {
      expect(screen.getByText('第二段')).toBeInTheDocument();
    });
  });
});

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json' },
  });
}
