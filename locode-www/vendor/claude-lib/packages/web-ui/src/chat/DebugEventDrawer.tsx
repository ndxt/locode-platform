import { Bug, X } from 'lucide-react'
import { eventLabel, formatEvent } from './format.js'
import type { RuntimeEventRecord } from './types.js'

export function DebugEventDrawer({
  events,
  open,
  onClose,
}: {
  events: RuntimeEventRecord[]
  open: boolean
  onClose(): void
}) {
  if (!open) return null
  return (
    <div className="debug-drawer">
      <div className="debug-drawer-header">
        <div className="inline-title">
          <Bug size={16} />
          <strong>Raw events</strong>
        </div>
        <button className="icon-button" onClick={onClose} title="Close debug events">
          <X size={16} />
        </button>
      </div>
      <div className="debug-event-list">
        {events.length === 0 ? <div className="muted">No events yet</div> : events.map(record => (
          <details className={isErrorEvent(record) ? 'event-row error' : 'event-row'} key={record.id}>
            <summary>{eventLabel(record.event)}</summary>
            <pre>{formatEvent(record.event)}</pre>
          </details>
        ))}
      </div>
    </div>
  )
}

function isErrorEvent(record: RuntimeEventRecord): boolean {
  return record.event.type === 'runtime_error' || ('isError' in record.event && Boolean(record.event.isError))
}
