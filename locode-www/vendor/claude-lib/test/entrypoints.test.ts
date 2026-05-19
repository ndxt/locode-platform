import { describe, expect, it } from 'vitest'
import { createClaudeCodeAgentRuntime as createRootRuntime } from '../packages/node/src/index.js'
import { createClaudeCodeAgentRuntime as createCoreRuntime } from '../packages/core/src/core.js'
import { createClaudeCodeAgentRuntime as createBrowserRuntime } from '../packages/node/src/browser.js'
import {
  createModelAdapter,
  createClaudeCodeAgentRuntime as createNodeRuntime,
  createNodeWorkspaceAdapter,
} from '../packages/node/src/node.js'

describe('entrypoints', () => {
  it('keeps root/node entrypoints and exposes browser-safe core entrypoints', () => {
    expect(createRootRuntime).toBe(createNodeRuntime)
    expect(typeof createNodeWorkspaceAdapter).toBe('function')
    expect(typeof createModelAdapter).toBe('function')
    expect(typeof createCoreRuntime).toBe('function')
    expect(typeof createBrowserRuntime).toBe('function')
  })
})
