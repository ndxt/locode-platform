import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import type { PageSchema } from '@shenbi/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RuntimePageView } from '../RuntimePageView';
import { AgentBubble } from './AgentBubble';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver ??= ResizeObserverStub as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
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
      expect(document.querySelectorAll('time')).toHaveLength(2);
    });

    const initialTimes = Array.from(document.querySelectorAll('time'), time => time.getAttribute('datetime'));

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
      expect(Array.from(document.querySelectorAll('time'), time => time.getAttribute('datetime'))).toEqual(initialTimes);
    });
  });

  it('runs onToolSuccess actions when a runtime tool succeeds', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions')) {
        return jsonResponse({ sessionId: 'session-1' });
      }
      if (url.endsWith('/api/agent/runtime/sessions/session-1/messages/stream')) {
        return new Response(
          [
            'event: tool_success',
            'data: {"toolId":"leave_apply","success":true,"input":{"type":"事假"},"result":{"applyId":"L-001"},"message":"已提交"}',
            '',
            'event: message_delta',
            'data: {"text":"请假申请已提交。"}',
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
      state: {
        refreshedTool: { default: '未刷新' },
      },
      body: {
        component: 'Container',
        children: [
          {
            component: 'Typography.Text',
            children: '{{state.refreshedTool}}',
          },
          {
            component: 'AgentBubble',
            events: {
              onToolSuccess: [
                {
                  type: 'setState',
                  key: 'refreshedTool',
                  value: '{{event.input.type}}',
                },
              ],
            },
            props: {
              agentProfileId: 'support-agent',
              title: '请假助手',
              displayMode: 'inline',
              allowUpload: false,
              showConversationList: false,
              toolSetId: 'leave-ai-tools',
            },
          },
        ],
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

    expect(await screen.findByText('未刷新')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
      target: { value: '帮我申请明天年假' },
    });
    fireEvent.keyDown(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
      key: 'Enter',
      code: 'Enter',
    });

    await waitFor(() => {
      expect(screen.getByText('事假')).toBeInTheDocument();
      expect(screen.getByText('请假申请已提交。')).toBeInTheDocument();
    });
  });

  it('renders custom attachment copy and uploads accepted invoice images', async () => {
    const uploadedBodies: unknown[] = [];
    const locodeUploadBodies: unknown[] = [];
    const locodeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/apis/locode/file/upload/whole?')) {
        expect(url).toContain('applicationId=demo-app');
        expect(url).toContain('libraryId=demo-app');
        expect(url).toContain('folderPath=agent-runtime');
        locodeUploadBodies.push(init?.body);
        return jsonResponse({
          code: 0,
          data: {
            fileId: 'locode-file-1',
            fileName: 'invoice.png',
          },
        });
      }
      throw new Error(`Unexpected locode request: ${url}`);
    }) as unknown as typeof fetch;
    vi.stubGlobal('fetch', locodeFetch);
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions')) {
        return jsonResponse({ sessionId: 'session-1' });
      }
      if (url.endsWith('/api/agent/runtime/sessions/session-1/attachments')) {
        uploadedBodies.push(JSON.parse(String(init?.body)));
        return jsonResponse({
          attachmentId: 'attachment-1',
          fileId: 'locode-file-1',
          name: 'invoice.png',
          extracted: true,
        });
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
            title: '报销助手',
            displayMode: 'inline',
            accept: '.jpg,.jpeg,.png,.webp',
            allowUpload: true,
            maxFiles: 10,
            showConversationList: false,
            attachmentDisplay: 'dropzone',
            uploadTitle: '上传发票图片',
            uploadDescription: '支持 JPG、PNG、WEBP，可多张',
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

    expect((await screen.findAllByText('上传发票图片')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('支持 JPG、PNG、WEBP，可多张').length).toBeGreaterThan(0);

    const file = new File(['fake png'], 'invoice.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    fireEvent.change(input!, { target: { files: [file] } });

    await waitFor(() => {
      expect(locodeUploadBodies).toHaveLength(1);
      expect(uploadedBodies).toHaveLength(1);
    });
    expect(uploadedBodies[0]).toEqual({ fileId: 'locode-file-1' });
  });

  it('keeps Locode uploaded invoice images visible when runtime recognition fails', async () => {
    const locodeFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/apis/locode/file/upload/whole?')) {
        return jsonResponse({
          code: 0,
          data: {
            fileId: 'locode-file-1',
            fileName: 'invoice.png',
          },
        });
      }
      throw new Error(`Unexpected locode request: ${url}`);
    }) as unknown as typeof fetch;
    vi.stubGlobal('fetch', locodeFetch);
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions')) {
        return jsonResponse({ sessionId: 'session-1' });
      }
      if (url.endsWith('/api/agent/runtime/sessions/session-1/attachments')) {
        expect(JSON.parse(String(init?.body))).toEqual({ fileId: 'locode-file-1' });
        return jsonResponse({
          attachmentId: 'attachment-1',
          fileId: 'locode-file-1',
          name: 'invoice.png',
          extracted: false,
          error: '发票图片识别失败：Model request failed (http_404): 404',
        });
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
            title: '报销助手',
            displayMode: 'inline',
            accept: '.jpg,.jpeg,.png,.webp',
            allowUpload: true,
            showConversationList: false,
            uploadTitle: '上传发票图片',
            uploadDescription: '支持 JPG、PNG、WEBP，可多张',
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

    const file = new File(['fake png'], 'invoice.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    fireEvent.change(input!, { target: { files: [file] } });

    expect(
      await screen.findByText('发票图片识别失败：Model request failed (http_404): 404'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('invoice.png')).toBeInTheDocument();
  });
});

it('reserves attachment slots across pending uploads and omits attachments when disabled', async () => {
  let resolveSession!: (response: Response) => void;
  const session = new Promise<Response>((resolve) => {
    resolveSession = resolve;
  });
  let fileCount = 0;
  let attachmentCount = 0;
  const sent: unknown[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/api/agent/runtime/sessions')) return session;
    if (url.includes('/file/upload/whole?'))
      return jsonResponse({ code: 0, data: { fileId: `file-${++fileCount}` } });
    if (url.endsWith('/attachments'))
      return jsonResponse({ attachmentId: `attachment-${++attachmentCount}` });
    if (url.endsWith('/messages/stream')) {
      sent.push(JSON.parse(String(init?.body)));
      return new Response('event: message_done\ndata: {"messageId":"done"}\n\n', {
        headers: { 'content-type': 'text/event-stream' },
      });
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetcher);
  const { rerender } = render(
    <AgentBubble agentProfileId="support" displayMode="inline" maxFiles={2} />,
  );
  const choose = (name: string) =>
    fireEvent.change(screen.getByLabelText('选择聊天附件'), {
      target: { files: [new File(['text'], name, { type: 'text/plain' })] },
    });
  choose('first.txt');
  choose('second.txt');
  choose('third.txt');
  expect(screen.getByRole('alert')).toHaveTextContent('最多添加 2 个附件');
  expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/sessions'))).toHaveLength(1);
  await act(async () => resolveSession(jsonResponse({ sessionId: 'session-1' })));
  await waitFor(() =>
    expect(screen.getAllByRole('link', { name: '已添加 · 查看文件' })).toHaveLength(2),
  );
  expect(fileCount).toBe(2);
  rerender(
    <AgentBubble agentProfileId="support" displayMode="inline" maxFiles={2} allowUpload={false} />,
  );
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'hello' } });
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', code: 'Enter' });
  await waitFor(() => expect(sent).toEqual([{ message: 'hello' }]));
});

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json' },
  });
}
