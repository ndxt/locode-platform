import { describe, expect, it } from 'vitest'
import { runtimeFileChangeEvents, shouldOpenRuntimeEventFile } from '../apps/web/src/WebAppShell.js'
import type { AgentStreamEvent } from '../packages/core/src/browser.js'

describe('web app runtime event handling', () => {
  it('does not open files for Read events', () => {
    expect(shouldOpenRuntimeEventFile({
      type: 'file_read',
      toolUseId: 'read_1',
      filePath: '/workspace/src/example.ts',
      startLine: 1,
      numLines: 20,
      totalLines: 20,
    } satisfies AgentStreamEvent)).toBe(false)
  })

  it('still opens files after write events', () => {
    expect(shouldOpenRuntimeEventFile({
      type: 'file_write_applied',
      toolUseId: 'write_1',
      filePath: '/workspace/src/example.ts',
      mode: 'update',
      structuredPatch: [],
    } satisfies AgentStreamEvent)).toBe(true)
  })

  it('refreshes but does not auto-open files changed inside subagents', () => {
    const event = {
      type: 'subagent_event',
      agentId: 'agent_1',
      event: {
        type: 'file_write_applied',
        toolUseId: 'write_1',
        filePath: '/workspace/src/generated.ts',
        mode: 'create',
        structuredPatch: [],
      },
    } satisfies AgentStreamEvent

    expect(shouldOpenRuntimeEventFile(event)).toBe(false)
    expect(runtimeFileChangeEvents(event)).toEqual([event.event])
  })

  it('refreshes directories created inside subagents without opening files', () => {
    const event = {
      type: 'subagent_event',
      agentId: 'agent_1',
      event: {
        type: 'directory_create_applied',
        toolUseId: 'mkdir_1',
        path: '/workspace/generated',
        recursive: true,
      },
    } satisfies AgentStreamEvent

    expect(shouldOpenRuntimeEventFile(event)).toBe(false)
    expect(runtimeFileChangeEvents(event)).toEqual([event.event])
  })
})
