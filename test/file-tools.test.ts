import { describe, expect, it } from 'vitest'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createReadTool } from '../packages/core/src/tools/file/createReadTool.js'
import { createEditTool } from '../packages/core/src/tools/file/createEditTool.js'
import { createWriteTool } from '../packages/core/src/tools/file/createWriteTool.js'
import { askPermission, autoPermission, createTempWorkspace, createTestContainer, runTool } from './helpers.js'

describe('file tools', () => {
  it('reads offset and limit with line-numbered output', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'one\ntwo\nthree\n' })
    try {
      const container = createTestContainer({ cwd: workspace.cwd })
      const { events, result } = await runTool(
        createReadTool(),
        { file_path: 'a.txt', offset: 2, limit: 1 },
        container,
      )
      expect(result.content).toContain('2\ttwo')
      expect(events[0]).toMatchObject({
        type: 'file_read',
        startLine: 2,
        numLines: 1,
      })
      const fullPath = await container.adapters.workspace.resolvePath('a.txt', workspace.cwd)
      expect(container.fileState.get(fullPath)).toMatchObject({
        offset: 2,
        limit: 1,
        isPartialView: true,
      })
    } finally {
      await workspace.cleanup()
    }
  })

  it('rejects edit after only a partial read', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'one\ntwo\nthree\n' })
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() })
      await runTool(createReadTool(), { file_path: 'a.txt', offset: 2, limit: 1 }, container)

      const { result } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'two', new_string: 'TWO' },
        container,
      )

      expect(result.isError).toBe(true)
      expect(result.content).toContain('has not been read')
      await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe('one\ntwo\nthree\n')
    } finally {
      await workspace.cleanup()
    }
  })

  it('rejects edit before read and missing or ambiguous old_string', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'same\nsame\n' })
    try {
      const container = createTestContainer({ cwd: workspace.cwd })
      const edit = createEditTool()

      const notRead = await runTool(
        edit,
        { file_path: 'a.txt', old_string: 'same', new_string: 'next' },
        container,
      )
      expect(notRead.result.isError).toBe(true)
      expect(notRead.result.content).toContain('has not been read')

      await runTool(createReadTool(), { file_path: 'a.txt' }, container)
      const missing = await runTool(
        edit,
        { file_path: 'a.txt', old_string: 'absent', new_string: 'next' },
        container,
      )
      expect(missing.result.isError).toBe(true)
      expect(missing.result.content).toContain('not found')

      const ambiguous = await runTool(
        edit,
        { file_path: 'a.txt', old_string: 'same', new_string: 'next' },
        container,
      )
      expect(ambiguous.result.isError).toBe(true)
      expect(ambiguous.result.content).toContain('Found 2 matches')
    } finally {
      await workspace.cleanup()
    }
  })

  it('supports replace_all edit and emits preview, permission, and applied events', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'same\nsame\n' })
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() })
      await runTool(createReadTool(), { file_path: 'a.txt' }, container)
      const { events, result } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'same', new_string: 'next', replace_all: true },
        container,
      )

      expect(result.isError).toBeUndefined()
      expect(events.map(event => event.type)).toEqual([
        'file_edit_preview',
        'permission_request',
        'permission_resolved',
        'file_edit_applied',
      ])
      await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe('next\nnext\n')
    } finally {
      await workspace.cleanup()
    }
  })

  it('denies edits through event-driven permission resolution', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'old\n' })
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: askPermission() })
      await runTool(createReadTool(), { file_path: 'a.txt' }, container)
      const { events, result } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'old', new_string: 'new' },
        container,
        async event => {
          if (event.type === 'permission_request') {
            await container.permissionChannel.resolve(event.requestId, {
              behavior: 'deny',
              message: 'no',
            })
          }
        },
      )

      expect(events.some(event => event.type === 'permission_request')).toBe(true)
      expect(result.isError).toBe(true)
      expect(result.content).toBe('no')
      await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe('old\n')
    } finally {
      await workspace.cleanup()
    }
  })

  it('rejects stale edit commits', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'old\n' })
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() })
      await runTool(createReadTool(), { file_path: 'a.txt' }, container)
      await new Promise(resolve => setTimeout(resolve, 30))
      await writeFile(path.join(workspace.cwd, 'a.txt'), 'changed\n', 'utf8')
      const { result } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'old', new_string: 'new' },
        container,
      )
      expect(result.isError).toBe(true)
      expect(result.content).toContain('modified since read')
    } finally {
      await workspace.cleanup()
    }
  })

  it('creates files and requires read before overwriting existing files', async () => {
    const workspace = await createTempWorkspace({ 'existing.txt': 'before' })
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() })
      const write = createWriteTool()
      const created = await runTool(
        write,
        { file_path: 'new.txt', content: 'new content' },
        container,
      )
      expect(created.result.isError).toBeUndefined()
      await expect(readFile(path.join(workspace.cwd, 'new.txt'), 'utf8')).resolves.toBe('new content')

      const overwriteWithoutRead = await runTool(
        write,
        { file_path: 'existing.txt', content: 'after' },
        container,
      )
      expect(overwriteWithoutRead.result.isError).toBe(true)
      expect(overwriteWithoutRead.result.content).toContain('has not been read')

      await runTool(createReadTool(), { file_path: 'existing.txt' }, container)
      const overwritten = await runTool(
        write,
        { file_path: 'existing.txt', content: 'after' },
        container,
      )
      expect(overwritten.result.isError).toBeUndefined()
      await expect(readFile(path.join(workspace.cwd, 'existing.txt'), 'utf8')).resolves.toBe('after')
    } finally {
      await workspace.cleanup()
    }
  })

  it('rejects overwriting an existing file after only a partial read', async () => {
    const workspace = await createTempWorkspace({ 'existing.txt': 'one\ntwo\nthree\n' })
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() })
      await runTool(createReadTool(), { file_path: 'existing.txt', offset: 1, limit: 1 }, container)

      const { result } = await runTool(
        createWriteTool(),
        { file_path: 'existing.txt', content: 'after' },
        container,
      )

      expect(result.isError).toBe(true)
      expect(result.content).toContain('partially read')
      await expect(readFile(path.join(workspace.cwd, 'existing.txt'), 'utf8')).resolves.toBe('one\ntwo\nthree\n')
    } finally {
      await workspace.cleanup()
    }
  })
})
