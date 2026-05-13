import { fileNameFromPath } from './fileMeta.js'

export interface EditorTab {
  path: string
  name: string
}

export function createEditorTab(path: string): EditorTab {
  return { path, name: fileNameFromPath(path) }
}

export function upsertEditorTab(tabs: EditorTab[], path: string): EditorTab[] {
  if (tabs.some(tab => tab.path === path)) return tabs
  return [...tabs, createEditorTab(path)]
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
  return JSON.stringify(tabs.map(tab => tab.path))
}

export function parseTabPaths(value: string | null): string[] {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : []
  } catch {
    return []
  }
}
