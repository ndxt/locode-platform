import { Paperclip, Play, X } from 'lucide-react'
import type { RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import { useEffect, useRef, useState } from 'react'
import type { AtMentionMatch, AtSuggestion } from './atSuggestions.js'
import { findAtMention } from './atSuggestions.js'

export function Composer({
  prompt,
  attachments,
  atQuery,
  atSuggestions,
  running,
  canSend,
  onPromptChange,
  onAtQueryChange,
  onSelectAtSuggestion,
  onAttachFiles,
  onClearAttachment,
  onSend,
}: {
  prompt: string
  attachments: RuntimeAttachment[]
  atQuery?: string
  atSuggestions: AtSuggestion[]
  running: boolean
  canSend: boolean
  onPromptChange(value: string): void
  onAtQueryChange(match: AtMentionMatch | undefined): void
  onSelectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch): void
  onAttachFiles(files: FileList | null): void
  onClearAttachment(index: number): void
  onSend(): void
}) {
  const attachInputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const latestMatchRef = useRef<AtMentionMatch | undefined>(undefined)
  const [activeIndex, setActiveIndex] = useState(0)
  const atMenuOpen = atQuery !== undefined

  useEffect(() => {
    setActiveIndex(0)
  }, [atQuery])

  function syncAtQuery(value = prompt) {
    const cursor = textareaRef.current?.selectionStart ?? value.length
    const match = findAtMention(value, cursor)
    latestMatchRef.current = match
    onAtQueryChange(match)
  }

  function selectSuggestion(suggestion: AtSuggestion) {
    const match = latestMatchRef.current
    if (!match) return
    onSelectAtSuggestion(suggestion, match)
    latestMatchRef.current = undefined
    onAtQueryChange(undefined)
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
      <textarea
        ref={textareaRef}
        value={prompt}
        onChange={event => {
          onPromptChange(event.target.value)
          syncAtQuery(event.target.value)
        }}
        onClick={() => syncAtQuery()}
        onKeyUp={() => syncAtQuery()}
        onKeyDown={event => {
          if (atMenuOpen) {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActiveIndex(index => Math.min(index + 1, Math.max(0, atSuggestions.length - 1)))
              return
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActiveIndex(index => Math.max(0, index - 1))
              return
            }
            if (event.key === 'Escape') {
              event.preventDefault()
              latestMatchRef.current = undefined
              onAtQueryChange(undefined)
              return
            }
            if (event.key === 'Enter' && atSuggestions[activeIndex]) {
              event.preventDefault()
              selectSuggestion(atSuggestions[activeIndex])
              return
            }
          }
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) onSend()
        }}
        placeholder={running ? 'Agent is running' : 'Message'}
        disabled={running}
      />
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
                selectSuggestion(suggestion)
              }}
            >
              <span className="at-kind">{suggestion.type === 'workspace_file' ? 'file' : 'history'}</span>
              <span className="at-label">{suggestion.label}</span>
              <span className="at-detail">{suggestion.detail}</span>
            </button>
          ))}
        </div>
      )}
      <div className="composer-actions">
        <span className="composer-hint">@ files and attachments · Ctrl/Cmd+Enter</span>
        <input ref={attachInputRef} hidden type="file" multiple onChange={event => onAttachFiles(event.target.files)} />
        <button className="icon-button" onClick={() => attachInputRef.current?.click()} title="Attach files">
          <Paperclip size={16} />
        </button>
        <button className="primary-button" disabled={!canSend} onClick={onSend}>
          <Play size={16} />
          Send
        </button>
      </div>
    </div>
  )
}

function attachmentSource(attachment: RuntimeAttachment): string {
  const source = attachment.metadata?.source
  if (source === 'workspace') return 'file'
  if (source === 'history') return 'history'
  return 'upload'
}
