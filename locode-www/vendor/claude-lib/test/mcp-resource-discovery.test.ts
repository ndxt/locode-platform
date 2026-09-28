import { expect, it, vi } from 'vitest';
import type { McpResource } from '../packages/core/src/adapters/types.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createListMcpResourcesTool } from '../packages/core/src/tools/mcp/createListMcpResourcesTool.js';
import { createReadMcpResourceTool } from '../packages/core/src/tools/mcp/createReadMcpResourceTool.js';
import { admitRuntimeToolCall } from '../packages/core/src/tools/toolInputAdmission.js';
import { createLocodeRuntimeToolRegistry } from '../packages/locode-bridge/src/runtimeHost.js';
import { createTestContainer, runTool } from './helpers.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const catalog = Array.from(
  { length: 203 },
  (_, i): McpResource => ({
    uri: `app://reference/${String(i).padStart(3, '0')}`,
    server: 'configured',
    name: `Reference ${i}`,
    description: i === 158 ? 'Request body contract' : 'Details '.repeat(100),
    mimeType: 'text/markdown',
  }),
);

function setup(resources = catalog) {
  const container = createTestContainer({ cwd: '/workspace' });
  const mcp = {
    listResources: vi.fn(async () => resources),
    readResource: vi.fn(async () => 'Direct resource content'),
  };
  container.adapters.mcp = mcp;
  return { container, mcp };
}

it('returns bounded pages with a complete denominator and every identity reachable', async () => {
  const { container, mcp } = setup([...catalog].reverse());
  const seen: string[] = [];
  let offset: number | null = 0;
  do {
    const { result } = await runTool(createListMcpResourcesTool(), { offset }, container);
    const page = JSON.parse(result.content);
    expect(result.data).toEqual(page);
    expect(page.total).toBe(203);
    expect(page.matchedTotal).toBe(203);
    expect(page.resources.length).toBeLessThanOrEqual(25);
    expect(page.resources.every((resource: McpResource) => !resource.description)).toBe(true);
    seen.push(...page.resources.map((resource: McpResource) => resource.uri));
    expect(page.hasMore).toBe(page.nextOffset !== null);
    offset = page.nextOffset;
  } while (offset !== null);
  expect(seen).toEqual(catalog.map((resource) => resource.uri));
  expect(mcp.listResources).toHaveBeenCalledTimes(9);
});

it('combines literal URI prefix and case-insensitive search without hiding unmatched totals', async () => {
  const { container, mcp } = setup();
  const { result } = await runTool(
    createListMcpResourcesTool(),
    {
      server: 'configured',
      uriPrefix: 'app://reference/1',
      query: ' BODY   request ',
      limit: 1,
    },
    container,
  );
  expect(JSON.parse(result.content)).toMatchObject({
    total: 203,
    matchedTotal: 1,
    offset: 0,
    limit: 1,
    hasMore: false,
    nextOffset: null,
    resources: [{ uri: catalog[158]!.uri, server: 'configured' }],
  });
  expect(mcp.listResources).toHaveBeenCalledWith({ server: 'configured' });
  const missing = await runTool(createListMcpResourcesTool(), { uriPrefix: 'APP://' }, container);
  expect(JSON.parse(missing.result.content)).toMatchObject({
    total: 203,
    matchedTotal: 0,
    resources: [],
  });
});

it('preserves server identity, sorts deterministically and rereads changed catalogs', async () => {
  const { container, mcp } = setup([
    { uri: 'app://same', server: 'z' },
    { uri: 'app://same', server: 'a' },
  ]);
  const read = () => runTool(createListMcpResourcesTool(), {}, container);
  expect(
    JSON.parse((await read()).result.content).resources.map((r: McpResource) => r.server),
  ).toEqual(['a', 'z']);
  mcp.listResources.mockResolvedValueOnce([]);
  expect(JSON.parse((await read()).result.content)).toMatchObject({
    total: 0,
    matchedTotal: 0,
    resources: [],
    nextOffset: null,
  });
  const outside = await runTool(createListMcpResourcesTool(), { offset: 10 }, container);
  expect(JSON.parse(outside.result.content)).toMatchObject({
    total: 2,
    matchedTotal: 2,
    offset: 10,
    hasMore: false,
    resources: [],
  });
});

it('rejects invalid pagination before transport including the actual Locode host schema', () => {
  const { mcp } = setup();
  const generic = [createListMcpResourcesTool()];
  const host = createLocodeRuntimeToolRegistry().createTools({
    mcp,
    planMode: { enabled: false },
  } as never);
  for (const tools of [generic, host]) {
    for (const input of [
      { limit: 0 },
      { limit: 101 },
      { offset: -1 },
      { offset: 1.5 },
      { limit: '25' },
    ]) {
      expect(() =>
        admitRuntimeToolCall({ id: 'list', name: 'ListMcpResources', input }, tools),
      ).toThrow();
    }
    const call = {
      id: 'list',
      name: 'ListMcpResources',
      input: { uriPrefix: 'app://', query: 'body', offset: 25, limit: 100 },
    };
    expect(admitRuntimeToolCall(call, tools)).toBe(call);
  }
  expect(mcp.listResources).not.toHaveBeenCalled();
});

it('reads a known URI directly without first enumerating the catalog', async () => {
  const { container, mcp } = setup();
  const { result } = await runTool(
    createReadMcpResourceTool(),
    { uri: catalog[158]!.uri },
    container,
  );
  expect(result.content).toBe('Direct resource content');
  expect(mcp.listResources).not.toHaveBeenCalled();
  expect(mcp.readResource).toHaveBeenCalledWith(catalog[158]!.uri, { server: undefined });
});

it('keeps unreturned resources and descriptions out of the actual next model request', async () => {
  let step = 0;
  const sentMessages: string[] = [];
  const model = new ScriptedBrowserModel(async (request) => {
    sentMessages.push(JSON.stringify(request.messages));
    return browserStreamEvents(
      ++step === 1
        ? [
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'list',
              name: 'ListMcpResources',
              inputDelta: '{}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]
        : [
            { type: 'text_delta', text: 'Done' },
            { type: 'message_stop', stopReason: 'end_turn' },
          ],
    );
  });
  const runtime = new ClaudeCodeRuntime({
    adapters: {
      model,
      storage: createMemoryStorageAdapter(),
      workspace: createMemoryWorkspaceAdapter({}),
      permissions: browserAutoPermission(),
      mcp: setup().mcp,
    },
    toolRegistry: { createTools: () => [createListMcpResourcesTool()] },
    maxTurns: 3,
  });
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    const events = await collectBrowserEvents(session.send('List resources'));
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false, text: 'Done' });
    expect(model.requests).toHaveLength(2);
    const outgoing = sentMessages[1]!;
    expect(outgoing).toContain('app://reference/024');
    expect(outgoing.includes('app://reference/025')).toBe(false);
    expect(outgoing.includes('Details Details')).toBe(false);
    expect(outgoing.length).toBeLessThan(JSON.stringify(catalog).length * 0.1);
    expect(outgoing).toContain('nextOffset');
  } finally {
    await runtime.dispose();
  }
});
