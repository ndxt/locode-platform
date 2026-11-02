import { expect, it } from 'vitest';
import { createToolSearchTool } from '../packages/core/src/tools/toolSearch.js';
import { admitRuntimeToolCall } from '../packages/core/src/tools/toolInputAdmission.js';
import type { RuntimeTool, ToolExecutionContext } from '../packages/core/src/tools/types.js';

function fixture() {
  const tools = [
    'Read',
    'ReadMcpResource',
    'ListMcpResources',
    'ReadMcpResourceExtra',
    'mcp__api__read',
    'mcp__api__write',
  ].map(
    (name): RuntimeTool => ({
      name,
      description: 'Read MCP API resources',
      inputSchema: { type: 'object' },
      async *execute() {
        yield* [];
        return { content: 'ok' };
      },
    }),
  );
  const active = new Set(['Read', 'ReadMcpResource', 'ListMcpResources']);
  const activations: string[][] = [];
  const search = createToolSearchTool({
    tools: () => tools,
    isActive: (tool) => active.has(tool.name),
    activate: (names) => {
      activations.push(names);
      names.forEach((name) => active.add(name));
    },
    maxActivatedTools: 2,
  });
  return {
    search,
    active,
    activations,
    run: async (input: unknown) => {
      const result = await search.execute(input, {} as ToolExecutionContext).next();
      if (!result.done) throw new Error('ToolSearch must return its discovery receipt');
      return result.value;
    },
  };
}

it('accepts exact names without a query and keeps empty discovery free of activations', async () => {
  const { run, activations, search } = fixture();
  for (const input of [{ names: ['mcp__api__read'] }, {}]) {
    admitRuntimeToolCall({ id: 'exact-search', name: 'ToolSearch', input }, [search]);
    await run(input);
  }
  expect(activations).toEqual([['mcp__api__read'], []]);
  expect(() =>
    admitRuntimeToolCall({ id: 'bad-search', name: 'ToolSearch', input: { names: [42] } }, [
      search,
    ]),
  ).toThrow();
});

it('uses exact requested names exclusively, reports unavailable names and never widens a miss', async () => {
  const { run, activations } = fixture();
  const result = await run({
    query: 'MCP API',
    names: ['mcp__api__read', 'mcp__api__read', 'missing'],
  });
  expect(activations).toEqual([['mcp__api__read']]);
  expect(result.data).toMatchObject({ unavailable: ['missing'], hasMore: false });
  await run({ query: 'MCP API', names: ['missing'] });
  expect(activations[1]).toEqual([]);
});

it('resolves registered identifiers in a sentence without prefix matches or generic fill', async () => {
  const { run, activations } = fixture();
  const result = await run({ query: 'ReadMcpResource/ListMcpResources（MCP 资源读取）' });
  expect(activations).toEqual([[]]);
  expect(result.data).toMatchObject({
    activated: [],
    available: [{ name: 'ReadMcpResource' }, { name: 'ListMcpResources' }],
  });
});

it('reports already active deferred tools and retains an explicit overflow for a following call', async () => {
  const { run, activations } = fixture();
  const result = await run({
    query: 'MCP',
    names: ['mcp__api__read', 'mcp__api__write', 'ReadMcpResourceExtra'],
  });
  expect(activations[0]).toEqual(['mcp__api__read', 'mcp__api__write']);
  expect(result.content).toContain('Request remaining names separately: ReadMcpResourceExtra');
  expect(result.data).toMatchObject({ hasMore: true });
  const again = await run({ query: 'mcp__api__read' });
  expect(activations[1]).toEqual([]);
  expect(again.data).toMatchObject({ activated: [], available: [{ name: 'mcp__api__read' }] });
});

it('reports a partial broad search in model-visible content without activating the remainder', async () => {
  const { run, activations, active } = fixture();
  const result = await run({ query: 'MCP API' });
  expect(result.data).toMatchObject({ hasMore: true });
  expect(result.content).toMatch(/Additional matching tools remain undiscovered \(1\)/);
  expect(result.content).toContain('request exact names');
  expect(activations[0]).toHaveLength(2);
  const remaining = ['mcp__api__read', 'mcp__api__write', 'ReadMcpResourceExtra'].find(
    (name) => !active.has(name),
  )!;
  expect(remaining).toBeDefined();
  const complete = await run({ query: 'MCP API', names: [remaining] });
  expect(active.has(remaining)).toBe(true);
  expect(complete.data).toMatchObject({ hasMore: false });
  expect(complete.content).not.toContain('remain undiscovered');
});
