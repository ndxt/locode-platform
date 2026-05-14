import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createLoadedSkillFromMarkdown } from '../packages/core/src/core.js'
import type { ModelStreamEvent, PermissionAdapter } from '../packages/core/src/adapters/types.js'
import type { ToolPermissionRequest } from '../packages/core/src/protocol/permissions.js'
import { createClaudeCodeAgentRuntime } from '../packages/node/src/index.js'
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js'
import { createMemoryStorageAdapter } from '../packages/node/src/adapters/storage.js'
import { createFileSystemSkillProvider } from '../packages/node/src/providers/fileSystemSkillProvider.js'
import { collect, createTempWorkspace, ScriptedModel, streamEvents } from './helpers.js'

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
  ]
}

describe('standard Skill support', () => {
  it('parses standard frontmatter and expands skill arguments', () => {
    const skill = createLoadedSkillFromMarkdown([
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
    ].join('\n'), {
      nameHint: 'standard',
      filePath: '/workspace/.claude/skills/standard/SKILL.md',
      skillRoot: '/workspace/.claude/skills/standard',
      loadedFrom: '/workspace/.claude/skills/standard/SKILL.md',
      source: 'project',
      args: 'src/app.ts strict',
      sessionId: 'session_123',
    })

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
    })
    expect(skill.content).toContain('Base directory for this skill: /workspace/.claude/skills/standard')
    expect(skill.content).toContain('Use src/app.ts strict, src/app.ts, src/app.ts, strict')
    expect(skill.content).toContain('/workspace/.claude/skills/standard')
    expect(skill.content).toContain('session_123')
  })

  it('injects inline skill content as a hidden model-visible message and applies context patch', async () => {
    const workspace = await createTempWorkspace()
    const permissionRequests: ToolPermissionRequest[] = []
    try {
      await writeSkill(workspace.cwd, 'reviewer', [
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
      ].join('\n'))
      const permissions: PermissionAdapter = {
        async decide(request) {
          permissionRequests.push(request)
          return { behavior: 'allow' }
        },
      }
      let turn = 0
      const model = new ScriptedModel(async request => {
        turn += 1
        if (turn === 1) {
          expect(request.system).toContain('reviewer')
          expect(request.system).toContain('When a review skill is requested')
          return streamEvents(skillToolCall('skill_reviewer', {
            skill: '/reviewer',
            args: 'src/app.ts strict',
          }))
        }
        if (turn === 2) {
          expect(request.model).toBe('skill-model')
          const skillMessage = request.messages.find(message => message.metadata?.runtime === 'skill')
          expect(skillMessage).toMatchObject({
            role: 'user',
            metadata: {
              skill: 'reviewer',
              isMeta: true,
            },
          })
          expect(skillMessage?.content).toContain('Review src/app.ts in strict mode.')
          expect(skillMessage?.content).toContain(`Skill dir: ${path.join(workspace.cwd, '.claude', 'skills', 'reviewer').replace(/\\/g, '/')}`)
          expect(skillMessage?.content).toContain('Session: skill_session')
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
          ])
        }
        return streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'done' },
          { type: 'message_stop', stopReason: 'stop' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions,
          storage: createMemoryStorageAdapter(),
          skills: createFileSystemSkillProvider({ includeUser: false }),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd, sessionId: 'skill_session' })
      const events = await collect(session.send('use reviewer'))

      expect(events.some(event => event.type === 'skill_result' && event.skill === 'reviewer')).toBe(true)
      expect(events.some(event => event.type === 'permission_request' && event.toolName === 'Write')).toBe(false)
      expect(permissionRequests).toHaveLength(0)
      await expect(readFile(path.join(workspace.cwd, 'created.txt'), 'utf8')).resolves.toBe('from skill')
      const messages = await session.getMessages()
      expect(messages.map(message => message.role)).toEqual([
        'user',
        'assistant',
        'tool',
        'user',
        'assistant',
        'tool',
        'assistant',
      ])
      expect(messages[3]?.metadata).toMatchObject({ runtime: 'skill', skill: 'reviewer' })
      await session.dispose()
      await runtime.dispose()
    } finally {
      await workspace.cleanup()
    }
  })

  it('rejects skills marked disable-model-invocation', async () => {
    const workspace = await createTempWorkspace()
    try {
      await writeSkill(workspace.cwd, 'disabled', [
        '---',
        'description: Disabled skill',
        'disable-model-invocation: true',
        '---',
        'This content must not be injected.',
      ].join('\n'))
      let turn = 0
      const model = new ScriptedModel(async request => {
        turn += 1
        if (turn === 1) {
          return streamEvents(skillToolCall('skill_disabled', { skill: 'disabled' }))
        }
        expect(request.messages.some(message => message.metadata?.runtime === 'skill')).toBe(false)
        expect(request.messages.find(message => message.role === 'tool')?.content)
          .toContain('cannot be invoked by the model')
        return streamEvents([
          { type: 'message_start', messageId: 'done_disabled' },
          { type: 'text_delta', text: 'blocked' },
          { type: 'message_stop', stopReason: 'stop' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: { async decide() { return { behavior: 'allow' } } },
          skills: createFileSystemSkillProvider({ includeUser: false }),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd })
      const events = await collect(session.send('use disabled'))

      expect(events.some(event =>
        event.type === 'skill_result' &&
        event.skill === 'disabled' &&
        event.isError === true,
      )).toBe(true)
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'blocked', isError: false })
      await session.dispose()
      await runtime.dispose()
    } finally {
      await workspace.cleanup()
    }
  })
})

async function writeSkill(cwd: string, name: string, content: string): Promise<void> {
  const dir = path.join(cwd, '.claude', 'skills', name)
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, 'SKILL.md'), content, 'utf8')
}
