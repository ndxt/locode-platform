import { describe, expect, it } from 'vitest'
import { shouldOpenRuntimeEventFile } from '../apps/web/src/WebAppShell.js'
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
})
