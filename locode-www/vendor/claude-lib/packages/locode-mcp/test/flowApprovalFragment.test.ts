import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  buildWorkflowApprovalFragment,
  WORKFLOW_APPROVAL_MODES,
  type WorkflowApprovalFragment,
  type WorkflowApprovalFragmentInput,
} from '@shenbi/schema';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeMultiApplicationRuntime } from '../src/multiApplicationRuntime.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeMcpServer } from '../src/server.js';
import {
  LOCODE_FLOW_BUILD_APPROVAL_FRAGMENT_TOOL_NAME as name,
  LOCODE_TOOLS,
} from '../src/toolDefinitions.js';
import { getLocodeCapabilityMetadata } from '../src/locodeCapabilityMetadata.js';
import { createToolSearchTool } from '../../core/src/tools/toolSearch.js';
import { ClaudeCodeRuntime } from '../../core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../../core/src/adapters/memoryStorage.js';
import { createPiAgentRuntime } from '../../../../../packages/agent-pi/src/runtime.js';
import { createToolPool } from '../../core/src/tools/createToolPool.js';
import type { ToolRegistryContext } from '../../core/src/tools/types.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../test/browserHarness.js';

const noNetwork = async () => {
  throw new Error('Pure approval construction must not access the backend');
};
const service = () => new LocodeArtifactService({ applicationId: 'unused', fetchImpl: noNetwork });

function normalize(fragment: WorkflowApprovalFragment) {
  const ids = new Map(fragment.nodes.map((node, index) => [node.id, 'node-' + index]));
  return {
    ...fragment,
    nodes: fragment.nodes.map((node) => ({ ...node, id: ids.get(node.id) })),
    edges: fragment.edges.map((edge, index) => ({
      ...edge,
      id: 'edge-' + index,
      startNodeId: ids.get(edge.startNodeId),
      endNodeId: ids.get(edge.endNodeId),
    })),
    entryNodeId: ids.get(fragment.entryNodeId),
    approveNodeId: ids.get(fragment.approveNodeId),
    resultNodeId: ids.get(fragment.resultNodeId),
  };
}
function expected(input: WorkflowApprovalFragmentInput) {
  let index = 0;
  return buildWorkflowApprovalFragment({
    ...input,
    idFactory: { nodeId: (prefix) => prefix + ++index, edgeId: () => 'edge' + ++index },
  });
}

for (const mode of WORKFLOW_APPROVAL_MODES) {
  test('actual MCP handler uses shared approval construction for ' + mode, async () => {
    const input: WorkflowApprovalFragmentInput = {
      mode,
      nodeCode: 'REVIEW',
      param: mode === 'W' ? 'requiredVotes' : 'confirmedApprovers',
      reject: 'route',
      approveProperties: {
        optCode: 'actual-page',
        roleType: 'BJ',
        roleCode: 'reviewer',
        stageCode: 'review',
        token: 'caller-owned-field',
        optParam: {
          pageParams: { value: 1 },
          approve: { mode: 'O', param: 'old', reject: 'toPrev', dedup: false, custom: 0 },
        },
      },
      expansionProperties: { roleType: 'BJ', roleCode: 'reviewer', customGroup: false },
      position: { x: 80, y: 120 },
    };
    const before = JSON.stringify(input);
    const output = (await executeLocodeArtifactTool(
      service(),
      name,
      input,
    )) as WorkflowApprovalFragment;
    assert.deepEqual(normalize(output), normalize(expected(input)));
    assert.equal(JSON.stringify(input), before);
    assert.equal(
      output.nodes.find((node) => node.id === output.approveNodeId)?.properties.token,
      'caller-owned-field',
    );
    assert.equal(
      output.edges.some((edge) => 'source' in edge || 'target' in edge),
      false,
    );
    assert.equal(new Set(output.nodes.map((node) => node.id)).size, output.nodes.length);
    const approve = output.nodes.find((node) => node.id === output.approveNodeId)!;
    assert.deepEqual(JSON.parse(String(approve.properties.optParam)).approve, {
      mode,
      param: input.param,
      reject: 'route',
      dedup: false,
      custom: 0,
    });
  });
}

test('Browser and application-free external routes execute the same pure tool without permissions or network', async () => {
  const input = { mode: 'L' as const, nodeCode: 'REVIEW' };
  const runtime = new LocodeMultiApplicationRuntime({ fetchImpl: noNetwork });
  const external = (await runtime.executeTool(name, input)) as WorkflowApprovalFragment;
  const tool = createLocodeArtifactRuntimeTools(service()).find((tool) => tool.name === name)!;
  assert.deepEqual(tool.effects, { workspace: 'none', external: 'none' });
  const execution = tool.execute(input, {
    services: {
      sessionId: 'approval-pure',
      currentDirectory: '/workspace',
      permissionChannel: {
        request: async () => {
          throw new Error('No permission prompt for pure construction');
        },
      },
    },
  } as never);
  let result = await execution.next();
  while (!result.done) result = await execution.next();
  assert.deepEqual(normalize(JSON.parse(result.value.content)), normalize(external));
  const approve = external.nodes.find((node) => node.id === external.approveNodeId)!;
  assert.deepEqual(JSON.parse(String(approve.properties.optParam)).approve, {
    mode: 'L',
    reject: 'end',
  });
  assert.equal('applicationId' in external, false);
});

test('actual MCP SDK registration lists and calls the same full public name', async () => {
  const server = createLocodeMcpServer(service());
  const client = new Client({ name: 'approval-fragment-test', version: '1' }, { capabilities: {} });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  try {
    const listed = (await client.listTools()).tools.find((tool) => tool.name === name)!;
    assert.ok(listed);
    assert.equal(LOCODE_TOOLS.filter((tool) => tool.name === name).length, 1);
    assert.equal('applicationId' in (listed.inputSchema.properties ?? {}), false);
    assert.deepEqual(listed._meta?.['locode/capability'], getLocodeCapabilityMetadata(name));
    assert.equal(getLocodeCapabilityMetadata(name)?.scope, 'application-independent');
    const output = await client.callTool({ name, arguments: { mode: 'S', nodeCode: 'REVIEW' } });
    assert.equal(output.isError, undefined);
    const fragment = (output.structuredContent as { result: WorkflowApprovalFragment }).result;
    assert.deepEqual(normalize(fragment), normalize(expected({ mode: 'S', nodeCode: 'REVIEW' })));
  } finally {
    await client.close();
    await server.close();
  }
});

test('real ToolSearch discovers the registered approval macro by Chinese capability and exact name', async () => {
  const tools = createLocodeArtifactRuntimeTools(service());
  for (const input of [{ query: '生成审批宏片段' }, { names: [name] }]) {
    const activated: string[] = [];
    const search = createToolSearchTool({
      tools: () => tools,
      isActive: () => false,
      activate: (names) => activated.push(...names),
    });
    const execution = search.execute(input, {} as never);
    let result = await execution.next();
    while (!result.done) result = await execution.next();
    assert.ok(activated.includes(name));
  }
});

test('invalid mode or missing nodeCode is rejected before pure dispatch without extra input ceremony', async () => {
  for (const input of [
    { mode: 'S' },
    { mode: 'wrong', nodeCode: 'REVIEW' },
    { mode: 'S', nodeCode: 'REVIEW', idFactory: {} },
  ]) {
    await assert.rejects(
      () => executeLocodeArtifactTool(service(), name, input),
      /LOCODE_TOOL_INPUT_INVALID/,
    );
  }
});

test('the Skill constructor example executes as documented', async () => {
  const guide = await readFile(
    new URL(
      '../../../../../skills/locode-flow/references/approval-flow-patterns.md',
      import.meta.url,
    ),
    'utf8',
  );
  const example = guide.match(/\{"mode":"S","nodeCode":"REVIEW"\}/)?.[0];
  assert.ok(example);
  const fragment = (await executeLocodeArtifactTool(
    service(),
    name,
    JSON.parse(example),
  )) as WorkflowApprovalFragment;
  assert.equal(fragment.resultVariable, '_approveResult_REVIEW');
  assert.equal(fragment.passCondition, "_approveResult_REVIEW == 'agree'");
});

for (const engine of ['Max', 'Mini'] as const) {
  for (const role of ['analyze', 'verify'] as const) {
    test(engine + ' ' + role + ' can actually invoke pure approval construction', async () => {
      let childRequests = 0;
      let parentRequests = 0;
      let outputs = 0;
      const pure = createLocodeArtifactRuntimeTools(service()).find((tool) => tool.name === name)!;
      const tool = {
        ...pure,
        async *execute(...args: Parameters<typeof pure.execute>) {
          const result = yield* pure.execute(...args);
          assert.equal(JSON.parse(result.content).resultVariable, '_approveResult_REVIEW');
          outputs++;
          return result;
        },
      };
      const model = new ScriptedBrowserModel((request) => {
        if (request.metadata?.subagent === true) {
          const turn = childRequests++;
          if (turn > 0) assert.ok(request.tools.some((tool) => tool.name === name));
          return browserStreamEvents(
            turn < 2
              ? [
                  {
                    type: 'tool_use_delta',
                    index: 0,
                    toolUseId: turn === 0 ? 'discover-fragment' : 'build-fragment',
                    name: turn === 0 ? 'ToolSearch' : name,
                    inputDelta: JSON.stringify(
                      turn === 0 ? { names: [name] } : { mode: 'S', nodeCode: 'REVIEW' },
                    ),
                  },
                  { type: 'message_stop', stopReason: 'tool_calls' },
                ]
              : [
                  { type: 'text_delta', text: 'Constructed an ordinary fragment without saving.' },
                  { type: 'message_stop', stopReason: 'end_turn' },
                ],
          );
        }
        return browserStreamEvents(
          parentRequests++ === 0
            ? [
                {
                  type: 'tool_use_delta',
                  index: 0,
                  toolUseId: 'delegate',
                  name: 'Agent',
                  inputDelta: JSON.stringify({
                    subagent_type: role,
                    access: 'read',
                    description: 'Inspect approval fragment',
                    prompt:
                      'Construct a read-only approval fragment. Do not save or run a workflow.',
                  }),
                },
                { type: 'message_stop', stopReason: 'tool_calls' },
              ]
            : [
                { type: 'text_delta', text: 'Construction inspection finished.' },
                { type: 'message_stop', stopReason: 'end_turn' },
              ],
        );
      });
      const options = {
        maxTurns: 5,
        subagents: { enabled: true },
        adapters: {
          model,
          storage: createMemoryStorageAdapter(),
          workspace: createMemoryWorkspaceAdapter(),
          permissions: browserAutoPermission(),
        },
        toolRegistry: {
          createTools: (context: ToolRegistryContext) => [...createToolPool(context), tool],
        },
      };
      const runtime =
        engine === 'Max' ? new ClaudeCodeRuntime(options) : await createPiAgentRuntime(options);
      try {
        const session = await runtime.createSession({ cwd: '/workspace' });
        const events = await collectBrowserEvents(
          session.send('Delegate a read-only approval construction.'),
        );
        assert.equal(
          outputs,
          1,
          JSON.stringify({
            childRequests,
            events: events.filter((event) =>
              ['tool_result', 'error', 'subagent_event', 'subagent_completed'].includes(event.type),
            ),
          }),
        );
        assert.equal(childRequests, 3);
      } finally {
        await runtime.dispose();
      }
    });
  }
}
