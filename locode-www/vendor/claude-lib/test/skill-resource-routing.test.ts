import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReadTool } from '../packages/core/src/tools/file/createReadTool.js';
import { createReadMcpResourceTool } from '../packages/core/src/tools/mcp/createReadMcpResourceTool.js';
import { admitRuntimeToolCall } from '../packages/core/src/tools/toolInputAdmission.js';
import { toolResultMetadata } from '../packages/core/src/vendor/claude-code-core/toolExecution.js';
import { createLocodeRuntimeToolRegistry } from '../packages/locode-bridge/src/runtimeHost.js';
import { createLocodeWorkspaceAdapter } from '../packages/locode-bridge/src/locodeWorkspaceAdapter.js';
import { createTempWorkspace, createTestContainer, runTool } from './helpers.js';

const uri = 'skill://example/references/schema.md';
afterEach(() => vi.unstubAllGlobals());

describe('Locode resource routing', () => {
  it('rejects invented servers using actual host tool schemas before transport', () => {
    const mcp = { listResources: vi.fn(), readResource: vi.fn() };
    const tools = createLocodeRuntimeToolRegistry().createTools({
      mcp,
      planMode: { enabled: false },
    } as never);
    for (const name of ['ListMcpResources', 'ReadMcpResource']) {
      const input = name === 'ReadMcpResource' ? { uri } : {};
      for (const server of ['locode-api', 'example', '']) {
        expect(() =>
          admitRuntimeToolCall({ id: 'call', name, input: { ...input, server } }, tools),
        ).toThrow(/server/);
      }
      for (const extra of [{}, { server: 'locode-skills' }]) {
        const call = { id: 'call', name, input: { ...input, ...extra } };
        expect(admitRuntimeToolCall(call, tools)).toBe(call);
      }
    }
    expect(mcp.readResource).not.toHaveBeenCalled();
    expect(mcp.listResources).not.toHaveBeenCalled();
    // The generic runtime still supports configured external MCP servers.
    const call = { id: 'external', name: 'ReadMcpResource', input: { uri, server: 'external' } };
    expect(admitRuntimeToolCall(call, [createReadMcpResourceTool()])).toBe(call);
  });
});

describe('workspace Skill reference provenance', () => {
  it('marks full and partial reference reads without changing line-numbered content', async () => {
    const fetchMock = vi.fn(async () => Response.json({ resource: 'first\nsecond\nthird' }));
    vi.stubGlobal('fetch', fetchMock);
    const container = createTestContainer({ cwd: '/workspace' });
    container.adapters.workspace = createLocodeWorkspaceAdapter({
      projectId: 'app',
      vfs: {} as never,
    });
    const full = await runTool(createReadTool(), { file_path: uri }, container);
    const partial = await runTool(
      createReadTool(),
      { file_path: uri, offset: 2, limit: 1 },
      container,
    );
    expect(full.result.contextSource).toBe('skill_reference');
    expect(partial.result.contextSource).toBe('skill_reference');
    expect(full.result.content).toContain('third');
    expect(partial.result.content).toContain('second');
    expect(partial.result.content).not.toContain('first');
    expect(toolResultMetadata(partial.result)?.contextSource).toBe('skill_reference');
    expect(toolResultMetadata({ ...partial.result, isError: true })?.contextSource).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string),
    ).toEqual({ uri, server: 'locode-skills' });
  });

  it.each([
    'skill://example/SKILL.md',
    'skill://example/references/../SKILL.md',
    'skill://example/references/schema.md?query=yes',
  ])('does not label noncanonical reference %s', async (path) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ resource: 'ordinary' })),
    );
    const adapter = createLocodeWorkspaceAdapter({ projectId: 'app', vfs: {} as never });
    expect((await adapter.readTextRange(path, {})).contextSource).toBeUndefined();
  });

  it('does not label unknown response shapes or missing resources', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ resource: { text: 'not a string reference' } }))
        .mockResolvedValueOnce(Response.json({ error: 'missing' }, { status: 404 })),
    );
    const adapter = createLocodeWorkspaceAdapter({ projectId: 'app', vfs: {} as never });
    expect((await adapter.readTextRange(uri, {})).contextSource).toBeUndefined();
    await expect(adapter.readTextRange(uri, {})).rejects.toThrow('ENOENT');
  });

  it('does not infer provenance from ordinary file text containing a Skill URI', async () => {
    const workspace = await createTempWorkspace({ 'ordinary.md': uri });
    try {
      const { result } = await runTool(
        createReadTool(),
        { file_path: 'ordinary.md' },
        createTestContainer({ cwd: workspace.cwd }),
      );
      expect(result.contextSource).toBeUndefined();
      expect(result.content).toContain(uri);
    } finally {
      await workspace.cleanup();
    }
  });
});
