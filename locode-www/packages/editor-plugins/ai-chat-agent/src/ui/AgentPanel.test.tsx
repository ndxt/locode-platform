import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { AgentPanel } from './AgentPanel';
import type { AgentChatClient } from '../agent/agent-loop';
import { resetAgentTraceClientState } from '../trace/client-state';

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

function createPersistenceHandle(initialValue?: unknown): {
  persistence: PluginPersistenceService;
  read(): unknown;
} {
  const store = new Map<string, unknown>();
  if (initialValue !== undefined) {
    store.set('ai-chat-agent:session', initialValue);
  }
  return {
    persistence: {
      getJSON: vi.fn(async (namespace: string, key: string) => {
        return store.get(`${namespace}:${key}`) as any;
      }),
      setJSON: vi.fn(async (namespace: string, key: string, value: unknown) => {
        store.set(`${namespace}:${key}`, value);
      }),
      remove: vi.fn(async (namespace: string, key: string) => {
        store.delete(`${namespace}:${key}`);
      }),
    },
    read: () => store.get('ai-chat-agent:session'),
  };
}

function mockModelList() {
  const traceDetails = new Map<string, unknown>();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/ai/models')) {
        return {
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
        };
      }
      if (url.endsWith('/api/ai/debug/agent-traces/sessions')) {
        const sessionId = 'trace-session-1';
        const detail = {
          id: sessionId,
          status: 'running',
          paused: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          taskSummary: '测试 Trace',
          roles: [],
          breakpointPolicy: 'none',
          turnCount: 0,
          repairCount: 0,
          warningCount: 0,
          highRisk: false,
          totalDurationMs: 0,
          slowestTurnMs: 0,
          maxPromptChars: 0,
          maxOutputBytes: 0,
          diagnosis: {
            level: 'good',
            headline: '正在执行',
            reason: '当前会话正在运行，暂未发现明显风险。',
            recommendedAction: '等待最新 turn 完成，或打开会话查看诊断详情。',
            warningCodes: [],
          },
          modelTurns: [],
          clientEvents: [],
          scorecard: {
            summary: {
              totalDurationMs: 0,
              slowestTurnMs: 0,
              turnCount: 0,
              repairCount: 0,
              toolRetryCount: 0,
              maxPromptChars: 0,
              maxOutputBytes: 0,
              hasContextBloat: false,
              hasLargeJsonRisk: false,
              templateCandidate: false,
            },
            warnings: [],
            highRisk: false,
            highlights: [],
          },
        };
        traceDetails.set(sessionId, detail);
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              sessionId,
              session: detail,
            },
          }),
        };
      }
      if (url.includes('/api/ai/debug/agent-traces/sessions/trace-session-1/events')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: traceDetails.get('trace-session-1'),
          }),
        };
      }
      if (url.includes('/api/ai/debug/agent-traces/sessions/trace-session-1')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: traceDetails.get('trace-session-1'),
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: {
            traceFile: '.ai-debug/agent-turns/mock.json',
          },
        }),
      };
    }),
  );
}

describe('AgentPanel', () => {
  beforeEach(() => {
    resetAgentTraceClientState();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetAgentTraceClientState();
  });

  it('shows an execution plan confirmation before creating files and renders a single final result message', async () => {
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
      '<execution_plan>\n{"summary":"准备创建订单页面文档。","tasks":[{"id":"task-page-orders","owner":"page-specialist","action":"create","docType":"page","fileName":"orders.page.json","purpose":"创建订单列表页面文档","acceptanceCriteria":["生成 orders.page.json","页面结构能表达订单列表场景"]}]}\n</execution_plan>',
      '<think>根据任务简报创建订单页面文档</think>\n<tool name="create_json_file">\n{"docType":"page","baseName":"orders","content":{"name":"orders"}}\n</tool>',
      '已完成订单页面文档创建。',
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
      target: { value: '创建一个订单页面文档' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('执行计划确认')).toBeInTheDocument();
      expect(screen.getByText('准备创建订单页面文档。')).toBeInTheDocument();
      expect(screen.getByText('orders.page.json')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '确认执行' }));

    await waitFor(() => {
      const assistantCards = screen.getAllByText('AI Agent');
      const latestAssistantCard = assistantCards[assistantCards.length - 1]?.closest(
        'div[class*="rounded-lg"]',
      );
      const text = latestAssistantCard?.textContent ?? '';
      expect(text).toContain('已完成创建 1 个页面文档。');
      expect(text).toContain('已创建：');
      expect(text).toContain('orders.page.json');
      expect(screen.getByText(/调试日志：ai-agent-turn-.*\.json/)).toBeInTheDocument();
      expect(screen.getAllByText('执行步骤').length).toBeGreaterThan(0);
    });

    expect(screen.queryByText('本轮总结')).not.toBeInTheDocument();
    expect(screen.queryByText('结果')).not.toBeInTheDocument();
    expect(pluginContext.filesystem.createFile).toHaveBeenCalledWith(
      'orders',
      'page',
      { name: 'orders' },
      undefined,
    );
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        '/__shenbi_ai_agent_debug_log',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: expect.stringContaining('"name":"ai-agent-turn-'),
        }),
      );
    });
    expect(execute).toHaveBeenCalledWith('tab.open', {
      fileId: 'created-orders-page',
      activate: false,
    });
  });

  it('shows an immediate waiting hint before the first real agent event arrives', async () => {
    mockModelList();

    const persistence = createPersistence();
    let releaseFirstEvent: (() => void) | null = null;
    const firstEventReady = new Promise<void>((resolve) => {
      releaseFirstEvent = resolve;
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
        await firstEventReady;
        yield {
          delta:
            '<execution_plan>\n{"summary":"准备创建订单页面文档。","tasks":[{"id":"task-page-orders","owner":"page-specialist","action":"create","docType":"page","fileName":"orders.page.json","purpose":"创建订单列表页面文档","acceptanceCriteria":["生成 orders.page.json"]}]}\n</execution_plan>',
        };
      }),
    };

    render(<AgentPanel pluginContext={pluginContext} client={client} />);

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toHaveValue('demo-model');
    });

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '创建订单页面文档' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('正在理解需求，请稍候。')).toBeInTheDocument();
    });

    releaseFirstEvent?.();

    await waitFor(() => {
      expect(screen.queryByText('正在理解需求，请稍候。')).not.toBeInTheDocument();
      expect(screen.getByText('执行计划确认')).toBeInTheDocument();
    });
  });

  it('pauses after the first planner turn and resumes without re-requesting planner', async () => {
    const traceEvents: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/ai/models')) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: [{ id: 'demo-model', name: 'Demo Model', provider: 'demo' }],
            }),
          };
        }
        if (url.endsWith('/api/ai/debug/agent-traces/sessions')) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                sessionId: 'trace-session-1',
                session: {
                  id: 'trace-session-1',
                  status: 'running',
                  paused: false,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  taskSummary: '创建订单页面',
                  roles: [],
                  breakpointPolicy: 'after_planner_first_turn',
                  turnCount: 0,
                  repairCount: 0,
                  warningCount: 0,
                  highRisk: false,
                  totalDurationMs: 0,
                  slowestTurnMs: 0,
                  maxPromptChars: 0,
                  maxOutputBytes: 0,
                },
              },
            }),
          };
        }
        if (url.includes('/api/ai/debug/agent-traces/sessions/trace-session-1/events')) {
          traceEvents.push(String(init?.body ?? ''));
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                id: 'trace-session-1',
                status: 'running',
                paused: false,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                taskSummary: '创建订单页面',
                roles: [],
                breakpointPolicy: 'after_planner_first_turn',
                turnCount: 0,
                repairCount: 0,
                warningCount: 0,
                highRisk: false,
                totalDurationMs: 0,
                slowestTurnMs: 0,
                maxPromptChars: 0,
                maxOutputBytes: 0,
                diagnosis: {
                  level: 'warn',
                  headline: '已暂停等待继续',
                  reason: 'planner 首轮结果已暂停，等待人工确认后继续执行。',
                  recommendedAction: '检查当前执行计划后继续执行。',
                  warningCodes: [],
                },
                modelTurns: [],
                clientEvents: [],
                scorecard: {
                  summary: {
                    totalDurationMs: 0,
                    slowestTurnMs: 0,
                    turnCount: 0,
                    repairCount: 0,
                    toolRetryCount: 0,
                    maxPromptChars: 0,
                    maxOutputBytes: 0,
                    hasContextBloat: false,
                    hasLargeJsonRisk: false,
                    templateCandidate: false,
                  },
                  warnings: [],
                  highRisk: false,
                  highlights: [],
                },
              },
            }),
          };
        }
        if (url.includes('/__shenbi_ai_agent_debug_log')) {
          return {
            ok: true,
            json: async () => ({ success: true, data: { traceFile: 'mock' } }),
          };
        }
        throw new Error(`Unexpected fetch url: ${url}`);
      }),
    );

    const persistence = createPersistence();
    const pluginContext = {
      persistence,
      commands: {
        execute: vi.fn(),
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
      '<execution_plan>\n{"summary":"准备创建订单页面。","tasks":[{"id":"task-page-orders","owner":"page-specialist","action":"create","docType":"page","fileName":"orders.page.json","purpose":"创建订单页面","acceptanceCriteria":["生成 orders.page.json"]}]}\n</execution_plan>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"orders","content":{"name":"orders"}}\n</tool>',
      '已完成订单页面创建。',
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

    fireEvent.click(screen.getByLabelText('断点'));
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '创建订单页面' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('Planner 首轮已暂停，可先查看 Trace 面板后继续执行。')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '继续执行' })).toBeInTheDocument();
    });

    expect(client.chatStream).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '继续执行' }));

    await waitFor(() => {
      expect(screen.getByText('执行计划确认')).toBeInTheDocument();
    });
    expect(client.chatStream).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '确认执行' }));

    await waitFor(() => {
      expect(screen.getByText(/已完成创建 1 个页面文档。/)).toBeInTheDocument();
    });

    expect(client.chatStream).toHaveBeenCalledTimes(3);
    expect(traceEvents.some((body) => body.includes('"kind":"pause"'))).toBe(true);
    expect(traceEvents.some((body) => body.includes('"kind":"resume"'))).toBe(true);
  });

  it('background-opens a changed file immediately and only once across multiple patches', async () => {
    mockModelList();

    const persistence = createPersistence();
    const execute = vi.fn(async () => undefined);
    const pluginContext = {
      persistence,
      commands: {
        execute,
      },
      filesystem: {
        createFile: vi.fn(),
        readFile: vi.fn(async () => ({
          title: '旧标题',
          components: [],
        })),
        writeFile: vi.fn(),
        deleteFile: vi.fn(),
        queryFileOptions: vi.fn((fileType) =>
          fileType === 'page'
            ? [{ label: 'orders', rawValue: 'page-file', path: 'page.page-file' }]
            : [],
        ),
      },
    } satisfies PluginContext;

    const responses = [
      '<execution_plan>\n{"summary":"准备更新订单页面文档。","tasks":[{"id":"task-page-orders","owner":"page-specialist","action":"modify","docType":"page","fileName":"orders.page.json","purpose":"补充订单页面信息","acceptanceCriteria":["更新 orders.page.json"]}]}\n</execution_plan>',
      '<think>先读取已有页面文档</think>\n<tool name="read_json">\n{"name":"orders.page.json"}\n</tool>',
      '<think>第一次局部更新</think>\n<tool name="patch_json">\n{"name":"orders.page.json","operations":[{"op":"replace","path":"/title","value":"订单页"}]}\n</tool>',
      '<think>第二次局部更新</think>\n<tool name="patch_json">\n{"name":"orders.page.json","operations":[{"op":"add","path":"/metadata","value":{"version":1}}]}\n</tool>',
      '已完成订单页面文档更新。',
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
      target: { value: '更新订单页面文档' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('执行计划确认')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('orders.page.json'));
    expect(execute).toHaveBeenCalledWith('tab.open', { fileId: 'page-file' });

    fireEvent.click(screen.getByRole('button', { name: '确认执行' }));

    await waitFor(() => {
      expect(screen.getByText(/已完成更新 1 个页面文档。/)).toBeInTheDocument();
    });

    const backgroundOpenCalls = execute.mock.calls.filter(
      ([commandId, payload]) =>
        commandId === 'tab.open' &&
        (payload as { fileId?: string; activate?: boolean }).fileId === 'page-file' &&
        (payload as { activate?: boolean }).activate === false,
    );
    expect(backgroundOpenCalls).toHaveLength(1);
  });

  it('syncs an already-open database tab after AI updates the model document', async () => {
    mockModelList();

    const persistence = createPersistence();
    const execute = vi.fn(async (commandId: string, payload?: unknown) => {
      if (commandId === 'fs.readFile') {
        return {
          id: 'db-test-mysql',
          name: '测试 MySQL',
          databaseType: 'mysql',
          nodes: [
            {
              id: 'table-opportunity',
              type: 'table',
              position: { x: 80, y: 80 },
              data: {
                tableName: 'OPPORTUNITY',
                columns: [{ name: 'ID', type: 'VARCHAR(32)' }],
              },
            },
          ],
          edges: [],
          groups: [{ id: 'group-crm', name: 'CRM业务组', order: 10 }],
          templateVersion: 'blank-v1',
          viewport: { x: 0, y: 0, zoom: 1 },
        };
      }
      return undefined;
    });
    const pluginContext = {
      persistence,
      commands: {
        execute,
        canExecute: vi.fn(() => true),
      },
      filesystem: {
        createFile: vi.fn(),
        readFile: vi.fn(async () => ({
          id: 'db-test-mysql',
          name: '测试 MySQL',
          databaseType: 'mysql',
          nodes: [],
          edges: [],
          groups: [],
          templateVersion: 'blank-v1',
          viewport: { x: 0, y: 0, zoom: 1 },
        })),
        writeFile: vi.fn(async () => undefined),
        deleteFile: vi.fn(),
        queryFileOptions: vi.fn((fileType) =>
          fileType === 'db'
            ? [{ label: '测试 MySQL', rawValue: 'db-file', path: 'db.db-file' }]
            : [],
        ),
      },
    } satisfies PluginContext;

    const responses = [
      '<execution_plan>\n{"summary":"准备更新商机模型。","tasks":[{"id":"task-model-opportunity","owner":"model-specialist","action":"modify","docType":"model","fileName":"测试 MySQL","purpose":"在测试 MySQL 中补充商机模型","acceptanceCriteria":["更新测试 MySQL 数据库文档"],"targetDatabaseFileId":"db-file","targetDatabaseName":"测试 MySQL"}]}\n</execution_plan>',
      '<tool name="replace_database_document">\n{"fileId":"db-file","content":{"id":"db-test-mysql","name":"测试 MySQL","databaseType":"mysql","nodes":[{"id":"table-opportunity","type":"table","position":{"x":80,"y":80},"data":{"tableName":"OPPORTUNITY","columns":[{"name":"ID","type":"VARCHAR(32)"}]}}],"edges":[],"groups":[{"id":"group-crm","name":"CRM业务组","order":10}],"templateVersion":"blank-v1","viewport":{"x":0,"y":0,"zoom":1}}}\n</tool>',
      '已完成商机模型更新。',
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
      target: { value: '生成商机模型' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('执行计划确认')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '确认执行' }));

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('tab.open', {
        fileId: 'db-file',
        activate: false,
      });
      expect(execute).toHaveBeenCalledWith('fs.readFile', {
        fileId: 'db-file',
      });
      expect(execute).toHaveBeenCalledWith('tab.syncState', {
        fileId: 'db-file',
        schema: expect.objectContaining({
          id: 'db-test-mysql',
          name: '测试 MySQL',
          databaseType: 'mysql',
        }),
        isDirty: false,
      });
    });
  });

  it('clears conversation immediately without confirmation', async () => {
    mockModelList();

    const persistence = createPersistence();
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

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(fileInput).not.toBeNull();

    fireEvent.change(fileInput!, {
      target: {
        files: [new File(['待清空内容'], 'pending-clear.txt', { type: 'text/plain' })],
      },
    });

    await waitFor(() => {
      expect(screen.getAllByText('pending-clear.txt').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: '清空对话' }));

    await waitFor(() => {
      expect(screen.queryByText('已回复。')).not.toBeInTheDocument();
      expect(screen.queryByText('pending-clear.txt')).not.toBeInTheDocument();
    });
  });

  it('uses the same execution plan confirmation flow before deleting and deletes through fs.deleteNode', async () => {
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
        queryFileOptions: vi.fn((fileType) =>
          fileType === 'page'
            ? [{ label: 'orders', rawValue: 'page-file', path: 'page.page-file' }]
            : [],
        ),
      },
    } satisfies PluginContext;
    const responses = [
      '<execution_plan>\n{"summary":"准备删除订单页面文档。","tasks":[{"id":"task-delete-orders","owner":"cleanup-specialist","action":"delete","docType":"page","fileName":"orders.page.json","purpose":"删除旧页面文档","acceptanceCriteria":["删除 orders.page.json","删除后不再保留对应 tab"]}]}\n</execution_plan>',
      '<think>确认删除目标后执行删除</think>\n<tool name="delete_json_file">\n{"name":"orders.page.json"}\n</tool>',
      '已删除订单页面文档。',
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
      expect(screen.getByText('执行计划确认')).toBeInTheDocument();
      expect(screen.getByText('准备删除订单页面文档。')).toBeInTheDocument();
    });

    expect(pluginContext.dialogs.confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('orders.page.json'));
    expect(execute).toHaveBeenCalledWith('tab.open', { fileId: 'page-file' });

    fireEvent.click(screen.getByRole('button', { name: '确认执行' }));

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('fs.deleteNode', { nodeId: 'page-file' });
      expect(screen.getByText(/已完成删除 1 个页面文档。/)).toBeInTheDocument();
    });

    expect(pluginContext.filesystem.deleteFile).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalledWith('tab.open', {
      fileId: 'page-file',
      activate: false,
    });
    expect(screen.queryByText('本轮总结')).not.toBeInTheDocument();
  });

  it('shows a visible thought trace even when the thinking toggle is off and collapses it after completion', async () => {
    mockModelList();

    const persistence = createPersistence();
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
        yield { delta: '<think>先确认要删除哪些文档</think>\n请明确要删除哪些文件？' };
      }),
    };

    render(<AgentPanel pluginContext={pluginContext} client={client} />);

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toHaveValue('demo-model');
    });

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '删除' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('规划专家 · 思考过程')).toBeInTheDocument();
      expect(screen.getByText('已完成思考过程，点击查看')).toBeInTheDocument();
      expect(screen.getByText('请明确要删除哪些文件？')).toBeInTheDocument();
    });

    expect(screen.queryByText('先确认要删除哪些文档')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '展开思考' }));
    expect(
      screen.getByText((_, element) => element?.textContent === '先确认要删除哪些文档'),
    ).toBeInTheDocument();
  });

  it('creates a new thought card after each tool round instead of reusing one card for the whole turn', async () => {
    mockModelList();

    const persistence = createPersistence();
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
    const responses = [
      '<think>先看看当前有没有现成页面</think>\n<tool name="list_files">\n{"docType":"page"}\n</tool>',
      '<think>已经确认没有现成页面，下一步向用户确认计划</think>\n请确认是否创建商机相关文档？',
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
      target: { value: '做一个商机管理系统' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getAllByText('规划专家 · 思考过程')).toHaveLength(2);
      expect(screen.getAllByText('已完成思考过程，点击查看')).toHaveLength(2);
      expect(screen.getByText('执行步骤')).toBeInTheDocument();
      expect(screen.getByText('请确认是否创建商机相关文档？')).toBeInTheDocument();
    });
  });

  it('does not render isolated 用户 as a standalone assistant bubble when planner repairs an invalid reply', async () => {
    mockModelList();

    const persistence = createPersistence();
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
    const responses = ['用户', '请先说明你要继续修改哪个文档或字段。'];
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
      target: { value: '继续' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('请先说明你要继续修改哪个文档或字段。')).toBeInTheDocument();
    });

    expect(screen.queryByText(/^用户$/)).not.toBeInTheDocument();
  });

  it('uses action-based waiting summaries instead of misleading step counts', async () => {
    mockModelList();

    const persistence = createPersistence();
    const pluginContext = {
      persistence,
      filesystem: {
        createFile: vi.fn(),
        readFile: vi.fn(async () => ({ name: 'orders' })),
        writeFile: vi.fn(),
        deleteFile: vi.fn(),
        queryFileOptions: vi.fn((fileType) =>
          fileType === 'page'
            ? [{ label: 'orders', rawValue: 'orders-page', path: 'page.orders-page' }]
            : [],
        ),
      },
    } satisfies PluginContext;
    const responses = [
      '<tool name="read_json">\n{"name":"orders.page.json"}\n</tool>',
      '<execution_plan>\n{"summary":"准备补订单页面。","tasks":[{"id":"task-page-orders","owner":"page-specialist","action":"modify","docType":"page","fileName":"orders.page.json","purpose":"补充页面字段","acceptanceCriteria":["页面字段已补充"]}]}\n</execution_plan>',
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
      target: { value: '补充订单页面字段' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getAllByText('已读取 1 个文档，等待确认').length).toBeGreaterThan(0);
    });

    expect(screen.queryByText(/已完成 1 步/)).not.toBeInTheDocument();
  });

  it('keeps legacy summary messages readable after session hydration', async () => {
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

  it('shows a retry button on failed assistant results and retries the last prompt', async () => {
    mockModelList();

    const persistence = createPersistence();
    const execute = vi.fn();
    const pluginContext = {
      persistence,
      commands: {
        execute,
      },
      filesystem: {
        createFile: vi.fn(),
        readFile: vi.fn(),
        writeFile: vi.fn(),
        deleteFile: vi.fn(),
        queryFileOptions: vi.fn(() => []),
      },
    } satisfies PluginContext;
    const responses = ['<tool name="list_files">\nnot-json\n</tool>', '已重新执行成功。'];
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
      target: { value: '商机管理系统' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(
        screen.getByText(/失败原因：Tool "list_files" input must be a valid JSON object/),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '查看诊断' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '查看诊断' }));
    expect(execute).toHaveBeenCalledWith('agentTrace.openSessionAnalysis', {
      sessionId: 'trace-session-1',
      label: '商机管理系统',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('已重新执行成功。')).toBeInTheDocument();
    });
  });

  it('focuses the composer after a turn completes', async () => {
    mockModelList();

    const persistence = createPersistence();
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
        yield { delta: '已完成。' };
      }),
    };

    render(<AgentPanel pluginContext={pluginContext} client={client} />);

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toHaveValue('demo-model');
    });

    const composer = screen.getByRole('textbox');
    fireEvent.change(composer, {
      target: { value: '测试自动聚焦' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('已完成。')).toBeInTheDocument();
      expect(document.activeElement).toBe(screen.getByRole('textbox'));
    });
  });

  it('sends attachments, persists refs only, and keeps original user text while storing prepared request content', async () => {
    mockModelList();

    const persistenceHandle = createPersistenceHandle();
    const pluginContext = {
      persistence: persistenceHandle.persistence,
      filesystem: {
        createFile: vi.fn(),
        readFile: vi.fn(),
        writeFile: vi.fn(),
        deleteFile: vi.fn(),
        queryFileOptions: vi.fn(() => []),
      },
    } satisfies PluginContext;
    const client: AgentChatClient = {
      chatStream: vi.fn(async function* (request) {
        expect(request.attachments).toHaveLength(1);
        expect(request.attachments?.[0]).toMatchObject({
          kind: 'document',
          name: 'brief.txt',
          mimeType: 'text/plain',
        });
        yield {
          preparedUserMessage:
            '请阅读附件。\n\nAttached document excerpts:\n\n[Attached Document: brief.txt]\n第一行',
        };
        yield { delta: '我已阅读附件。' };
      }),
    };

    const { container } = render(<AgentPanel pluginContext={pluginContext} client={client} />);

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toHaveValue('demo-model');
    });

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(fileInput).not.toBeNull();

    const file = new File(['第一行\n第二行'], 'brief.txt', { type: 'text/plain' });
    fireEvent.change(fileInput!, {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(screen.getAllByText('brief.txt').length).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '请阅读附件。' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('我已阅读附件。')).toBeInTheDocument();
    });

    const persisted = persistenceHandle.read() as
      | {
          messages?: Array<Record<string, unknown>>;
        }
      | undefined;
    const userMessage = persisted?.messages?.find((message) => message.kind === 'user_text');
    expect(userMessage).toMatchObject({
      kind: 'user_text',
      content: '请阅读附件。',
      requestContent:
        '请阅读附件。\n\nAttached document excerpts:\n\n[Attached Document: brief.txt]\n第一行',
    });
    expect(
      (userMessage?.attachments as Array<Record<string, unknown>> | undefined)?.[0],
    ).toMatchObject({
      name: 'brief.txt',
      mimeType: 'text/plain',
      kind: 'document',
    });
    expect(
      (userMessage?.attachments as Array<Record<string, unknown>> | undefined)?.[0],
    ).not.toHaveProperty('dataUrl');
  });

  it('sends on Enter and keeps newline on Shift+Enter', async () => {
    mockModelList();

    const persistence = createPersistence();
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
      chatStream: vi
        .fn()
        .mockImplementationOnce(async function* () {
          yield { delta: '第一轮完成。' };
        })
        .mockImplementationOnce(async function* () {
          yield { delta: '第二轮完成。' };
        }),
    };

    render(<AgentPanel pluginContext={pluginContext} client={client} />);

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toHaveValue('demo-model');
    });

    const composer = screen.getByRole('textbox');
    fireEvent.change(composer, {
      target: { value: '第一条' },
    });
    fireEvent.keyDown(composer, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('第一轮完成。')).toBeInTheDocument();
    });

    const composerAfterFirstSend = screen.getByRole('textbox');
    fireEvent.change(composerAfterFirstSend, {
      target: { value: '第二条' },
    });
    fireEvent.keyDown(composerAfterFirstSend, {
      key: 'Enter',
      code: 'Enter',
      shiftKey: true,
    });

    expect(screen.getByRole('textbox')).toHaveValue('第二条');
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('第二轮完成。')).toBeInTheDocument();
    });
  });

  it('keeps later successful actor cards completed when an earlier actor fails', async () => {
    mockModelList();

    const persistence = createPersistence();
    const pluginContext = {
      persistence,
      filesystem: {
        createFile: vi.fn(async (name: string) => `created-${name}`),
        readFile: vi.fn(),
        writeFile: vi.fn(),
        deleteFile: vi.fn(),
        queryFileOptions: vi.fn(() => [
          { label: 'orders.api.json', rawValue: 'orders-api', path: 'api.orders-api' },
        ]),
      },
    } satisfies PluginContext;
    const responses = [
      '<execution_plan>\n{"summary":"准备同时处理接口和页面文档。","tasks":[{"id":"task-api-orders","owner":"api-specialist","action":"create","docType":"api","fileName":"orders.api.json","purpose":"创建订单接口文档","acceptanceCriteria":["生成 orders.api.json"]},{"id":"task-page-details","owner":"page-specialist","action":"create","docType":"page","fileName":"details.page.json","purpose":"创建详情页面文档","acceptanceCriteria":["生成 details.page.json"]}]}\n</execution_plan>',
      '<tool name="unknown_tool">\n{}\n</tool>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"details","content":{"name":"details"}}\n</tool>',
      '已完成详情页面文档创建。',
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
      target: { value: '同时处理接口和页面文档' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => {
      expect(screen.getByText('执行计划确认')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '确认执行' }));

    await waitFor(() => {
      expect(
        screen.getAllByText(
          /任务 task-api-orders（orders\.api\.json）执行失败：Unknown tool: unknown_tool/u,
        ).length,
      ).toBeGreaterThan(0);
      expect(screen.getByText(/已完成创建 1 个页面文档/u)).toBeInTheDocument();
    });

    const failedApiHeader = screen
      .getAllByText('接口专家 · orders.api.json')
      .map((element) => element.parentElement?.textContent ?? '')
      .find((text) => text.includes('失败'));
    expect(failedApiHeader).toBeTruthy();

    const successfulPageHeader = screen
      .getAllByText('页面专家 · details.page.json')
      .map((element) => element.parentElement?.textContent ?? '')
      .find((text) => text.includes('已完成'));
    expect(successfulPageHeader).toBeTruthy();
    expect(successfulPageHeader).not.toContain('失败');
  });
});
