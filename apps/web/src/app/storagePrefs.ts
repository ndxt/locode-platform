import {
  parseEditorTabs,
  serializeTabPaths,
  type EditorTab,
  type ModelSelection,
  type ThinkingEffortOption,
} from '@local/claude-code-agent-web-ui'

export const SIDEBAR_WIDTH_KEY = 'claude-web:layout:sidebar-width'
export const CHAT_WIDTH_KEY = 'claude-web:layout:chat-width'
export const OPEN_TABS_KEY = 'claude-web:layout:open-tabs'
export const ACTIVE_TAB_KEY = 'claude-web:layout:active-tab'
export const SUBAGENTS_ENABLED_KEY = 'claude-web:runtime:subagents-enabled'
export const THINKING_ENABLED_KEY = 'claude-web:runtime:thinking-enabled'
export const THINKING_EFFORT_KEY = 'claude-web:runtime:thinking-effort'
export const SIDEBAR_MIN_WIDTH = 220
export const SIDEBAR_MAX_WIDTH = 560
export const CHAT_MIN_WIDTH = 420
export const CHAT_MAX_WIDTH = 780
export const EDITOR_MIN_WIDTH = 420
export const ACTIVITY_RAIL_WIDTH = 64
export const RESIZE_HANDLE_TOTAL_WIDTH = 12
export const VISIBLE_TAB_LIMIT = 8

export function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  const value = Number(localStorage.getItem(key))
  return Number.isFinite(value) ? clamp(value, min, max) : fallback
}

export function clamp(value: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, value)))
}

export function persistModelSelection(selection: ModelSelection) {
  localStorage.setItem('claude-web:provider', selection.provider)
  localStorage.setItem('claude-web:model', selection.model)
}

export function readStoredSubagentsEnabled(): boolean {
  return localStorage.getItem(SUBAGENTS_ENABLED_KEY) === 'true'
}

export function persistSubagentsEnabled(enabled: boolean) {
  localStorage.setItem(SUBAGENTS_ENABLED_KEY, String(enabled))
}

export function readStoredThinkingEnabled(): boolean {
  const value = localStorage.getItem(THINKING_ENABLED_KEY)
  return value === null ? true : value === 'true'
}

export function persistThinkingEnabled(enabled: boolean) {
  localStorage.setItem(THINKING_ENABLED_KEY, String(enabled))
}

export function readStoredThinkingEffort(): ThinkingEffortOption {
  const value = localStorage.getItem(THINKING_EFFORT_KEY)
  return value === 'low' || value === 'medium' || value === 'high' ? value : 'medium'
}

export function persistThinkingEffort(effort: ThinkingEffortOption) {
  localStorage.setItem(THINKING_EFFORT_KEY, effort)
}

export function persistOpenTabs(tabs: EditorTab[], activeTabPath: string | undefined) {
  localStorage.setItem(OPEN_TABS_KEY, serializeTabPaths(tabs))
  if (activeTabPath) localStorage.setItem(ACTIVE_TAB_KEY, activeTabPath)
  else localStorage.removeItem(ACTIVE_TAB_KEY)
}

export function readStoredTabs(): EditorTab[] {
  return parseEditorTabs(localStorage.getItem(OPEN_TABS_KEY))
}

export function readStoredActivePath(): string | undefined {
  return localStorage.getItem(ACTIVE_TAB_KEY) ?? undefined
}
