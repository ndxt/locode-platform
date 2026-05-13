import { AtSign, Play, Plus, Slash, X } from 'lucide-react'
import type { RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import { useEffect, useRef, useState } from 'react'
import type { AtMentionMatch, AtSuggestion } from './atSuggestions.js'
import { findAtMention } from './atSuggestions.js'
import { filesFromClipboard } from './clipboardAttachments.js'
import type { CommandMatch, CommandSuggestion } from './commands/commandTypes.js'
import { findCommandMatch } from './commands/commandSearch.js'

export function Composer({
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
  running,
  canSend,
  onPromptChange,
  onAtQueryChange,
  onSelectAtSuggestion,
  onCommandQueryChange,
  onSelectCommandSuggestion,
  onCompleteCommand,
  onAttachFiles,
  onClearAttachment,
  onSend,
}: {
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
  running: boolean
  canSend: boolean
  onPromptChange(value: string): void
  onAtQueryChange(match: AtMentionMatch | undefined): void
  onSelectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch): void
  onCommandQueryChange(match: CommandMatch | undefined): void
  onSelectCommandSuggestion(suggestion: CommandSuggestion, match: CommandMatch): void
  onCompleteCommand(): void
  onAttachFiles(files: FileList | File[] | null, source?: 'uploaded' | 'pasted'): void
  onClearAttachment(index: number): void
  onSend(): void
}) {
  const attachInputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const latestAtMatchRef = useRef<AtMentionMatch | undefined>(undefined)
  const latestCommandMatchRef = useRef<CommandMatch | undefined>(undefined)
  const [activeIndex, setActiveIndex] = useState(0)
  const commandMenuOpen = commandQuery !== undefined
  const atMenuOpen = atQuery !== undefined && !commandMenuOpen
  const menuSuggestions = commandMenuOpen ? commandSuggestions : atSuggestions

  useEffect(() => {
    setActiveIndex(0)
  }, [atQuery, commandQuery])

  function syncMenus(value = prompt) {
    const cursor = textareaRef.current?.selectionStart ?? value.length
    const commandMatch = findCommandMatch(value, cursor)
    latestCommandMatchRef.current = commandMatch
    onCommandQueryChange(commandMatch)
    if (commandMatch) {
      latestAtMatchRef.current = undefined
      onAtQueryChange(undefined)
      return
    }
    const atMatch = findAtMention(value, cursor)
    latestAtMatchRef.current = atMatch
    onAtQueryChange(atMatch)
  }

  function selectAtSuggestion(suggestion: AtSuggestion) {
    const match = latestAtMatchRef.current
    if (!match) return
    onSelectAtSuggestion(suggestion, match)
    latestAtMatchRef.current = undefined
    onAtQueryChange(undefined)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  function selectCommandSuggestion(suggestion: CommandSuggestion) {
    const match = latestCommandMatchRef.current
    if (!match || suggestion.disabled) return
    onSelectCommandSuggestion(suggestion, match)
    latestCommandMatchRef.current = undefined
    onCommandQueryChange(undefined)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  return (
    <div className="composer">
      {attachments.length > 0 && (
        <div className="attachment-strip">
          {attachments.map((attachment, index) => (
            <span className="attachment-chip" key={`${attachment.name ?? attachment.type}_${index}`}>
              <span className="attachment-source">{attachmentSource(attachment)}</span>
              {attachment.name ?? attachment.type}
              <button onClick={() => onClearAttachment(index)} title="Remove attachment">
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="composer-box">
        <textarea
          ref={textareaRef}
          value={prompt}
          onChange={event => {
            onPromptChange(event.target.value)
            syncMenus(event.target.value)
          }}
          onClick={() => syncMenus()}
          onKeyUp={() => syncMenus()}
          onKeyDown={event => {
            if (atMenuOpen || commandMenuOpen) {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActiveIndex(index => Math.min(index + 1, Math.max(0, menuSuggestions.length - 1)))
                return
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActiveIndex(index => Math.max(0, index - 1))
                return
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                latestAtMatchRef.current = undefined
                latestCommandMatchRef.current = undefined
                onAtQueryChange(undefined)
                onCommandQueryChange(undefined)
                return
              }
              if (event.key === 'Enter' && atMenuOpen && atSuggestions[activeIndex]) {
                event.preventDefault()
                selectAtSuggestion(atSuggestions[activeIndex])
                return
              }
              if (event.key === 'Enter' && commandMenuOpen && commandSuggestions[activeIndex]) {
                event.preventDefault()
                selectCommandSuggestion(commandSuggestions[activeIndex])
                return
              }
              if (event.key === 'Tab' && commandMenuOpen) {
                event.preventDefault()
                const suggestion = commandSuggestions[activeIndex]
                if (suggestion) selectCommandSuggestion(suggestion)
                else onCompleteCommand()
                return
              }
            }
            if (event.key === 'Tab' && commandCompletion) {
              event.preventDefault()
              onCompleteCommand()
              return
            }
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) onSend()
          }}
          onPaste={event => {
            const files = filesFromClipboard(event.clipboardData)
            if (files.length === 0) return
            event.preventDefault()
            onAttachFiles(files, 'pasted')
          }}
          placeholder={running ? 'Agent is running; /context is available' : 'Message Claude...'}
        />
        <div className="composer-actions">
          <div className="composer-tools">
            <input ref={attachInputRef} hidden type="file" multiple onChange={event => onAttachFiles(event.target.files, 'uploaded')} />
            <button className="icon-button" onClick={() => attachInputRef.current?.click()} title="Attach files">
              <Plus size={16} />
            </button>
            <button className="icon-button" onClick={() => textareaRef.current?.focus()} title="@ files">
              <AtSign size={16} />
            </button>
            <button className="icon-button" onClick={() => textareaRef.current?.focus()} title="/ commands">
              <Slash size={16} />
            </button>
          </div>
          <span className="composer-hint">{statusItems.join(' · ')}</span>
          {commandArgumentHint && <span className="command-arg-hint">{commandArgumentHint}</span>}
          <button className="primary-button send-button" disabled={!canSend} onClick={onSend}>
            <Play size={17} />
          </button>
        </div>
      </div>
      {commandCompletion && !commandMenuOpen && (
        <div className="command-ghost">Tab to complete {commandCompletion}</div>
      )}
      {atMenuOpen && (
        <div className="at-menu">
          {atSuggestions.length === 0 ? (
            <div className="at-menu-empty">No @ matches</div>
          ) : atSuggestions.map((suggestion, index) => (
            <button
              className={index === activeIndex ? 'at-menu-item active' : 'at-menu-item'}
              key={suggestion.id}
              onMouseDown={event => {
                event.preventDefault()
                selectAtSuggestion(suggestion)
              }}
            >
              <span className="at-kind">{suggestion.type === 'workspace_file' ? 'file' : 'history'}</span>
              <span className="at-label">{suggestion.label}</span>
              <span className="at-detail">{suggestion.detail}</span>
            </button>
          ))}
        </div>
      )}
      {commandMenuOpen && (
        <div className="command-menu">
          {commandPaletteTitle && <div className="command-menu-title">{commandPaletteTitle}</div>}
          {commandSuggestions.length === 0 ? (
            <div className="at-menu-empty">No / command matches</div>
          ) : commandSuggestions.map((suggestion, index) => (
            <button
              className={[
                index === activeIndex ? 'command-menu-item active' : 'command-menu-item',
                suggestion.disabled ? 'disabled' : '',
              ].filter(Boolean).join(' ')}
              key={suggestion.id}
              onMouseDown={event => {
                event.preventDefault()
                selectCommandSuggestion(suggestion)
              }}
            >
              <span className="command-name">{suggestion.command}</span>
              <span className="command-meta">
                <span className="command-tag">{suggestion.definition.category}</span>
                <span className="command-tag">{suggestion.definition.kind}</span>
                {suggestion.definition.availability === 'future' && <span className="command-tag">future</span>}
                {suggestion.matchedAlias && <span className="command-tag">/{suggestion.matchedAlias}</span>}
              </span>
              <span className="command-title">{suggestion.definition.title}</span>
              <span className="command-detail">
                {suggestion.disabled ? suggestion.disabledReason : suggestion.definition.description}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function attachmentSource(attachment: RuntimeAttachment): string {
  const source = attachment.metadata?.source
  if (source === 'workspace') return 'file'
  if (source === 'history') return 'history'
  if (source === 'pasted') return 'paste'
  return 'upload'
}
