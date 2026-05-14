import { describe, expect, it } from 'vitest'
import {
  createEditorTab,
  nextActivePathAfterClose,
  parseEditorTabs,
  serializeTabPaths,
  upsertEditorTab,
} from '../apps/web/src/workspace/editorTabs.js'
import { fileBadge, fileLanguage, fileNameFromPath } from '../apps/web/src/workspace/fileMeta.js'

describe('web editor tabs', () => {
  it('creates, upserts, serializes, and parses tabs', () => {
    const first = createEditorTab('/workspace/src/app.ts')
    expect(first).toEqual({ path: '/workspace/src/app.ts', name: 'app.ts', pinned: false })
    const tabs = upsertEditorTab(upsertEditorTab([], first.path), first.path)
    expect(tabs).toEqual([first])
    expect(parseEditorTabs(serializeTabPaths(tabs))).toEqual([first])
  })

  it('chooses the next active tab when closing', () => {
    const tabs = [
      createEditorTab('/workspace/a.ts'),
      createEditorTab('/workspace/b.ts'),
      createEditorTab('/workspace/c.ts'),
    ]
    expect(nextActivePathAfterClose(tabs, '/workspace/b.ts', '/workspace/b.ts')).toBe('/workspace/c.ts')
    expect(nextActivePathAfterClose(tabs, '/workspace/c.ts', '/workspace/c.ts')).toBe('/workspace/b.ts')
    expect(nextActivePathAfterClose(tabs, '/workspace/a.ts', '/workspace/c.ts')).toBe('/workspace/c.ts')
  })
})

describe('web file metadata', () => {
  it('maps paths to display metadata', () => {
    expect(fileNameFromPath('/workspace/src/app.ts')).toBe('app.ts')
    expect(fileLanguage('/workspace/src/app.ts')).toBe('TypeScript')
    expect(fileLanguage('/workspace/README.md')).toBe('Markdown')
    expect(fileBadge('/workspace/src/App.tsx')).toBe('TS')
    expect(fileBadge('/workspace/unknown.bin')).toBe('TXT')
  })
})
