import assert from 'node:assert/strict';
import test from 'node:test';
import { ClaudeCodeRuntime } from '../../core/src/runtime/ClaudeCodeRuntime.js';
import { createPiAgentRuntime } from '../../../../../packages/agent-pi/src/index.ts';
import { createBuiltInAgentDefinitions } from '../../core/src/providers/builtInAgents.js';
import { createMemoryStorageAdapter } from '../../core/src/adapters/memoryStorage.js';
import { createToolPool } from '../../core/src/tools/createToolPool.js';
import {
  createLocodeFileProblemsTools,
  LOCODE_FILE_PROBLEMS_TOOL_NAME,
} from '../src/locodeFileProblemsTools.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../test/browserHarness.js';
import type { AgentRuntime, CreateRuntimeOptions, RuntimeTool } from '../../core/src/core.js';

test('the built-in registry exposes exactly three responsibility roles', () => {
  const roles = createBuiltInAgentDefinitions();
  assert.deepEqual(
    roles.map((role) => role.name),
    ['analyze', 'implement', 'verify'],
  );
  assert.deepEqual(
    roles.map((role) => role.access),
    ['read', 'write', 'read'],
  );
  assert.ok(roles.every((role) => !role.tools && role.model === 'inherit'));
});

const factories: [
  string,
  (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
][] = [
  ['Max', (options) => new ClaudeCodeRuntime(options)],
  ['Mini', createPiAgentRuntime],
];
const toolCall = (name: string, input: unknown, id: string) =>
  browserStreamEvents([
    { type: 'message_start', messageId: id },
    { type: 'tool_use_delta', index: 0, toolUseId: id, name, inputDelta: JSON.stringify(input) },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);
const text = (value: string) =>
  browserStreamEvents([
    { type: 'message_start', messageId: value },
    { type: 'text_delta', text: value },
    { type: 'message_stop', stopReason: 'stop' },
  ]);

for (const [engine, factory] of factories) {
  for (const role of ['analyze', 'implement', 'verify'] as const) {
    test(`${engine} ${role} reads native problems through its real child workspace and retains hard access`, async () => {
      const workspace = createMemoryWorkspaceAdapter({ '/workspace/demo.api.json': '{}' });
      workspace.resolveFileIdentity = async (path) =>
        path.endsWith('demo.api.json') ? { id: 'native-target', path: 'demo.api.json' } : undefined;
      let hostReads = 0;
      const [problems] = createLocodeFileProblemsTools({
        readFileProblems: async (request) => {
          assert.equal(request.fileId, 'native-target');
          hostReads++;
          return {
            file: { id: request.fileId, path: 'demo.api.json', type: 'api' },
            source: 'working',
            status: 'ready',
            reportVersion: 'r1',
            issues: [],
            total: 0,
            offset: 0,
            hasMore: false,
            complete: true,
            opened: false,
            activated: false,
          };
        },
      });
      let parentTurns = 0;
      let childReadSent = false;
      const model = new ScriptedBrowserModel((request) => {
        if (request.metadata?.subagent === true) {
          const names = request.tools?.map((item) => item.name) ?? [];
          assert.equal(names.includes('Agent'), false);
          assert.equal(names.includes('Write'), role === 'implement');
          assert.ok(names.includes('Skill'));
          if (!childReadSent) {
            if (!names.includes(LOCODE_FILE_PROBLEMS_TOOL_NAME))
              return toolCall(
                'ToolSearch',
                { query: 'native file problems', names: [LOCODE_FILE_PROBLEMS_TOOL_NAME] },
                'discover',
              );
            childReadSent = true;
            return toolCall(
              LOCODE_FILE_PROBLEMS_TOOL_NAME,
              { path: 'demo.api.json' },
              'read-problems',
            );
          }
          return text('checked actual report, runtime business not executed');
        }
        if (parentTurns++ === 0)
          return toolCall(
            'Agent',
            {
              subagent_type: role,
              access: role === 'implement' ? 'write' : 'read',
              ...(role === 'implement' ? { write_scopes: ['demo.api.json'] } : {}),
              description: 'read one target report',
              prompt:
                'Read the native problems for demo.api.json and preserve unknown business verification.',
              referenced_paths: ['demo.api.json'],
              acceptance_criteria: ['report identity and completeness'],
            },
            'delegate',
          );
        return text('parent integrated report');
      });
      const runtime = await factory({
        subagents: { enabled: true },
        toolRegistry: {
          createTools: (context) => [
            ...createToolPool(context),
            { ...problems!, deferLoading: true },
          ],
        },
        adapters: {
          model,
          workspace,
          permissions: browserAutoPermission(),
          storage: createMemoryStorageAdapter(),
          skills: { listSkills: async () => [], loadSkill: async () => undefined },
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd() });
      const events = await collectBrowserEvents(session.send('Inspect the one delegated report.'));
      assert.equal(
        hostReads,
        1,
        JSON.stringify({
          children: model.requests
            .filter((r) => r.metadata?.subagent === true)
            .map((r) => r.tools?.map((t) => t.name)),
          results: events.filter((e) => e.type === 'subagent_result' || e.type === 'tool_result'),
        }),
      );
      assert.ok(events.some((event) => event.type === 'subagent_result'));
      assert.equal(
        (await workspace.readTextWithMetadata('/workspace/demo.api.json')).content,
        '{}',
      );
      await runtime.dispose();
    });
  }
  test(`${engine} applies custom agent allow and deny lists together`, async () => {
    let deniedRuns = 0;
    let allowedRuns = 0;
    let parentTurns = 0;
    let childTurns = 0;
    const probe = (name: string, run: () => void): RuntimeTool => ({
      name,
      description: name,
      effects: { workspace: 'read' },
      inputSchema: { type: 'object', additionalProperties: false },
      // eslint-disable-next-line require-yield -- The tool protocol returns an immediate receipt.
      async *execute() {
        run();
        return { content: 'read' };
      },
    });
    const model = new ScriptedBrowserModel((request) => {
      if (request.metadata?.subagent === true) {
        const names = request.tools?.map((item) => item.name) ?? [];
        assert.ok(names.includes('AllowedRead'));
        assert.equal(names.includes('DeniedRead'), false);
        assert.equal(names.includes('Write'), false);
        return childTurns++ === 0
          ? toolCall('AllowedRead', {}, 'allowed')
          : text('verified permitted read');
      }
      return parentTurns++ === 0
        ? toolCall(
            'Agent',
            {
              subagent_type: 'custom-analysis',
              access: 'read',
              description: 'custom read',
              prompt: 'Read allowed data',
            },
            'custom',
          )
        : text('parent done');
    });
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await factory({
      subagents: { enabled: true },
      toolRegistry: {
        createTools: (context) => [
          ...createToolPool(context),
          probe('AllowedRead', () => allowedRuns++),
          probe('DeniedRead', () => deniedRuns++),
        ],
      },
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        agents: {
          listAgents: async () => [
            {
              name: 'custom-analysis',
              description: 'custom',
              prompt: 'Read allowed data',
              access: 'read',
              tools: ['AllowedRead', 'DeniedRead', 'Write'],
              disallowedTools: ['DeniedRead'],
            },
          ],
        },
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    await collectBrowserEvents(session.send('Delegate a custom read.'));
    assert.equal(allowedRuns, 1);
    assert.equal(deniedRuns, 0);
    await runtime.dispose();
  });
}
