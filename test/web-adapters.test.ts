import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  createClaudeCodeAgentRuntime,
  type ModelAdapter,
} from '../packages/core/src/browser.js'
import {
  ClaudeWebDatabase,
  createBrowserAgentProvider,
  createBrowserLspAdapter,
  createBrowserSkillProvider,
  createIndexedDbAttachmentServiceFactory,
  createIndexedDbStorageAdapter,
  createIndexedDbWorkspaceAdapter,
  createProxyMcpAdapter,
  createProxyWebFetchServiceFactory,
} from '../packages/web/src/index.js'
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
} from './browserHarness.js'

describe('web indexeddb adapters', () => {
  it('stores, lists, searches, and protects workspace text files', async () => {
    const db = testDb('workspace')
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db })
      await workspace.writeTextAtomic('src/a.ts', 'alpha\nbeta\n', { createDirs: true })
      await workspace.writeTextAtomic('src/nested/b.ts', 'gamma\nalpha\n', { createDirs: true })

      await expect(workspace.readTextRange('src/a.ts', { offsetLine: 2, limitLines: 1 }))
        .resolves.toMatchObject({ content: 'beta', startLine: 2, numLines: 1 })
      await expect(workspace.listDir('/workspace/src'))
        .resolves.toEqual(expect.arrayContaining([
          expect.objectContaining({ name: 'a.ts', isFile: true }),
          expect.objectContaining({ name: 'nested', isDirectory: true }),
        ]))
      await expect(workspace.glob('**/*.ts', { cwd: workspace.cwd() }))
        .resolves.toEqual(['src/a.ts', 'src/nested/b.ts'])
      await expect(workspace.grep('alpha', { cwd: workspace.cwd() }))
        .resolves.toEqual(expect.arrayContaining([
          expect.objectContaining({ path: 'src/a.ts', line: 1 }),
          expect.objectContaining({ path: 'src/nested/b.ts', line: 2 }),
        ]))

      const before = await workspace.readTextWithMetadata('src/a.ts')
      await workspace.writeTextAtomic('src/a.ts', 'changed\n', {
        expectedVersion: before.version,
      })
      await expect(workspace.writeTextAtomic('src/a.ts', 'stale\n', {
        expectedVersion: before.version,
      })).rejects.toThrow(/changed/)

      await workspace.clear()
      await expect(workspace.listFiles()).resolves.toEqual([])
      await expect(workspace.listDir(workspace.cwd())).resolves.toEqual([])
    } finally {
      await db.delete()
    }
  })

  it('stores resumable transcripts and session summaries', async () => {
    const db = testDb('storage')
    try {
      const storage = createIndexedDbStorageAdapter({ db })
      await storage.writeTranscript('s1', [{
        id: 'u1',
        role: 'user',
        content: 'hello from browser',
      }], {
        cwd: '/workspace',
        model: 'model-a',
        provider: 'provider-a',
      })
      await storage.appendTranscript('s1', [{
        id: 'a1',
        role: 'assistant',
        content: 'hi',
      }])

      await expect(storage.readTranscript('s1')).resolves.toHaveLength(2)
      await expect(storage.listSessions({ cwd: '/workspace' })).resolves.toEqual([
        expect.objectContaining({
          sessionId: 's1',
          messageCount: 2,
          firstPrompt: 'hello from browser',
          model: 'model-a',
        }),
      ])
      await expect(storage.getLatestSession({ cwd: '/workspace' }))
        .resolves.toMatchObject({ sessionId: 's1' })
    } finally {
      await db.delete()
    }
  })

  it('prepares, lists, reads, and searches browser attachments', async () => {
    const db = testDb('attachments')
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db })
      const service = await createIndexedDbAttachmentServiceFactory({ db })({
        sessionId: 's1',
        cwd: workspace.cwd(),
        currentDirectory: workspace.cwd(),
        workspace,
      })

      const prepared = await service.prepare('inspect this', [{
        type: 'file',
        name: 'note.txt',
        mimeType: 'text/plain',
        data: new TextEncoder().encode('attached alpha\nattached beta'),
      }])

      expect(prepared.text).toContain('<attachments>')
      expect(prepared.records).toHaveLength(1)
      await expect(service.list()).resolves.toHaveLength(1)
      await expect(service.readText(prepared.records[0].id, { offsetLine: 2, limitLines: 1 }))
        .resolves.toMatchObject({ content: 'attached beta', startLine: 2 })
      await expect(service.search('alpha')).resolves.toEqual([
        expect.objectContaining({ index: expect.any(Number) }),
      ])
    } finally {
      await db.delete()
    }
  })

  it('registers the browser tool surface through public runtime APIs', async () => {
    const db = testDb('runtime')
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db })
      await workspace.importTextFiles({
        '.claude/skills/example/SKILL.md': '---\nname: example\n---\nSkill body.\n',
      })
      const model: ModelAdapter = {
        async *stream() {
          yield* browserStreamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'ready' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        },
      }
      const runtime = await createClaudeCodeAgentRuntime({
        attachments: { enabled: true },
        webFetch: { enabled: true },
        adapters: {
          model,
          workspace,
          permissions: browserAutoPermission(),
          storage: createIndexedDbStorageAdapter({ db }),
          agents: createBrowserAgentProvider(),
          skills: createBrowserSkillProvider(),
          mcp: createProxyMcpAdapter(),
          lsp: createBrowserLspAdapter({ workspace }),
        },
        services: {
          createAttachmentService: createIndexedDbAttachmentServiceFactory({ db }),
          createWebFetchService: createProxyWebFetchServiceFactory(),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd(), sessionId: 'web_tools' })
      const events = await collectBrowserEvents(session.send('hello'))
      expect(events[0]).toMatchObject({
        type: 'session_init',
        tools: expect.arrayContaining([
          'Read',
          'Edit',
          'Write',
          'Glob',
          'Grep',
          'TodoWrite',
          'Agent',
          'EnterPlanMode',
          'ExitPlanMode',
          'Skill',
          'ListMcpResources',
          'ReadMcpResource',
          'LSP',
          'WebFetch',
          'ListAttachments',
          'ReadAttachment',
          'SearchAttachments',
        ]),
      })
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'ready', isError: false })
      await session.dispose()
      await runtime.dispose()
    } finally {
      await db.delete()
    }
  })
})

function testDb(name: string): ClaudeWebDatabase {
  return new ClaudeWebDatabase(`claude-web-test-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}`)
}
