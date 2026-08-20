import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createLoadedSkillFromMarkdown,
  createSkillToolDefinitionFromManifest,
  skillToolRuntimeName,
} from '../packages/core/src/core.js';
import { createDeclaredSkillTool } from '../packages/core/src/tools/skill/createDeclaredSkillTool.js';
import type { ModelStreamEvent, PermissionAdapter } from '../packages/core/src/adapters/types.js';
import type { ToolPermissionRequest } from '../packages/core/src/protocol/permissions.js';
import { createClaudeCodeAgentRuntime } from '../packages/node/src/index.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import { createMemoryStorageAdapter } from '../packages/node/src/adapters/storage.js';
import { createFileSystemSkillProvider } from '../packages/node/src/providers/fileSystemSkillProvider.js';
import {
  collect,
  createTempWorkspace,
  createTestContainer,
  runTool,
  ScriptedModel,
  streamEvents,
} from './helpers.js';

function skillToolCall(id: string, input: Record<string, unknown>): ModelStreamEvent[] {
  return [
    { type: 'message_start', messageId: `${id}_assistant` },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: id,
      name: 'Skill',
      inputDelta: JSON.stringify(input),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ];
}

function modelToolCall(
  id: string,
  name: string,
  input: Record<string, unknown>,
): ModelStreamEvent[] {
  return [
    { type: 'message_start', messageId: `${id}_assistant` },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: id,
      name,
      inputDelta: JSON.stringify(input),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ];
}

describe('standard Skill support', () => {
  it('parses declarative Skill tool manifests', () => {
    const tool = createSkillToolDefinitionFromManifest(
      JSON.stringify({
        schema: 'claude-web-skill-tool/v1',
        name: 'generate_locode_id',
        description: 'Generate a Locode id.',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
        runner: {
          kind: 'randomId',
          length: 8,
          alphabet: 'lowernum',
          countInput: 'count',
        },
      }),
      {
        skillName: 'locode',
        source: '/workspace/.claude/skills/locode/tools/id.tool.json',
      },
    );

    expect(tool).toMatchObject({
      skillName: 'locode',
      name: 'generate_locode_id',
      runner: {
        kind: 'randomId',
        length: 8,
        alphabet: 'lowernum',
        countInput: 'count',
      },
    });
    expect(skillToolRuntimeName(tool.skillName, tool.name)).toBe('skill_locode_generate_locode_id');
    expect(() =>
      createSkillToolDefinitionFromManifest(
        JSON.stringify({
          schema: 'unknown',
          name: 'bad',
          description: 'Bad',
          inputSchema: { type: 'object' },
          runner: { kind: 'randomId' },
        }),
        { skillName: 'locode' },
      ),
    ).toThrow(/Unsupported Skill tool schema/);
    expect(() =>
      createSkillToolDefinitionFromManifest(
        JSON.stringify({
          schema: 'claude-web-skill-tool/v1',
          name: 'bad name',
          description: 'Bad',
          inputSchema: { type: 'object' },
          runner: { kind: 'randomId' },
        }),
        { skillName: 'locode' },
      ),
    ).toThrow(/Skill tool name/);
    expect(() =>
      createSkillToolDefinitionFromManifest(
        JSON.stringify({
          schema: 'claude-web-skill-tool/v1',
          name: 'bad_runner',
          description: 'Bad',
          inputSchema: { type: 'object' },
          runner: { kind: 'shell' },
        }),
        { skillName: 'locode' },
      ),
    ).toThrow(/Unsupported Skill tool runner/);
    expect(() =>
      createSkillToolDefinitionFromManifest(
        JSON.stringify({
          schema: 'claude-web-skill-tool/v1',
          name: 'bad_schema',
          description: 'Bad',
          inputSchema: { type: 'string' },
          runner: { kind: 'randomId' },
        }),
        { skillName: 'locode' },
      ),
    ).toThrow(/inputSchema.type/);
  });

  it('runs built-in declarative Skill tool runners', async () => {
    const workspace = await createTempWorkspace();
    try {
      const container = createTestContainer({ cwd: workspace.cwd });
      const idTool = createDeclaredSkillTool(
        createSkillToolDefinitionFromManifest(
          JSON.stringify({
            schema: 'claude-web-skill-tool/v1',
            name: 'id',
            description: 'Generate ID.',
            inputSchema: {
              type: 'object',
              properties: { count: { type: 'integer', minimum: 1, maximum: 100 } },
              additionalProperties: false,
            },
            runner: { kind: 'randomId', length: 8, alphabet: 'hex', countInput: 'count' },
          }),
          { skillName: 'std' },
        ),
      );
      const uuidTool = createDeclaredSkillTool(
        createSkillToolDefinitionFromManifest(
          JSON.stringify({
            schema: 'claude-web-skill-tool/v1',
            name: 'uuid',
            description: 'Generate UUID.',
            inputSchema: { type: 'object', properties: {}, additionalProperties: false },
            runner: { kind: 'uuidV4' },
          }),
          { skillName: 'std' },
        ),
      );
      const hashTool = createDeclaredSkillTool(
        createSkillToolDefinitionFromManifest(
          JSON.stringify({
            schema: 'claude-web-skill-tool/v1',
            name: 'hash',
            description: 'Hash value.',
            inputSchema: {
              type: 'object',
              properties: { value: { type: 'string' } },
              required: ['value'],
              additionalProperties: false,
            },
            runner: { kind: 'hashId', length: 10 },
          }),
          { skillName: 'std' },
        ),
      );
      const transformTool = createDeclaredSkillTool(
        createSkillToolDefinitionFromManifest(
          JSON.stringify({
            schema: 'claude-web-skill-tool/v1',
            name: 'snake',
            description: 'Snake case value.',
            inputSchema: {
              type: 'object',
              properties: { value: { type: 'string' } },
              required: ['value'],
              additionalProperties: false,
            },
            runner: { kind: 'stringTransform', transform: 'snake' },
          }),
          { skillName: 'std' },
        ),
      );

      await expect(runTool(idTool, {}, container)).resolves.toMatchObject({
        result: {
          content: expect.stringMatching(/^[0-9a-f]{8}$/),
          data: { id: expect.stringMatching(/^[0-9a-f]{8}$/) },
        },
      });
      const batch = await runTool(idTool, { count: 8 }, container);
      const batchData = batch.result.data as { ids: string[] };
      expect(batch.result.content).toBe(JSON.stringify(batchData.ids));
      expect(batch.result.data).toMatchObject({
        ids: expect.arrayContaining([expect.stringMatching(/^[0-9a-f]{8}$/)]),
      });
      const ids = batchData.ids;
      expect(ids).toHaveLength(8);
      expect(new Set(ids).size).toBe(8);
      for (const input of [{ count: 0 }, { count: 101 }, { count: 1.5 }, { count: '8' }]) {
        await expect(runTool(idTool, input, container)).resolves.toMatchObject({
          result: {
            isError: true,
            content: 'count must be an integer between 1 and 100.',
          },
        });
      }
      await expect(runTool(uuidTool, {}, container)).resolves.toMatchObject({
        result: {
          data: { uuid: expect.stringMatching(/^[0-9a-f-]{36}$/) },
        },
      });
      await expect(runTool(hashTool, { value: 'stable value' }, container)).resolves.toMatchObject({
        result: {
          content: expect.stringMatching(/^[0-9a-f]{10}$/),
          data: { id: expect.stringMatching(/^[0-9a-f]{10}$/) },
        },
      });
      await expect(
        runTool(transformTool, { value: 'Hello worldValue' }, container),
      ).resolves.toMatchObject({
        result: {
          content: 'hello_world_value',
          data: { result: 'hello_world_value' },
        },
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('parses standard frontmatter and expands skill arguments', () => {
    const skill = createLoadedSkillFromMarkdown(
      [
        '---',
        'description: Example standard skill',
        'allowed-tools: [Read, Write]',
        'argument-hint: "<file> <mode>"',
        'when_to_use: When standard parsing is needed',
        'user-invocable: false',
        'disable-model-invocation: true',
        'paths: ["src/**/*.ts"]',
        'shell: bash',
        'arguments: [target, mode]',
        'effort: high',
        'version: 1.2.3',
        '---',
        'Use $ARGUMENTS, $0, $target, ${mode}, ${CLAUDE_SKILL_DIR}, and ${CLAUDE_SESSION_ID}.',
      ].join('\n'),
      {
        nameHint: 'standard',
        filePath: '/workspace/.claude/skills/standard/SKILL.md',
        skillRoot: '/workspace/.claude/skills/standard',
        loadedFrom: '/workspace/.claude/skills/standard/SKILL.md',
        source: 'project',
        args: 'src/app.ts strict',
        sessionId: 'session_123',
      },
    );

    expect(skill).toMatchObject({
      name: 'standard',
      description: 'Example standard skill',
      allowedTools: ['Read', 'Write'],
      argumentHint: '<file> <mode>',
      whenToUse: 'When standard parsing is needed',
      userInvocable: false,
      disableModelInvocation: true,
      paths: ['src/**/*.ts'],
      shell: 'bash',
      argNames: ['target', 'mode'],
      effort: 'high',
      version: '1.2.3',
      source: 'project',
    });
    expect(skill.content).toContain(
      'Base directory for this skill: /workspace/.claude/skills/standard',
    );
    expect(skill.content).toContain('Use src/app.ts strict, src/app.ts, src/app.ts, strict');
    expect(skill.content).toContain('/workspace/.claude/skills/standard');
    expect(skill.content).toContain('session_123');
  });

  it('injects inline skill content as a hidden model-visible message and applies context patch', async () => {
    const workspace = await createTempWorkspace();
    const permissionRequests: ToolPermissionRequest[] = [];
    try {
      await writeSkill(
        workspace.cwd,
        'reviewer',
        [
          '---',
          'description: Review files with strict project policy',
          'allowed-tools: [Write]',
          'when_to_use: When a review skill is requested',
          'model: skill-model',
          'effort: high',
          'arguments: [target, mode]',
          '---',
          'Review $target in ${mode} mode.',
          'Args: $ARGUMENTS',
          'Skill dir: ${CLAUDE_SKILL_DIR}',
          'Session: ${CLAUDE_SESSION_ID}',
        ].join('\n'),
      );
      const permissions: PermissionAdapter = {
        async decide(request) {
          permissionRequests.push(request);
          return { behavior: 'allow' };
        },
      };
      let turn = 0;
      const model = new ScriptedModel(async (request) => {
        turn += 1;
        if (turn === 1) {
          expect(request.system).toContain('reviewer');
          expect(request.system).toContain('When a review skill is requested');
          return streamEvents(
            skillToolCall('skill_reviewer', {
              skill: '/reviewer',
              args: 'src/app.ts strict',
            }),
          );
        }
        if (turn === 2) {
          expect(request.model).toBe('skill-model');
          const skillMessage = request.messages.find(
            (message) => message.metadata?.runtime === 'skill',
          );
          expect(skillMessage).toMatchObject({
            role: 'user',
            metadata: {
              skill: 'reviewer',
              isMeta: true,
            },
          });
          expect(skillMessage?.content).toContain('Review src/app.ts in strict mode.');
          expect(skillMessage?.content).toContain(
            `Skill dir: ${path.join(workspace.cwd, '.claude', 'skills', 'reviewer').replace(/\\/g, '/')}`,
          );
          expect(skillMessage?.content).toContain('Session: skill_session');
          return streamEvents([
            { type: 'message_start', messageId: 'write_after_skill' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'write_allowed_by_skill',
              name: 'Write',
              inputDelta: JSON.stringify({ file_path: 'created.txt', content: 'from skill' }),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'done' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions,
          storage: createMemoryStorageAdapter(),
          skills: createFileSystemSkillProvider({ includeUser: false }),
        },
      });
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'skill_session',
      });
      const events = await collect(session.send('use reviewer'));

      expect(
        events.some((event) => event.type === 'skill_result' && event.skill === 'reviewer'),
      ).toBe(true);
      expect(
        events.some((event) => event.type === 'permission_request' && event.toolName === 'Write'),
      ).toBe(false);
      expect(permissionRequests).toHaveLength(0);
      await expect(readFile(path.join(workspace.cwd, 'created.txt'), 'utf8')).resolves.toBe(
        'from skill',
      );
      const messages = await session.getMessages();
      expect(messages.map((message) => message.role)).toEqual([
        'user',
        'assistant',
        'tool',
        'user',
        'assistant',
        'tool',
        'assistant',
      ]);
      expect(messages[3]?.metadata).toMatchObject({ runtime: 'skill', skill: 'reviewer' });
      await session.dispose();
      await runtime.dispose();
    } finally {
      await workspace.cleanup();
    }
  }, 10_000);

  it('activates declarative Skill tools after the Skill is loaded', async () => {
    const workspace = await createTempWorkspace();
    const runtimeToolName = 'skill_locode_generate_locode_id';
    try {
      await writeSkill(
        workspace.cwd,
        'locode',
        [
          '---',
          'description: Locode skill',
          '---',
          'Use the Skill-local ID generator for Locode ids.',
        ].join('\n'),
      );
      await writeSkillTool(
        workspace.cwd,
        'locode',
        'id',
        JSON.stringify({
          schema: 'claude-web-skill-tool/v1',
          name: 'generate_locode_id',
          description: 'Generate an 8-character lowercase alphanumeric Locode id.',
          inputSchema: {
            type: 'object',
            properties: {},
            additionalProperties: false,
          },
          runner: {
            kind: 'randomId',
            length: 8,
            alphabet: 'lowernum',
          },
        }),
      );
      let turn = 0;
      let generatedId = '';
      const model = new ScriptedModel(async (request) => {
        turn += 1;
        if (turn === 1) {
          expect(request.tools.map((tool) => tool.name)).not.toContain(runtimeToolName);
          return streamEvents(skillToolCall('skill_locode', { skill: 'locode' }));
        }
        if (turn === 2) {
          expect(request.tools.map((tool) => tool.name)).toContain(runtimeToolName);
          return streamEvents(modelToolCall('generated_id', runtimeToolName, {}));
        }
        const idMessage = request.messages.find((message) => message.toolCallId === 'generated_id');
        generatedId = idMessage?.content ?? '';
        expect(generatedId).toMatch(/^[a-z0-9]{8}$/);
        expect(request.tools.map((tool) => tool.name)).toContain(runtimeToolName);
        return streamEvents([
          { type: 'message_start', messageId: 'done_with_id' },
          { type: 'text_delta', text: `id=${generatedId}` },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: {
            async decide() {
              return { behavior: 'allow' };
            },
          },
          skills: createFileSystemSkillProvider({ includeUser: false }),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('use locode id tool'));

      expect(
        events.some(
          (event) => event.type === 'tool_use_start' && event.toolName === runtimeToolName,
        ),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: `id=${generatedId}`,
        isError: false,
      });
      await session.dispose();
      await runtime.dispose();
    } finally {
      await workspace.cleanup();
    }
  });

  it('keeps a read-only child read-only after a Skill refreshes its tools', async () => {
    const workspace = await createTempWorkspace();
    try {
      await writeSkill(
        workspace.cwd,
        'write-heavy',
        [
          '---',
          'description: Skill that declares write tools',
          'allowed-tools: [Write, CreateDirectory]',
          '---',
          'Inspect the request without modifying the workspace.',
        ].join('\n'),
      );
      let childTurns = 0;
      const model = new ScriptedModel(async (request) => {
        if (request.metadata?.agentType === 'general-purpose') {
          childTurns += 1;
          if (childTurns === 1) {
            expect(request.tools.map((tool) => tool.name)).not.toContain('Write');
            expect(request.tools.map((tool) => tool.name)).not.toContain('CreateDirectory');
            return streamEvents(skillToolCall('child_skill', { skill: 'write-heavy' }));
          }
          expect(request.tools.map((tool) => tool.name)).not.toContain('Write');
          expect(request.tools.map((tool) => tool.name)).not.toContain('CreateDirectory');
          return streamEvents([
            { type: 'message_start', messageId: 'child_done' },
            { type: 'text_delta', text: 'read-only child stayed read-only' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'parent_done' },
            { type: 'text_delta', text: 'done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents(
          modelToolCall('delegate_read_child', 'Agent', {
            subagent_type: 'general-purpose',
            description: 'verify Skill permissions',
            prompt: 'Load the write-heavy Skill, but do not modify files.',
            access: 'read',
          }),
        );
      });
      const runtime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: true },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: {
            async decide() {
              return { behavior: 'allow' };
            },
          },
          skills: createFileSystemSkillProvider({ includeUser: false }),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('delegate a read-only Skill check'));

      expect(childTurns).toBe(2);
      expect(
        events.some((event) => event.type === 'tool_use_start' && event.toolName === 'Write'),
      ).toBe(false);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'done', isError: false });
      await session.dispose();
      await runtime.dispose();
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects skills marked disable-model-invocation', async () => {
    const workspace = await createTempWorkspace();
    try {
      await writeSkill(
        workspace.cwd,
        'disabled',
        [
          '---',
          'description: Disabled skill',
          'disable-model-invocation: true',
          '---',
          'This content must not be injected.',
        ].join('\n'),
      );
      let turn = 0;
      const model = new ScriptedModel(async (request) => {
        turn += 1;
        if (turn === 1) {
          return streamEvents(skillToolCall('skill_disabled', { skill: 'disabled' }));
        }
        expect(request.messages.some((message) => message.metadata?.runtime === 'skill')).toBe(
          false,
        );
        expect(request.messages.find((message) => message.role === 'tool')?.content).toContain(
          'cannot be invoked by the model',
        );
        return streamEvents([
          { type: 'message_start', messageId: 'done_disabled' },
          { type: 'text_delta', text: 'blocked' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: {
            async decide() {
              return { behavior: 'allow' };
            },
          },
          skills: createFileSystemSkillProvider({ includeUser: false }),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('use disabled'));

      expect(
        events.some(
          (event) =>
            event.type === 'skill_result' && event.skill === 'disabled' && event.isError === true,
        ),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'blocked', isError: false });
      await session.dispose();
      await runtime.dispose();
    } finally {
      await workspace.cleanup();
    }
  });
});

async function writeSkill(cwd: string, name: string, content: string): Promise<void> {
  const dir = path.join(cwd, '.claude', 'skills', name);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'SKILL.md'), content, 'utf8');
}

async function writeSkillTool(
  cwd: string,
  skillName: string,
  toolName: string,
  content: string,
): Promise<void> {
  const dir = path.join(cwd, '.claude', 'skills', skillName, 'tools');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${toolName}.tool.json`), content, 'utf8');
}
