import { fileNameFromPath } from './fileMeta.js'

export interface EditorTab {
  path: string
  name: string
  pinned: boolean
}

export function createEditorTab(path: string, options: { pinned?: boolean } = {}): EditorTab {
  return { path, name: fileNameFromPath(path), pinned: options.pinned ?? false }
}

export function upsertEditorTab(tabs: EditorTab[], path: string, options: { pinned?: boolean } = {}): EditorTab[] {
  const pinned = options.pinned ?? false
  const existing = tabs.find(tab => tab.path === path)
  if (existing) {
    return tabs.map(tab => tab.path === path ? { ...tab, pinned: tab.pinned || pinned } : tab)
  }
  const nextTab = createEditorTab(path, { pinned })
  return pinned ? [...tabs, nextTab] : [...tabs.filter(tab => tab.pinned), nextTab]
}

export function pinEditorTab(tabs: EditorTab[], path: string): EditorTab[] {
  return tabs.map(tab => tab.path === path ? { ...tab, pinned: true } : tab)
}

export function nextActivePathAfterClose(
  tabs: EditorTab[],
  closedPath: string,
  activePath: string | undefined,
): string | undefined {
  const index = tabs.findIndex(tab => tab.path === closedPath)
  const remaining = tabs.filter(tab => tab.path !== closedPath)
  if (activePath !== closedPath) return activePath
  return remaining[Math.min(index, remaining.length - 1)]?.path
}

export function serializeTabPaths(tabs: EditorTab[]): string {
  return JSON.stringify(tabs.map(tab => ({ path: tab.path, pinned: tab.pinned })))
}

export function parseTabPaths(value: string | null): string[] {
  return parseEditorTabs(value).map(tab => tab.path)
}

export function parseEditorTabs(value: string | null): EditorTab[] {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap(item => {
      if (typeof item === 'string' && item.trim().length > 0) {
        return [createEditorTab(item, { pinned: true })]
      }
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as { path?: unknown }).path === 'string' &&
        (item as { path: string }).path.trim().length > 0
      ) {
        const tab = item as { path: string; pinned?: unknown }
        return [createEditorTab(tab.path, { pinned: tab.pinned === true })]
      }
      return []
    })
  } catch {
    return []
  }
}
