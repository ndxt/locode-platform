import { describe, expect, it } from 'vitest'
import { createClaudeCodeAgentRuntime as createRootRuntime } from '../src/index.js'
import { createClaudeCodeAgentRuntime as createCoreRuntime } from '../src/core.js'
import { createClaudeCodeAgentRuntime as createBrowserRuntime } from '../src/browser.js'
import {
  createClaudeCodeAgentRuntime as createNodeRuntime,
  createNodeWorkspaceAdapter,
} from '../src/node.js'

describe('entrypoints', () => {
  it('keeps root/node entrypoints and exposes browser-safe core entrypoints', () => {
    expect(createRootRuntime).toBe(createNodeRuntime)
    expect(typeof createNodeWorkspaceAdapter).toBe('function')
    expect(typeof createCoreRuntime).toBe('function')
    expect(createBrowserRuntime).toBe(createCoreRuntime)
  })
})
