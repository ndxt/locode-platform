import { Paperclip, Play, X } from 'lucide-react'
import type { RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import { useRef } from 'react'

export function Composer({
  prompt,
  attachments,
  running,
  canSend,
  onPromptChange,
  onAttachFiles,
  onClearAttachment,
  onSend,
}: {
  prompt: string
  attachments: RuntimeAttachment[]
  running: boolean
  canSend: boolean
  onPromptChange(value: string): void
  onAttachFiles(files: FileList | null): void
  onClearAttachment(index: number): void
  onSend(): void
}) {
  const attachInputRef = useRef<HTMLInputElement | null>(null)
  return (
    <div className="composer">
      {attachments.length > 0 && (
        <div className="attachment-strip">
          {attachments.map((attachment, index) => (
            <span className="attachment-chip" key={`${attachment.name ?? attachment.type}_${index}`}>
              {attachment.name ?? attachment.type}
              <button onClick={() => onClearAttachment(index)} title="Remove attachment">
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        value={prompt}
        onChange={event => onPromptChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) onSend()
        }}
        placeholder={running ? 'Agent is running' : 'Message'}
        disabled={running}
      />
      <div className="composer-actions">
        <span className="composer-hint">Ctrl/Cmd+Enter</span>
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
