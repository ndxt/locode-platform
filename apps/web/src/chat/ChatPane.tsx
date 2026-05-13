import { Bug, Eraser } from 'lucide-react'
import type { PermissionDecision, RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import { useEffect, useRef, useState } from 'react'
import type { AtMentionMatch, AtSuggestion } from './atSuggestions.js'
import { ChatTimeline } from './ChatTimeline.js'
import type { CommandMatch, CommandSuggestion } from './commands/commandTypes.js'
import { Composer } from './Composer.js'
import { DebugEventDrawer } from './DebugEventDrawer.js'
import type { ModelOptions, ModelSelection } from './modelOptions.js'
import type { PermissionRequestEvent, RuntimeEventRecord, TimelineItem } from './types.js'

export function ChatPane({
  items,
  rawEvents,
  pendingPermission,
  running,
  runStartedAt,
  hostStatus,
  modelOptions,
  modelSelection,
  modelSelectorFocusToken,
  prompt,
  attachments,
  atQuery,
  atSuggestions,
  commandQuery,
  commandSuggestions,
  commandArgumentHint,
  commandCompletion,
  commandPaletteTitle,
  statusItems,
  canSend,
  canClearSessionHistory,
  onModelSelectionChange,
  onClearSessionHistory,
  onPromptChange,
  onAtQueryChange,
  onSelectAtSuggestion,
  onCommandQueryChange,
  onSelectCommandSuggestion,
  onCompleteCommand,
  onAttachFiles,
  onClearAttachment,
  onSend,
  onStop,
  onResolvePermission,
  onOpenFile,
}: {
  items: TimelineItem[]
  rawEvents: RuntimeEventRecord[]
  pendingPermission?: PermissionRequestEvent
  running: boolean
  runStartedAt?: number
  hostStatus: 'loading' | 'ready' | 'error'
  modelOptions: ModelOptions
  modelSelection: ModelSelection
  modelSelectorFocusToken: number
  prompt: string
  attachments: RuntimeAttachment[]
  atQuery?: string
  atSuggestions: AtSuggestion[]
  commandQuery?: string
  commandSuggestions: CommandSuggestion[]
  commandArgumentHint?: string
  commandCompletion?: string
  commandPaletteTitle?: string
  statusItems: string[]
  canSend: boolean
  canClearSessionHistory: boolean
  onModelSelectionChange(selection: ModelSelection): void
  onClearSessionHistory(): void
  onPromptChange(value: string): void
  onAtQueryChange(match: AtMentionMatch | undefined): void
  onSelectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch): void
  onCommandQueryChange(match: CommandMatch | undefined): void
  onSelectCommandSuggestion(suggestion: CommandSuggestion, match: CommandMatch): void
  onCompleteCommand(): void
  onAttachFiles(files: FileList | File[] | null, source?: 'uploaded' | 'pasted'): void
  onClearAttachment(index: number): void
  onSend(): void
  onStop(): void
  onResolvePermission(decision: PermissionDecision, options?: { allowAll?: boolean }): void
  onOpenFile(path: string): void
}) {
  const [debugOpen, setDebugOpen] = useState(false)
  return (
    <aside className="chat-pane">
      <div className="chat-header">
        <div className="chat-title-row">
          <div>
            <strong>Conversation</strong>
          </div>
          <div className="chat-header-actions">
            <button
              className="icon-button subtle-button danger-icon-button"
              disabled={!canClearSessionHistory}
              onClick={onClearSessionHistory}
              title="Clear current session history"
            >
              <Eraser size={15} />
            </button>
            <button className="icon-button subtle-button" onClick={() => setDebugOpen(true)} title="Show raw events">
              <Bug size={16} />
            </button>
          </div>
        </div>
        <div className="chat-model-row">
          <ModelSelector
            disabled={running || hostStatus === 'loading'}
            options={modelOptions}
            selection={modelSelection}
            focusToken={modelSelectorFocusToken}
            onApply={onModelSelectionChange}
          />
          <span>{hostStatus === 'ready' ? `${rawEvents.length} events` : hostStatus}</span>
        </div>
      </div>
      <ChatTimeline
        items={items}
        running={running}
        runStartedAt={runStartedAt}
        pendingPermission={pendingPermission}
        onResolvePermission={onResolvePermission}
        onOpenFile={onOpenFile}
      />
      <Composer
        prompt={prompt}
        attachments={attachments}
        atQuery={atQuery}
        atSuggestions={atSuggestions}
        commandQuery={commandQuery}
        commandSuggestions={commandSuggestions}
        commandArgumentHint={commandArgumentHint}
        commandCompletion={commandCompletion}
        commandPaletteTitle={commandPaletteTitle}
        statusItems={statusItems}
        running={running}
        canSend={canSend}
        onPromptChange={onPromptChange}
        onAtQueryChange={onAtQueryChange}
        onSelectAtSuggestion={onSelectAtSuggestion}
        onCommandQueryChange={onCommandQueryChange}
        onSelectCommandSuggestion={onSelectCommandSuggestion}
        onCompleteCommand={onCompleteCommand}
        onAttachFiles={onAttachFiles}
        onClearAttachment={onClearAttachment}
        onSend={onSend}
        onStop={onStop}
      />
      <DebugEventDrawer events={rawEvents} open={debugOpen} onClose={() => setDebugOpen(false)} />
    </aside>
  )
}

function ModelSelector({
  options,
  selection,
  focusToken,
  disabled,
  onApply,
}: {
  options: ModelOptions
  selection: ModelSelection
  focusToken: number
  disabled: boolean
  onApply(selection: ModelSelection): void
}) {
  const selectRef = useRef<HTMLSelectElement | null>(null)
  const value = modelSelectionKey(selection)
  const hasCurrentOption = options.providers.some(provider =>
    provider.provider === selection.provider && provider.models.includes(selection.model),
  )

  useEffect(() => {
    if (focusToken > 0 && !disabled) selectRef.current?.focus()
  }, [disabled, focusToken])

  return (
    <div className="model-selector">
      <select
        ref={selectRef}
        disabled={disabled}
        value={value}
        onChange={event => onApply(modelSelectionFromKey(event.target.value))}
        title="Model"
      >
        {!hasCurrentOption && (
          <optgroup label="Current">
            <option value={value}>{selection.provider}/{selection.model}</option>
          </optgroup>
        )}
        {options.providers.map(provider => (
          <optgroup key={provider.provider} label={provider.provider}>
            {provider.models.map(model => (
              <option key={modelSelectionKey({ provider: provider.provider, model })} value={modelSelectionKey({ provider: provider.provider, model })}>
                {model}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  )
}

function modelSelectionKey(selection: ModelSelection): string {
  return `${selection.provider}\u0000${selection.model}`
}

function modelSelectionFromKey(value: string): ModelSelection {
  const [provider = '', model = ''] = value.split('\u0000')
  return { provider, model }
}
