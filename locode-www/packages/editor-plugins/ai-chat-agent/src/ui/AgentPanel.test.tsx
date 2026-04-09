import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PluginContext, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { AgentPanel } from './AgentPanel';
import type { AgentChatClient } from '../agent/agent-loop';

function createPersistence(): PluginPersistenceService {
  const store = new Map<string, unknown>();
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

describe('AgentPanel', () => {
  it('shows Chinese onboarding, renders a turn summary, and opens generated files', async () => {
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
    expect(screen.getByText('以下总结基于本轮真实创建/修改的 shadow docs。')).toBeInTheDocument();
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
});
