import { describe, expect, it } from 'vitest'
import { isSameWorkspacePath } from '../src/adapters/workspace.js'

describe('Node workspace adapter', () => {
  it('compares paths case-insensitively on Windows only', () => {
    expect(isSameWorkspacePath('Plan.md', 'plan.md', 'win32')).toBe(true)
    expect(isSameWorkspacePath('Plan.md', 'plan.md', 'linux')).toBe(false)
  })
})
