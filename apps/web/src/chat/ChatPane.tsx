import { Bug } from 'lucide-react'
import type { PermissionDecision, RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import { useEffect, useState } from 'react'
import type { AtMentionMatch, AtSuggestion } from './atSuggestions.js'
import { ChatTimeline } from './ChatTimeline.js'
import { Composer } from './Composer.js'
import { DebugEventDrawer } from './DebugEventDrawer.js'
import type { ModelOptions, ModelSelection } from './modelOptions.js'
import { providerModels } from './modelOptions.js'
import type { SlashCommandMatch, SlashCommandSuggestion } from './slashCommands.js'
import type { PermissionRequestEvent, RuntimeEventRecord, TimelineItem } from './types.js'

export function ChatPane({
  items,
  rawEvents,
  pendingPermission,
  running,
  hostStatus,
  modelOptions,
  modelSelection,
  prompt,
  attachments,
  atQuery,
  atSuggestions,
  slashQuery,
  slashSuggestions,
  canSend,
  onModelSelectionChange,
  onPromptChange,
  onAtQueryChange,
  onSelectAtSuggestion,
  onSlashQueryChange,
  onSelectSlashSuggestion,
  onAttachFiles,
  onClearAttachment,
  onSend,
  onResolvePermission,
  onOpenFile,
}: {
  items: TimelineItem[]
  rawEvents: RuntimeEventRecord[]
  pendingPermission?: PermissionRequestEvent
  running: boolean
  hostStatus: 'loading' | 'ready' | 'error'
  modelOptions: ModelOptions
  modelSelection: ModelSelection
  prompt: string
  attachments: RuntimeAttachment[]
  atQuery?: string
  atSuggestions: AtSuggestion[]
  slashQuery?: string
  slashSuggestions: SlashCommandSuggestion[]
  canSend: boolean
  onModelSelectionChange(selection: ModelSelection): void
  onPromptChange(value: string): void
  onAtQueryChange(match: AtMentionMatch | undefined): void
  onSelectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch): void
  onSlashQueryChange(match: SlashCommandMatch | undefined): void
  onSelectSlashSuggestion(suggestion: SlashCommandSuggestion, match: SlashCommandMatch): void
  onAttachFiles(files: FileList | null): void
  onClearAttachment(index: number): void
  onSend(): void
  onResolvePermission(decision: PermissionDecision): void
  onOpenFile(path: string): void
}) {
  const [debugOpen, setDebugOpen] = useState(false)
  return (
    <aside className="chat-pane">
      <div className="chat-header">
        <div>
          <strong>Conversation</strong>
          <span>{hostStatus === 'ready' ? `${rawEvents.length} events` : hostStatus}</span>
        </div>
        <ModelSelector
          disabled={running || hostStatus === 'loading'}
          options={modelOptions}
          selection={modelSelection}
          onApply={onModelSelectionChange}
        />
        <button className="icon-button" onClick={() => setDebugOpen(true)} title="Show raw events">
          <Bug size={16} />
        </button>
      </div>
      <ChatTimeline
        items={items}
        running={running}
        pendingPermission={pendingPermission}
        onResolvePermission={onResolvePermission}
        onOpenFile={onOpenFile}
      />
      <Composer
        prompt={prompt}
        attachments={attachments}
        atQuery={atQuery}
        atSuggestions={atSuggestions}
        slashQuery={slashQuery}
        slashSuggestions={slashSuggestions}
        running={running}
        canSend={canSend}
        onPromptChange={onPromptChange}
        onAtQueryChange={onAtQueryChange}
        onSelectAtSuggestion={onSelectAtSuggestion}
        onSlashQueryChange={onSlashQueryChange}
        onSelectSlashSuggestion={onSelectSlashSuggestion}
        onAttachFiles={onAttachFiles}
        onClearAttachment={onClearAttachment}
        onSend={onSend}
      />
      <DebugEventDrawer events={rawEvents} open={debugOpen} onClose={() => setDebugOpen(false)} />
    </aside>
  )
}

function ModelSelector({
  options,
  selection,
  disabled,
  onApply,
}: {
  options: ModelOptions
  selection: ModelSelection
  disabled: boolean
  onApply(selection: ModelSelection): void
}) {
  const [draft, setDraft] = useState(selection)
  const models = providerModels(options, draft.provider)
  const changed = draft.provider.trim() !== selection.provider || draft.model.trim() !== selection.model

  useEffect(() => {
    setDraft(selection)
  }, [selection.provider, selection.model])

  return (
    <div className="model-selector">
      <select
        disabled={disabled}
        value={draft.provider}
        onChange={event => setDraft({ provider: event.target.value, model: providerModels(options, event.target.value)[0] ?? draft.model })}
        title="Provider"
      >
        {options.providers.map(provider => (
          <option key={provider.provider} value={provider.provider}>{provider.provider}</option>
        ))}
        {!options.providers.some(provider => provider.provider === draft.provider) && (
          <option value={draft.provider}>{draft.provider}</option>
        )}
      </select>
      <input
        disabled={disabled}
        list="model-options"
        value={draft.model}
        onChange={event => setDraft({ ...draft, model: event.target.value })}
        onKeyDown={event => {
          if (event.key === 'Enter' && changed && draft.provider.trim() && draft.model.trim()) {
            onApply({ provider: draft.provider.trim(), model: draft.model.trim() })
          }
        }}
        placeholder="model"
        title="Model"
      />
      <datalist id="model-options">
        {models.map(model => <option key={model} value={model} />)}
      </datalist>
      <button
        className="secondary-button"
        disabled={disabled || !changed || !draft.provider.trim() || !draft.model.trim()}
        onClick={() => onApply({ provider: draft.provider.trim(), model: draft.model.trim() })}
      >
        Apply
      </button>
    </div>
  )
}
