import type { EditorTab } from '@local/claude-code-agent-web-ui'

export function partitionVisibleTabs(
  tabs: EditorTab[],
  activePath: string | undefined,
  limit: number,
): { visibleTabs: EditorTab[]; overflowTabs: EditorTab[] } {
  if (tabs.length <= limit) return { visibleTabs: tabs, overflowTabs: [] }
  const activeTab = tabs.find(tab => tab.path === activePath)
  const visible = activeTab && tabs.findIndex(tab => tab.path === activeTab.path) >= limit - 1
    ? [...tabs.slice(0, Math.max(0, limit - 2)), activeTab]
    : tabs.slice(0, limit - 1)
  const visiblePaths = new Set(visible.map(tab => tab.path))
  return {
    visibleTabs: visible,
    overflowTabs: tabs.filter(tab => !visiblePaths.has(tab.path)),
  }
}

export function buildComposerStatusItems({
  provider,
  model,
  running,
  attachmentCount,
  context,
  commandHint,
}: {
  provider: string
  model: string
  running: boolean
  attachmentCount: number
  context?: { inputTokensEstimate: number; maxInputTokens?: number; compactAt?: number; status: string }
  commandHint?: string
}): string[] {
  const items = [
    running ? 'running' : 'idle',
    `${provider}/${model}`,
    attachmentCount > 0 ? `${attachmentCount} attachments` : '@ files',
    '/ commands',
    'Ctrl/Cmd+Enter',
  ]
  if (context?.maxInputTokens) {
    const threshold = context.compactAt ?? context.maxInputTokens
    const remaining = Math.max(0, threshold - context.inputTokensEstimate)
    items.splice(2, 0, `context ${Math.round((context.inputTokensEstimate / context.maxInputTokens) * 100)}% · ${remaining.toLocaleString()} left`)
  } else if (context) {
    items.splice(2, 0, `context ${context.status}`)
  }
  if (commandHint) items.unshift(commandHint)
  return items
}
