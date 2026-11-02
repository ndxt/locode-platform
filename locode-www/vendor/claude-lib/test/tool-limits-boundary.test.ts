import { expect, it, vi } from 'vitest';
import { createGlobTool } from '../packages/core/src/tools/search/createGlobTool.js';
import { createGrepTool } from '../packages/core/src/tools/search/createGrepTool.js';
import { createListMcpResourcesTool } from '../packages/core/src/tools/mcp/createListMcpResourcesTool.js';
import { createAskUserQuestionTool } from '../packages/core/src/tools/user/createAskUserQuestionTool.js';
import { parseAskUserQuestionInput } from '../packages/core/src/protocol/userQuestions.js';
import { admitRuntimeToolCall } from '../packages/core/src/tools/toolInputAdmission.js';
import { createTestContainer, runTool } from './helpers.js';

it.each([createGlobTool, createGrepTool])(
  'respects explicit search limits above the default without changing the default: %s',
  async (createTool) => {
    const container = createTestContainer({ cwd: '/workspace' });
    const glob = vi.fn<typeof container.adapters.workspace.glob>(async () => []);
    const grep = vi.fn<typeof container.adapters.workspace.grep>(async () => []);
    container.adapters.workspace.glob = glob;
    container.adapters.workspace.grep = grep;
    const tool = createTool();
    for (const limit of [undefined, 1501]) {
      const input = { pattern: 'wanted', ...(limit === undefined ? {} : { limit }) };
      admitRuntimeToolCall({ id: 'search', name: tool.name, input }, [tool]);
      await runTool(tool, input, container);
      expect((tool.name === 'Glob' ? glob : grep).mock.calls.at(-1)?.[1]).toMatchObject(
        tool.name === 'Glob' ? { maxResults: limit ?? 1000 } : { maxMatches: limit ?? 1000 },
      );
    }
  },
);

it('admits and lists a requested MCP page above one hundred entries', async () => {
  const container = createTestContainer({ cwd: '/workspace' });
  container.adapters.mcp = {
    listResources: async () =>
      Array.from({ length: 203 }, (_, i) => ({ uri: `app://resource/${i}` })),
    readResource: async (uri) => ({ uri, text: 'body' }),
  };
  const tool = createListMcpResourcesTool();
  const input = { limit: 203 };
  admitRuntimeToolCall({ id: 'resources', name: tool.name, input }, [tool]);
  const { result } = await runTool(tool, input, container);
  expect(JSON.parse(result.content)).toMatchObject({ limit: 203, total: 203, hasMore: false });
  expect(JSON.parse(result.content).resources).toHaveLength(203);
});

it('accepts independently keyed questions and options beyond four and a custom-answer-only question', () => {
  const input = {
    questions: Array.from({ length: 5 }, (_, i) => ({
      question: `Choice ${i}`,
      header: `Q${i}`,
      options:
        i === 4
          ? []
          : Array.from({ length: 6 }, (_, j) => ({
              label: `Value ${j}`,
              description: `Meaning ${j}`,
            })),
    })),
  };
  const tool = createAskUserQuestionTool();
  expect(() =>
    admitRuntimeToolCall({ id: 'questions', name: tool.name, input }, [tool]),
  ).not.toThrow();
  expect(parseAskUserQuestionInput(input)).toEqual({ ok: true, input });
});
