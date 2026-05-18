import { Bug, Check, ChevronDown, Eraser, History, Plus, Trash2 } from 'lucide-react'
import type { PermissionDecision, RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import { type CSSProperties, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import type { AtMentionMatch, AtSuggestion } from './atSuggestions.js'
import { ChatTimeline } from './ChatTimeline.js'
import type { CommandMatch, CommandSuggestion } from './commands/commandTypes.js'
import { Composer } from './Composer.js'
import { DebugEventDrawer } from './DebugEventDrawer.js'
import type { ModelOptions, ModelSelection } from './modelOptions.js'
import type { PermissionRequestEvent, RuntimeEventRecord, TimelineItem } from './types.js'
import type { ThinkingEffortOption, WebUiEventBus } from '../protocol.js'

export interface ChatSnapshot {
  items: TimelineItem[]
  rawEvents: RuntimeEventRecord[]
  pendingPermission?: PermissionRequestEvent
  running: boolean
  runStartedAt?: number
  runElapsedOffsetMs?: number
  hostStatus: 'loading' | 'ready' | 'error'
  modelOptions: ModelOptions
  modelSelection: ModelSelection
  modelSelectorFocusToken: number
  subagentsEnabled: boolean
  thinkingEnabled: boolean
  thinkingEffort: ThinkingEffortOption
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
  contextUsage?: ChatContextUsage
  canSend: boolean
  canClearSessionHistory: boolean
  currentSessionId?: string
  currentSessionTitle: string
  sessions: ChatSessionSummary[]
  canManageSessions: boolean
}

export interface ChatContextUsage {
  status: string
  messageCount: number
  inputTokensEstimate: number
  maxInputTokens?: number
  warnAt?: number
  compactAt?: number
  blockAt?: number
  mode: string
}

export interface ChatSessionSummary {
  sessionId: string
  title: string
  updatedAt: string
  messageCount: number
  active: boolean
}

export function ChatPanel({ snapshot, bus }: { snapshot: ChatSnapshot; bus: WebUiEventBus }) {
  return (
    <ChatPanelView
      {...snapshot}
      onModelSelectionChange={selection => bus.publish({ type: 'chat.model.select', selection })}
      onSubagentsEnabledChange={enabled => bus.publish({ type: 'chat.subagents.toggle', enabled })}
      onThinkingEnabledChange={enabled => bus.publish({ type: 'chat.thinking.toggle', enabled })}
      onThinkingEffortChange={effort => bus.publish({ type: 'chat.thinkingEffort.select', effort })}
      onClearSessionHistory={() => bus.publish({ type: 'chat.clearSessionHistory' })}
      onNewSession={() => bus.publish({ type: 'chat.session.new' })}
      onSelectSession={sessionId => bus.publish({ type: 'chat.session.select', sessionId })}
      onRenameSession={(sessionId, title) => bus.publish({ type: 'chat.session.rename', sessionId, title })}
      onDeleteSession={sessionId => bus.publish({ type: 'chat.session.delete', sessionId })}
      onPromptChange={value => bus.publish({ type: 'chat.prompt.change', value })}
      onAtQueryChange={match => bus.publish({ type: 'chat.atQuery.change', match })}
      onSelectAtSuggestion={(suggestion, match) => bus.publish({ type: 'chat.atSuggestion.select', suggestion, match })}
      onCommandQueryChange={match => bus.publish({ type: 'chat.commandQuery.change', match })}
      onSelectCommandSuggestion={(suggestion, match) => bus.publish({ type: 'chat.commandSuggestion.select', suggestion, match })}
      onCompleteCommand={() => bus.publish({ type: 'chat.command.complete' })}
      onAttachFiles={(files, source) => bus.publish({ type: 'chat.attachFiles', files, source })}
      onClearAttachment={index => bus.publish({ type: 'chat.attachment.clear', index })}
      onSend={() => bus.publish({ type: 'chat.send' })}
      onStop={() => bus.publish({ type: 'chat.stop' })}
      onResolvePermission={(decision, options) => bus.publish({ type: 'permission.resolve', decision, options })}
      onOpenFile={path => bus.publish({ type: 'file.open', path, options: { revealInFileTree: true } })}
    />
  )
}

export function ChatPanelView({
  items,
  rawEvents,
  pendingPermission,
  running,
  runStartedAt,
  runElapsedOffsetMs,
  hostStatus,
  modelOptions,
  modelSelection,
  modelSelectorFocusToken,
  subagentsEnabled,
  thinkingEnabled,
  thinkingEffort,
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
  contextUsage,
  canSend,
  canClearSessionHistory,
  currentSessionId,
  currentSessionTitle,
  sessions,
  canManageSessions,
  onModelSelectionChange,
  onSubagentsEnabledChange,
  onThinkingEnabledChange,
  onThinkingEffortChange,
  onClearSessionHistory,
  onNewSession,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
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
}: ChatSnapshot & {
  onModelSelectionChange(selection: ModelSelection): void
  onSubagentsEnabledChange(enabled: boolean): void
  onThinkingEnabledChange(enabled: boolean): void
  onThinkingEffortChange(effort: ThinkingEffortOption): void
  onClearSessionHistory(): void
  onNewSession(): void
  onSelectSession(sessionId: string): void
  onRenameSession(sessionId: string, title: string): void
  onDeleteSession(sessionId: string): void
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
  const [historyOpen, setHistoryOpen] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(currentSessionTitle)
  const historyRef = useRef<HTMLDivElement | null>(null)
  const skipNextTitleCommitRef = useRef(false)

  useEffect(() => {
    if (!editingTitle) setTitleDraft(currentSessionTitle)
  }, [currentSessionTitle, editingTitle])

  useEffect(() => {
    if (!historyOpen) return

    function handlePointerDown(event: MouseEvent) {
      if (!historyRef.current?.contains(event.target as Node)) setHistoryOpen(false)
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') setHistoryOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [historyOpen])

  function beginTitleEdit() {
    if (!canManageSessions || !currentSessionId) return
    setTitleDraft(currentSessionTitle)
    setEditingTitle(true)
  }

  function commitTitleEdit() {
    if (!editingTitle) return
    if (skipNextTitleCommitRef.current) {
      skipNextTitleCommitRef.current = false
      setTitleDraft(currentSessionTitle)
      return
    }
    const nextTitle = titleDraft.trim()
    setEditingTitle(false)
    if (!currentSessionId || !nextTitle || nextTitle === currentSessionTitle) {
      setTitleDraft(currentSessionTitle)
      return
    }
    onRenameSession(currentSessionId, nextTitle)
  }

  function cancelTitleEdit() {
    skipNextTitleCommitRef.current = true
    setTitleDraft(currentSessionTitle)
    setEditingTitle(false)
    window.setTimeout(() => {
      skipNextTitleCommitRef.current = false
    }, 0)
  }

  return (
    <aside className="chat-pane">
      <div className="chat-header">
        <div className="chat-title-row">
          <div className="chat-session-title">
            {editingTitle ? (
              <input
                value={titleDraft}
                autoFocus
                aria-label="Session title"
                onChange={event => setTitleDraft(event.target.value)}
                onBlur={commitTitleEdit}
                onKeyDown={event => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    commitTitleEdit()
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    cancelTitleEdit()
                  }
                }}
              />
            ) : (
              <strong
                tabIndex={canManageSessions && currentSessionId ? 0 : undefined}
                title={canManageSessions ? 'Double-click to rename session' : currentSessionTitle}
                onDoubleClick={beginTitleEdit}
                onKeyDown={event => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  beginTitleEdit()
                }}
              >
                {currentSessionTitle}
              </strong>
            )}
          </div>
          <div className="chat-header-actions">
            <button
              className="icon-button subtle-button"
              disabled={!canManageSessions}
              onClick={onNewSession}
              title="New session"
            >
              <Plus size={16} />
            </button>
            <div className="chat-history-menu" ref={historyRef}>
              <button
                className="icon-button subtle-button"
                onClick={() => setHistoryOpen(open => !open)}
                title="Session history"
                aria-haspopup="menu"
                aria-expanded={historyOpen}
              >
                <History size={16} />
              </button>
              {historyOpen && (
                <div className="chat-history-dropdown" role="menu" aria-label="Session history">
                  {sessions.length === 0 ? (
                    <div className="chat-history-empty">No saved sessions</div>
                  ) : sessions.map(session => (
                    <div
                      key={session.sessionId}
                      className={session.active ? 'chat-history-item active' : 'chat-history-item'}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        disabled={!canManageSessions || session.active}
                        onClick={() => {
                          setHistoryOpen(false)
                          onSelectSession(session.sessionId)
                        }}
                      >
                        <span className="chat-history-title">{session.title}</span>
                        <span className="chat-history-meta">
                          {formatSessionTimestamp(session.updatedAt)} · {session.messageCount} messages
                        </span>
                      </button>
                      <button
                        type="button"
                        className="chat-history-delete"
                        disabled={!canManageSessions}
                        onClick={() => onDeleteSession(session.sessionId)}
                        title={`Delete ${session.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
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
          <div className="chat-runtime-controls">
            <SwitchButton
              label="Subagents"
              enabled={subagentsEnabled}
              disabled={running || hostStatus === 'loading'}
              title="Allow subagents"
              onToggle={() => onSubagentsEnabledChange(!subagentsEnabled)}
            />
            <ThinkingEffortControl
              value={thinkingEffort}
              disabled={!thinkingEnabled || running || hostStatus === 'loading'}
              onChange={onThinkingEffortChange}
            />
            <SwitchButton
              label="Think"
              enabled={thinkingEnabled}
              disabled={running || hostStatus === 'loading'}
              title="Use provider-native thinking"
              onToggle={() => onThinkingEnabledChange(!thinkingEnabled)}
            />
            <span className="chat-event-count">{hostStatus === 'ready' ? `${rawEvents.length} events` : hostStatus}</span>
            <ContextUsageRing usage={contextUsage} />
          </div>
        </div>
      </div>
      <ChatTimeline
        items={items}
        running={running}
        runStartedAt={runStartedAt}
        runElapsedOffsetMs={runElapsedOffsetMs}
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

function ContextUsageRing({ usage }: { usage?: ChatContextUsage }) {
  const percent = usage?.maxInputTokens
    ? Math.max(0, Math.min(100, (usage.inputTokensEstimate / usage.maxInputTokens) * 100))
    : undefined
  const status = usage?.status ?? 'unknown'
  const title = formatContextRingTitle(usage, percent)
  return (
    <div
      className={`context-ring status-${status}`}
      style={{ '--context-progress': `${percent ?? 0}%` } as CSSProperties}
      role="meter"
      aria-label={title}
      aria-valuemin={0}
      aria-valuemax={usage?.maxInputTokens}
      aria-valuenow={usage?.inputTokensEstimate}
      title={title}
    />
  )
}

function formatContextRingTitle(usage: ChatContextUsage | undefined, percent: number | undefined): string {
  if (!usage) return 'Context not measured yet. Send a message or run /context.'
  const pieces = [
    percent === undefined
      ? `Context: ${usage.inputTokensEstimate.toLocaleString()} tokens`
      : `Context: ${usage.inputTokensEstimate.toLocaleString()} / ${usage.maxInputTokens?.toLocaleString()} tokens (${Math.round(percent)}%)`,
    `Status: ${usage.status}`,
  ]
  if (usage.compactAt !== undefined) {
    pieces.push(`Auto-compact at: ${usage.compactAt.toLocaleString()}`)
    pieces.push(`Remaining to compact: ${Math.max(0, usage.compactAt - usage.inputTokensEstimate).toLocaleString()}`)
  }
  if (usage.blockAt !== undefined) pieces.push(`Block at: ${usage.blockAt.toLocaleString()}`)
  return pieces.join('\n')
}

const THINKING_EFFORT_OPTIONS: Array<{ value: ThinkingEffortOption; label: string }> = [
  { value: 'high', label: '高' },
  { value: 'medium', label: '中' },
  { value: 'low', label: '低' },
]

function ThinkingEffortControl({
  value,
  disabled,
  onChange,
}: {
  value: ThinkingEffortOption
  disabled: boolean
  onChange(value: ThinkingEffortOption): void
}) {
  return (
    <div className="thinking-effort-control" role="group" aria-label="Thinking effort">
      {THINKING_EFFORT_OPTIONS.map(option => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? 'selected' : undefined}
          aria-pressed={option.value === value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          title={`Thinking effort: ${option.value}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function SwitchButton({
  label,
  enabled,
  disabled,
  title,
  onToggle,
}: {
  label: string
  enabled: boolean
  disabled: boolean
  title: string
  onToggle(): void
}) {
  return (
    <button
      type="button"
      className={enabled ? 'runtime-toggle enabled' : 'runtime-toggle'}
      role="switch"
      aria-checked={enabled}
      disabled={disabled}
      onClick={onToggle}
      title={title}
    >
      <span>{label}</span>
      <i aria-hidden="true" />
    </button>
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
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuId = useId()
  const [open, setOpen] = useState(false)
  const value = modelSelectionKey(selection)
  const label = `${selection.provider}/${selection.model}`
  const hasCurrentOption = options.providers.some(provider =>
    provider.provider === selection.provider && provider.models.includes(selection.model),
  )

  useEffect(() => {
    if (focusToken > 0 && !disabled) triggerRef.current?.focus()
  }, [disabled, focusToken])

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  function openWithKeyboard(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['Enter', ' ', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    if (!disabled) setOpen(true)
  }

  function applySelection(nextSelection: ModelSelection) {
    onApply(nextSelection)
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div className="model-selector" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="model-selector-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(current => !current)}
        onKeyDown={openWithKeyboard}
        title="Model"
      >
        <span>{label}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="model-selector-menu" id={menuId} role="listbox" aria-label="Model">
          {!hasCurrentOption && (
            <ModelSelectorGroup
              label="Current"
              selection={selection}
              selectedValue={value}
              models={[selection.model]}
              onApply={applySelection}
            />
          )}
          {options.providers.map(provider => (
            <ModelSelectorGroup
              key={provider.provider}
              label={provider.provider}
              selection={{ provider: provider.provider, model: '' }}
              selectedValue={value}
              models={provider.models}
              onApply={applySelection}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function ModelSelectorGroup({
  label,
  selection,
  selectedValue,
  models,
  onApply,
}: {
  label: string
  selection: ModelSelection
  selectedValue: string
  models: string[]
  onApply(selection: ModelSelection): void
}) {
  return (
    <div className="model-selector-group">
      <div className="model-selector-group-label">{label}</div>
      {models.map(model => {
        const optionSelection = { provider: selection.provider, model }
        const optionValue = modelSelectionKey(optionSelection)
        const selected = optionValue === selectedValue
        return (
          <button
            key={optionValue}
            type="button"
            role="option"
            aria-selected={selected}
            className={selected ? 'model-selector-option selected' : 'model-selector-option'}
            onClick={() => onApply(optionSelection)}
          >
            <span>{model}</span>
            {selected && <Check size={14} aria-hidden="true" />}
          </button>
        )
      })}
    </div>
  )
}

function modelSelectionKey(selection: ModelSelection): string {
  return `${selection.provider}\u0000${selection.model}`
}

function formatSessionTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
