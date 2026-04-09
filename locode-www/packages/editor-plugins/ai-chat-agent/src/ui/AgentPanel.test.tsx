import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PluginContext, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { AgentPanel } from './AgentPanel';
import type { AgentChatClient } from '../agent/agent-loop';

function createPersistence(initialValue?: unknown): PluginPersistenceService {
  const store = new Map<string, unknown>();
  if (initialValue !== undefined) {
    store.set('ai-chat-agent:session', initialValue);
  }
  return {
    getJSON: vi.fn(async (namespace: string, key: string) => {
      return store.get(`${namespace}:${key}`) as any;
    }),
    setJSON: vi.fn(async (namespace: string, key: string, value: unknown) => {
      store.set(`${namespace}:${key}`, value);
    }),
    remove: vi.fn(async (namespace: string, key: string) => {
      store.delete(`${namespace}:${key}`);
    }),
  };
}

function mockModelList() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: [
          {
            id: 'demo-model',
            name: 'Demo Model',
            provider: 'demo',
          },
        ],
      }),
    })),
  );
}

describe('AgentPanel', () => {
  it('shows onboarding, renders a turn summary, and opens generated files', async () => {
    mockModelList();

    const persistence = createPersistence();
    const execute = vi.fn();
    const pluginContext = {
      persistence,
      commands: {
        execute,
      },
      filesystem: {
        createFile: vi.fn(async () => 'created-orders-page'),
        readFile: vi.fn(),
        writeFile: vi.fn(),
        deleteFile: vi.fn(),
        queryFileOptions: vi.fn(() => []),
      },
    } satisfies PluginContext;

    const responses = [
      '<tool name="create_json_file">\n{"docType":"page","baseName":"orders","content":{"name":"orders"}}\n</tool>',
      '已创建 `orders.page.json.txt`。',
    ];
    const client: AgentChatClient = {
      chatStream: vi.fn(async function* () {
        yield { delta: responses.shift() ?? '' };
      }),
    };

    const { container } = render(<AgentPanel pluginContext={pluginContext} client={client} />);

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toHaveValue('demo-model');
    });

    expect(screen.getByText('直接描述你想创建或修改的业务需求。')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '创建一个订单页面文档' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('已创建 `orders.page.json.txt`。')).toBeInTheDocument();
    });

    expect(screen.getByText('本轮总结')).toBeInTheDocument();
    expect(screen.getByText('以下总结基于本轮真实创建、修改或删除的 shadow docs。')).toBeInTheDocument();
    expect(screen.getByText(/ai-agent-turn-.*\.json/)).toBeInTheDocument();
    expect(container.textContent?.indexOf('已完成文档创建：Created orders.page.json.txt')).toBeLessThan(
      container.textContent?.indexOf('本轮总结') ?? Number.POSITIVE_INFINITY,
    );

    fireEvent.click(screen.getByRole('button', { name: 'orders.page.json.txt' }));

    expect(execute).toHaveBeenCalledWith('tab.open', { fileId: 'created-orders-page' });
    expect(persistence.setJSON).toHaveBeenCalled();
    expect(persistence.setJSON).toHaveBeenCalledWith(
      'ai-chat-agent',
      expect.stringMatching(/^debug-log:ai-agent-turn-.*\.json$/),
      expect.objectContaining({
        prompt: '创建一个订单页面文档',
        model: 'demo-model',
        thinkingEnabled: true,
        result: expect.objectContaining({
          status: 'completed',
        }),
      }),
    );
  });

  it('confirms before clearing conversation', async () => {
    mockModelList();
    const confirm = vi.fn(async () => false);

    const persistence = createPersistence();
    const pluginContext = {
      persistence,
      dialogs: {
        confirm,
      },
      filesystem: {
        createFile: vi.fn(),
        readFile: vi.fn(),
        writeFile: vi.fn(),
        deleteFile: vi.fn(),
        queryFileOptions: vi.fn(() => []),
      },
    } satisfies PluginContext;
    const client: AgentChatClient = {
      chatStream: vi.fn(async function* () {
        yield { delta: '已回复。' };
      }),
    };

    render(<AgentPanel pluginContext={pluginContext} client={client} />);

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toHaveValue('demo-model');
    });

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '测试清空确认' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('已回复。')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '清空对话' }));

    await waitFor(() => {
      expect(confirm).toHaveBeenCalledWith(
        '确认清空当前对话吗？这只会清空聊天记录，不会删除已生成的文件。',
      );
    });
    expect(screen.getByText('已回复。')).toBeInTheDocument();
  });

  it('uses an in-chat confirmation card before deleting and deletes through fs.deleteNode', async () => {
    mockModelList();

    const persistence = createPersistence();
    const execute = vi.fn(async () => undefined);
    const pluginContext = {
      persistence,
      commands: {
        execute,
      },
      dialogs: {
        confirm: vi.fn(async () => true),
      },
      filesystem: {
        createFile: vi.fn(),
        readFile: vi.fn(),
        writeFile: vi.fn(),
        deleteFile: vi.fn(),
        queryFileOptions: vi.fn(() => [
          { label: 'orders.page.json.txt', rawValue: 'page-file', path: 'db.page-file' },
        ]),
      },
    } satisfies PluginContext;
    const responses = [
      '<tool name="delete_json_file">\n{"name":"orders.page.json.txt"}\n</tool>',
      '已删除 `orders.page.json.txt`。',
    ];
    const client: AgentChatClient = {
      chatStream: vi.fn(async function* () {
        yield { delta: responses.shift() ?? '' };
      }),
    };

    render(<AgentPanel pluginContext={pluginContext} client={client} />);

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toHaveValue('demo-model');
    });

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '删除订单页面文档' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('删除确认')).toBeInTheDocument();
      expect(screen.getByText('orders.page.json.txt')).toBeInTheDocument();
    });

    expect(pluginContext.dialogs.confirm).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalledWith('fs.deleteNode', { nodeId: 'page-file' });

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('fs.deleteNode', { nodeId: 'page-file' });
      expect(screen.getByText('已删除 `orders.page.json.txt`。')).toBeInTheDocument();
    });

    expect(pluginContext.filesystem.deleteFile).not.toHaveBeenCalled();
    expect(screen.getByText('本轮已删除 1 个页面文档。')).toBeInTheDocument();
    expect(screen.getByText('删除文档')).toBeInTheDocument();
  });

  it('normalizes legacy stored messages into the new message model', async () => {
    mockModelList();

    const persistence = createPersistence({
      conversationId: 'legacy-conversation',
      thinkingEnabled: false,
      messages: [
        {
          id: 'legacy-user',
          role: 'user',
          content: '旧问题',
          timestamp: 1,
        },
        {
          id: 'legacy-assistant',
          role: 'assistant',
          content: '旧回答',
          timestamp: 2,
        },
        {
          id: 'legacy-summary',
          role: 'summary',
          content: '',
          timestamp: 3,
          turnSummary: {
            status: 'completed_no_writes',
            stageLabel: '整理结果',
            outcome: '本轮已回复分析结果，但没有实际创建、修改或删除文档。',
            changedFiles: [],
            nextSuggestions: ['继续补充需求。'],
            notice: '旧总结',
          },
        },
      ],
    });
    const pluginContext = {
      persistence,
      filesystem: {
        createFile: vi.fn(),
        readFile: vi.fn(),
        writeFile: vi.fn(),
        deleteFile: vi.fn(),
        queryFileOptions: vi.fn(() => []),
      },
    } satisfies PluginContext;
    const client: AgentChatClient = {
      chatStream: vi.fn(async function* () {
        yield { delta: '不会用到' };
      }),
    };

    render(<AgentPanel pluginContext={pluginContext} client={client} />);

    await waitFor(() => {
      expect(screen.getByText('旧问题')).toBeInTheDocument();
      expect(screen.getByText('旧回答')).toBeInTheDocument();
      expect(screen.getByText('本轮总结')).toBeInTheDocument();
      expect(screen.getByText('旧总结')).toBeInTheDocument();
    });
  });
});
