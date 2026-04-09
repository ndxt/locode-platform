import { describe, expect, it, vi } from 'vitest';
import { AgentLoop, type AgentChatClient } from './agent-loop';
import { SkillRegistry } from '../skills/registry';
import { ToolRegistry } from '../tools/registry';

function createStreamingClient(responses: Array<string | string[]>): AgentChatClient {
  return {
    chatStream: vi.fn(async function* () {
      const next = responses.shift() ?? '';
      const chunks = Array.isArray(next) ? next : [next];
      for (const chunk of chunks) {
        yield { delta: chunk };
      }
    }),
  };
}

describe('AgentLoop', () => {
  it('executes a tool call and continues to a final answer', async () => {
    const client = createStreamingClient([
      '<tool name="list_files">\n{}\n</tool>',
      ['Created `orders.page.json.txt`', ' and `orders.api.json.txt`.'],
    ]);
    const tools = new ToolRegistry([
      {
        name: 'list_files',
        description: 'List files',
        inputSchema: '{}',
        execute: vi.fn(async () => ({
          summary: 'Found 0 supported file(s)',
          output: { files: [] },
        })),
      },
    ]);
    const skills = new SkillRegistry([]);
    const events: string[] = [];

    const loop = new AgentLoop({ client, tools, skills, maxIterations: 3 });
    const result = await loop.run({
      history: [],
      prompt: 'Create docs',
      model: 'demo-model',
      thinkingEnabled: false,
      onEvent: (event) => events.push(event.type),
    });

    expect(result).toContain('orders.page.json.txt');
    expect(events).toEqual([
      'status',
      'tool_call',
      'tool_result',
      'status',
      'assistant_delta',
      'assistant_delta',
      'done',
    ]);
  });

  it('streams assistant text chunks before the final done event', async () => {
    const client = createStreamingClient([
      ['已创建 ', '`orders.page.json.txt`', ' 和 `orders.api.json.txt`。'],
    ]);
    const loop = new AgentLoop({
      client,
      tools: new ToolRegistry([]),
      skills: new SkillRegistry([]),
      maxIterations: 1,
    });
    const deltas: string[] = [];

    await expect(
      loop.run({
        history: [],
        prompt: 'Create files',
        model: 'demo-model',
        thinkingEnabled: false,
        onEvent: (event) => {
          if (event.type === 'assistant_delta') {
            deltas.push(event.delta);
          }
        },
      }),
    ).resolves.toBe('已创建 `orders.page.json.txt` 和 `orders.api.json.txt`。');

    expect(deltas).toEqual(['已创建', ' `orders.page.json.txt`', ' 和 `orders.api.json.txt`。']);
  });

  it('feeds tool errors back into the loop and still allows a final answer', async () => {
    const client = createStreamingClient([
      '<tool name="read_json">\n{"fileId":"missing"}\n</tool>',
      'I could not read the file, but you can ask me to create a new one instead.',
    ]);
    const tools = new ToolRegistry([
      {
        name: 'read_json',
        description: 'Read file',
        inputSchema: '{ "fileId": "..." }',
        execute: vi.fn(async () => {
          throw new Error('Supported txt JSON document not found: missing');
        }),
      },
    ]);

    const loop = new AgentLoop({
      client,
      tools,
      skills: new SkillRegistry([]),
      maxIterations: 3,
    });

    await expect(
      loop.run({
        history: [],
        prompt: 'Read missing file',
        model: 'demo-model',
        thinkingEnabled: true,
      }),
    ).resolves.toContain('could not read the file');
  });

  it('strips think tags from final assistant output', async () => {
    const client = createStreamingClient([
      '<think>hidden reasoning</think>\nFinal answer.',
    ]);
    const loop = new AgentLoop({
      client,
      tools: new ToolRegistry([]),
      skills: new SkillRegistry([]),
      maxIterations: 1,
    });

    await expect(
      loop.run({
        history: [],
        prompt: 'Say hi',
        model: 'demo-model',
        thinkingEnabled: true,
      }),
    ).resolves.toBe('Final answer.');
  });

  it('drops meta preamble paragraphs before the final user-facing answer', async () => {
    const client = createStreamingClient([
      '用户要求创建文件。现在应该直接回复用户。\n\n已成功创建 3 个文件。',
    ]);
    const loop = new AgentLoop({
      client,
      tools: new ToolRegistry([]),
      skills: new SkillRegistry([]),
      maxIterations: 1,
    });

    await expect(
      loop.run({
        history: [],
        prompt: 'Create files',
        model: 'demo-model',
        thinkingEnabled: true,
      }),
    ).resolves.toBe('已成功创建 3 个文件。');
  });

  it('removes multiple Chinese meta paragraphs before the final summary', async () => {
    const client = createStreamingClient([
      '用户要求修改合同金额时需要审批，我已经完成了相关操作。\n\n现在需要向用户简洁地陈述结果。\n\n已为商机管理系统补充合同金额变更审批功能。',
    ]);
    const loop = new AgentLoop({
      client,
      tools: new ToolRegistry([]),
      skills: new SkillRegistry([]),
      maxIterations: 1,
    });

    await expect(
      loop.run({
        history: [],
        prompt: 'Update approval flow',
        model: 'demo-model',
        thinkingEnabled: true,
      }),
    ).resolves.toBe('已为商机管理系统补充合同金额变更审批功能。');
  });
});
