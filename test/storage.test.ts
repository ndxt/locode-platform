import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createLocalStorageAdapter } from '../packages/node/src/adapters/storage.js'
import type { RuntimeMessage } from '../packages/core/src/protocol/events.js'
import { createTempWorkspace } from './helpers.js'

describe('createLocalStorageAdapter', () => {
  it('writes and overwrites transcript snapshots without duplicating messages', async () => {
    const workspace = await createTempWorkspace()
    try {
      const rootDir = path.join(workspace.cwd, '.agent-runtime', 'sessions')
      const storage = createLocalStorageAdapter({ rootDir })
      const first: RuntimeMessage[] = [
        { id: 'u1', role: 'user', content: 'first prompt' },
      ]
      const second: RuntimeMessage[] = [
        ...first,
        { id: 'a1', role: 'assistant', content: 'first response' },
      ]

      await storage.writeTranscript('session_one', first, {
        cwd: workspace.cwd,
        provider: 'test-provider',
        model: 'test-model',
      })
      await storage.writeTranscript('session_one', second, {
        cwd: workspace.cwd,
        provider: 'test-provider',
        model: 'test-model',
      })

      await expect(storage.readTranscript('session_one')).resolves.toEqual(second)
      const index = JSON.parse(await readFile(path.join(rootDir, 'index.json'), 'utf8')) as {
        sessions: Array<{ sessionId: string; messageCount: number }>
      }
      expect(index.sessions).toHaveLength(1)
      expect(index.sessions[0]).toMatchObject({
        sessionId: 'session_one',
        messageCount: 2,
      })
      const jsonl = await readFile(path.join(rootDir, 'jsonl', 'session_one.jsonl'), 'utf8')
      const records = jsonl.trim().split(/\r?\n/).map(line => JSON.parse(line))
      expect(records.map(record => record.type)).toEqual(['snapshot', 'message'])
      expect(records[1].message).toMatchObject({ id: 'a1', role: 'assistant' })
    } finally {
      await workspace.cleanup()
    }
  })

  it('scopes latest session by cwd and lists sessions by updated time descending', async () => {
    const workspace = await createTempWorkspace()
    try {
      const rootDir = path.join(workspace.cwd, '.agent-runtime', 'sessions')
      const storage = createLocalStorageAdapter({ rootDir })
      const otherCwd = path.join(workspace.cwd, 'other')

      await storage.writeTranscript('session_old', message('old'), { cwd: workspace.cwd })
      await delay(5)
      await storage.writeTranscript('session_other', message('other'), { cwd: otherCwd })
      await delay(5)
      await storage.writeTranscript('session_new', message('new'), { cwd: workspace.cwd })

      await expect(storage.getLatestSession({ cwd: workspace.cwd })).resolves.toMatchObject({
        sessionId: 'session_new',
      })
      await expect(storage.getLatestSession({ cwd: otherCwd })).resolves.toMatchObject({
        sessionId: 'session_other',
      })

      const sessions = await storage.listSessions({ cwd: workspace.cwd })
      expect(sessions.map(session => session.sessionId)).toEqual(['session_new', 'session_old'])
    } finally {
      await workspace.cleanup()
    }
  })
})

function message(content: string): RuntimeMessage[] {
  return [{ id: `u_${content}`, role: 'user', content }]
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
