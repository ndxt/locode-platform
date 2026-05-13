import { Bug } from 'lucide-react'
import type { PermissionDecision, RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import { useState } from 'react'
import { ChatTimeline } from './ChatTimeline.js'
import { Composer } from './Composer.js'
import { DebugEventDrawer } from './DebugEventDrawer.js'
import type { PermissionRequestEvent, RuntimeEventRecord, TimelineItem } from './types.js'

export function ChatPane({
  items,
  rawEvents,
  pendingPermission,
  running,
  prompt,
  attachments,
  canSend,
  onPromptChange,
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
  prompt: string
  attachments: RuntimeAttachment[]
  canSend: boolean
  onPromptChange(value: string): void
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
          <span>{rawEvents.length} events</span>
        </div>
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
        running={running}
        canSend={canSend}
        onPromptChange={onPromptChange}
        onAttachFiles={onAttachFiles}
        onClearAttachment={onClearAttachment}
        onSend={onSend}
      />
      <DebugEventDrawer events={rawEvents} open={debugOpen} onClose={() => setDebugOpen(false)} />
    </aside>
  )
}
