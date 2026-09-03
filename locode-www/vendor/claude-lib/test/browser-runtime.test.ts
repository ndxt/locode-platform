import { describe, expect, it } from 'vitest';
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  type RuntimeTool,
  type SkillProvider,
} from '../packages/core/src/core.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

describe('browser-safe core runtime', () => {
  it('preloads per-send Skills, enforces a hard tool allowlist, and clears it afterward', async () => {
    const workspace = createMemoryWorkspaceAdapter();
    let skillLoads = 0;
    const skills: SkillProvider = {
      async listSkills() {
        return [{ name: 'map-plan', description: 'Plan a website map.' }];
      },
      async loadSkill() {
        skillLoads += 1;
        return {
          name: 'map-plan',
          description: 'Plan a website map.',
          content: 'Follow the progressive single-node planning workflow.',
          allowedTools: ['AllowedPlanTool', 'BlockedOrdinaryStage'],
        };
      },
    };
    const tool = (name: string): RuntimeTool => ({
      name,
      description: name,
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      async *execute() {
        yield* [];
        return { content: 'ok' };
      },
    });
    let modelCalls = 0;
    const model = new ScriptedBrowserModel(async (request) => {
      modelCalls += 1;
      if (modelCalls === 1) {
        expect(request.messages).toContainEqual(
          expect.objectContaining({
            role: 'user',
            content: 'Follow the progressive single-node planning workflow.',
          }),
        );
        expect(request.tools.map((item) => item.name)).toEqual(['AllowedPlanTool']);
      } else {
        expect(request.tools.map((item) => item.name)).toEqual([
          'AllowedPlanTool',
          'BlockedOrdinaryStage',
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: `policy-${modelCalls}` },
        { type: 'text_delta', text: 'done' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
        skills,
      },
      toolRegistry: {
        createTools: () => [tool('AllowedPlanTool'), tool('BlockedOrdinaryStage')],
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const first = await collectBrowserEvents(
      session.send({
        text: 'plan',
        executionPolicy: {
          preloadSkills: ['map-plan'],
          allowedTools: ['AllowedPlanTool'],
        },
      }),
    );
    await collectBrowserEvents(session.send('normal turn'));

    expect(first.some((event) => event.type === 'skill_start')).toBe(true);
    expect(skillLoads).toBe(1);
    expect(modelCalls).toBe(2);
    await session.dispose();
    await runtime.dispose();
  });

  it('runs read and write tools with a host-provided memory workspace', async () => {
    const workspace = createMemoryWorkspaceAdapter({ 'note.txt': 'alpha\nbeta\n' });
    const model = new ScriptedBrowserModel(async (request) => {
      const toolMessages = request.messages.filter((message) => message.role === 'tool');
      if (toolMessages.length === 0) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'read' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'read_note',
            name: 'Read',
            inputDelta: '{"file_path":"note.txt"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      if (toolMessages.length === 1) {
        expect(toolMessages[0]?.content).toContain('alpha');
        return browserStreamEvents([
          { type: 'message_start', messageId: 'write' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'write_result',
            name: 'Write',
            inputDelta: '{"file_path":"created.txt","content":"created from browser workspace"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: 'done' },
        { type: 'text_delta', text: 'done' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd(), sessionId: 'browser_rw' });
    const events = await collectBrowserEvents(session.send('read note and create result'));

    expect(events[0]).toMatchObject({
      type: 'session_init',
      tools: expect.arrayContaining(['Read', 'Write', 'CreateDirectory', 'Delete', 'Move']),
    });
    expect(events.some((event) => event.type === 'file_read')).toBe(true);
    expect(events.some((event) => event.type === 'file_write_applied')).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'result', text: 'done', isError: false });
    await expect(workspace.readTextWithMetadata('/workspace/created.txt')).resolves.toMatchObject({
      exists: true,
      content: 'created from browser workspace',
    });
  });

  it('creates directories through browser-safe runtime tool calls', async () => {
    const workspace = createMemoryWorkspaceAdapter();
    const model = new ScriptedBrowserModel(async (request) => {
      if (request.messages.some((message) => message.role === 'tool')) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'created directory' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: 'mkdir' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'mkdir_empty',
          name: 'CreateDirectory',
          inputDelta: '{"path":"empty/nested"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'browser_mkdir',
    });
    const events = await collectBrowserEvents(session.send('create empty directory'));

    expect(
      events.some(
        (event) => event.type === 'permission_request' && event.toolName === 'CreateDirectory',
      ),
    ).toBe(true);
    expect(
      events.some(
        (event) =>
          event.type === 'directory_create_applied' && event.path === '/workspace/empty/nested',
      ),
    ).toBe(true);
    await expect(workspace.stat('/workspace/empty/nested')).resolves.toMatchObject({
      exists: true,
      isDirectory: true,
    });
  });

  it('deletes files through browser-safe runtime tool calls', async () => {
    const workspace = createMemoryWorkspaceAdapter({ 'remove.txt': 'remove\n' });
    const model = new ScriptedBrowserModel(async (request) => {
      if (request.messages.some((message) => message.role === 'tool')) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'deleted' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: 'delete' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'delete_file',
          name: 'Delete',
          inputDelta: '{"file_path":"remove.txt"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'browser_delete',
    });
    const events = await collectBrowserEvents(session.send('delete remove.txt'));

    expect(
      events.some((event) => event.type === 'permission_request' && event.toolName === 'Delete'),
    ).toBe(true);
    expect(events.some((event) => event.type === 'file_delete_applied')).toBe(true);
    await expect(workspace.readTextWithMetadata('/workspace/remove.txt')).resolves.toMatchObject({
      exists: false,
    });
  });

  it('moves files through browser-safe runtime tool calls', async () => {
    const workspace = createMemoryWorkspaceAdapter({ 'old.txt': 'move\n' });
    const model = new ScriptedBrowserModel(async (request) => {
      if (request.messages.some((message) => message.role === 'tool')) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'moved' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: 'move' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'move_file',
          name: 'Move',
          inputDelta: '{"source_path":"old.txt","destination_path":"renamed.txt"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'browser_move',
    });
    const events = await collectBrowserEvents(session.send('rename old.txt'));

    expect(
      events.some((event) => event.type === 'permission_request' && event.toolName === 'Move'),
    ).toBe(true);
    expect(events.some((event) => event.type === 'file_move_applied')).toBe(true);
    await expect(workspace.readTextWithMetadata('/workspace/old.txt')).resolves.toMatchObject({
      exists: false,
    });
    await expect(workspace.readTextWithMetadata('/workspace/renamed.txt')).resolves.toMatchObject({
      exists: true,
      content: 'move\n',
    });
  });

  it('runs slash-command plan mode and writes the plan file through the workspace adapter', async () => {
    const workspace = createMemoryWorkspaceAdapter();
    const planFilePath = await workspace.resolvePath(
      '.agent-runtime/plans/browser_plan.md',
      workspace.cwd(),
    );
    const model = new ScriptedBrowserModel(async (request) => {
      const lastMessage = request.messages.at(-1);
      if (String(lastMessage?.content).includes('draft browser plan')) {
        expect(request.system).toContain('Plan mode is active');
        return browserStreamEvents([
          { type: 'message_start', messageId: 'write_plan' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'write_plan',
            name: 'Write',
            inputDelta: JSON.stringify({
              file_path: planFilePath,
              content: '# Browser Plan\nUse host workspace only.\n',
            }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      if (lastMessage?.role === 'tool' && lastMessage.name === 'Write') {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'planned' },
          { type: 'text_delta', text: 'planned' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      }
      if (String(lastMessage?.content).includes('continue implementation')) {
        expect(request.system).toContain('You have exited plan mode');
        expect(request.system).not.toContain('Plan mode is active');
        return browserStreamEvents([
          { type: 'message_start', messageId: 'ready' },
          { type: 'text_delta', text: 'ready' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      }
      throw new Error(`Unexpected browser runtime request: ${String(lastMessage?.content)}`);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'browser_plan',
    });

    const planEvents = await collectBrowserEvents(session.send('/plan draft browser plan'));
    const planPermissionTools = planEvents
      .filter((event) => event.type === 'permission_request')
      .map((event) => event.toolName);

    expect(planEvents[0]).toMatchObject({
      type: 'session_init',
      permissionMode: 'default',
    });
    expect(planPermissionTools).toEqual([]);
    expect(planEvents.some((event) => event.type === 'file_write_applied')).toBe(true);
    await expect(workspace.readTextWithMetadata(planFilePath)).resolves.toMatchObject({
      exists: true,
      content: '# Browser Plan\nUse host workspace only.\n',
    });

    const offEvents = await collectBrowserEvents(session.send('/plan off'));
    expect(offEvents.at(-1)).toMatchObject({
      type: 'result',
      text: expect.stringContaining('Exited plan mode.'),
    });
    expect(model.requests).toHaveLength(2);

    const nextEvents = await collectBrowserEvents(session.send('continue implementation'));
    expect(nextEvents[0]).toMatchObject({
      type: 'session_init',
      permissionMode: 'default',
    });
    expect(nextEvents.at(-1)).toMatchObject({ type: 'result', text: 'ready', isError: false });
  });
});
