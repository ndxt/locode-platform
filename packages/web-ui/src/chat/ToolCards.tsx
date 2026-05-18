import { memo } from 'react'
import { CheckCircle2, FileCode2, Loader2, Search, TerminalSquare, XCircle } from 'lucide-react'
import { summarizeFileRead, summarizeToolInput, summarizeToolResult } from './toolDisplay.js'
import { StatusIcon, StatusPill, statusClass } from './timelineRenderUtils.js'
import type { CompactGroupItem } from './timelineBlocks.js'
import type { FileReadTimelineItem, ToolTimelineItem } from './types.js'
import { formatUnknown } from './format.js'

export const ToolCallCard = memo(function ToolCallCard({ item }: { item: ToolTimelineItem }) {
  if (item.toolName === 'WebSearch') return <WebSearchCard item={item} />
  const result = summarizeToolResult(item)
  return (
    <details className={`timeline-card tool-card ${statusClass(item.status)}`}>
      <summary>
        <TerminalSquare size={15} />
        <span>{item.toolName}</span>
        <span className="tool-summary">{summarizeToolInput(item)}</span>
        <StatusPill status={item.status} />
      </summary>
      <div className="card-grid">
        <span>Input</span><pre>{formatUnknown(item.input)}</pre>
        {item.progress.length > 0 && <><span>Progress</span><pre>{formatUnknown(item.progress.at(-1))}</pre></>}
        {item.preview !== undefined && <><span>Preview</span><pre>{formatUnknown(item.preview)}</pre></>}
        {result && <><span>Result</span><pre>{result}</pre></>}
      </div>
    </details>
  )
})

const WebSearchCard = memo(function WebSearchCard({ item }: { item: ToolTimelineItem }) {
  const result = asRecord(item.result)
  const latestProgress = asRecord(item.progress.at(-1))
  const input = asRecord(item.input)
  const query = stringField(result, 'query') ?? stringField(latestProgress, 'query') ?? stringField(input, 'query')
  const resultCount = numberField(result, 'resultCount') ?? numberField(latestProgress, 'resultCount')
  const resultSources = sourceList(result?.sources) ?? []
  const progressSources = sourceList(latestProgress?.sources) ?? []
  const sources = resultSources.length > 0 ? resultSources : progressSources
  const statusText = item.status === 'running'
    ? query ? `Searching: ${query}` : 'Searching the web'
    : resultCount !== undefined
      ? `Found ${resultCount} result${resultCount === 1 ? '' : 's'}`
      : 'Web search completed'
  return (
    <details className={`timeline-card tool-card web-search-card ${statusClass(item.status)}`} open={item.status === 'running'}>
      <summary>
        <Search size={15} />
        <span>WebSearch</span>
        <span className="tool-summary">{query ?? statusText}</span>
        <StatusPill status={item.status} />
      </summary>
      <div className="card-grid">
        {query && <><span>Query</span><pre>{query}</pre></>}
        <span>Status</span><pre>{statusText}</pre>
        {sources.length > 0 && <>
          <span>Sources</span>
          <div className="web-search-sources">
            {sources.map(source => (
              <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
                {source.title || source.url}
              </a>
            ))}
          </div>
        </>}
      </div>
    </details>
  )
})

export const ToolGroupCard = memo(function ToolGroupCard({ items }: { items: CompactGroupItem[] }) {
  const running = items.some(item => item.type === 'tool' && ['running', 'preview', 'waiting_permission'].includes(item.status))
  const errors = items.filter(item => item.type === 'tool' && item.status === 'error').length
  return (
    <details className={`timeline-card tool-group-card ${errors > 0 ? 'error' : ''}`}>
      <summary>
        {running ? <Loader2 className="spin" size={15} /> : errors > 0 ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
        <span>{items.length} workspace operations</span>
        {errors > 0 && <span className="status-pill error">{errors} errors</span>}
      </summary>
      <div className="tool-group-list">
        {items.map(item => item.type === 'file_read'
          ? <FileReadCard key={item.id} item={item} compact />
          : <CompactToolRow key={item.id} item={item} />)}
      </div>
    </details>
  )
}, areCompactGroupItemsEqual)

const CompactToolRow = memo(function CompactToolRow({ item }: { item: ToolTimelineItem }) {
  const inputSummary = summarizeToolInput(item)
  const errorSummary = item.status === 'error' ? summarizeToolResult(item) : ''
  return (
    <div
      className={`compact-tool-row ${statusClass(item.status)}${errorSummary ? ' has-detail' : ''}`}
      title={errorSummary || inputSummary}
    >
      <StatusIcon status={item.status} />
      <strong>{item.toolName}</strong>
      <span>{inputSummary}</span>
      {errorSummary && <small className="compact-tool-error">{errorSummary}</small>}
    </div>
  )
})

export const FileReadCard = memo(function FileReadCard({
  item,
  compact = false,
}: {
  item: FileReadTimelineItem
  compact?: boolean
}) {
  if (compact) {
    return (
      <div className="compact-tool-row file-read-row">
        <FileCode2 size={14} />
        <strong>Read</strong>
        <span>{summarizeFileRead(item)}</span>
      </div>
    )
  }
  return (
    <article className="timeline-card file-read-card">
      <div className="card-title">
        <FileCode2 size={15} />
        <span>Read file</span>
        {item.truncated && <span className="status-pill warning">truncated</span>}
      </div>
      <div className="file-read-path">
        {summarizeFileRead(item)}
      </div>
    </article>
  )
})

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function stringField(record: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = record?.[key]
  return typeof value === 'string' && value ? value : undefined
}

function numberField(record: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = record?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function sourceList(value: unknown): Array<{ title?: string; url: string }> | undefined {
  if (!Array.isArray(value)) return undefined
  return value.flatMap(item => {
    const record = asRecord(item)
    const url = stringField(record, 'url')
    if (!url) return []
    return [{ url, title: stringField(record, 'title') }]
  })
}

function areCompactGroupItemsEqual(
  previous: { items: CompactGroupItem[] },
  next: { items: CompactGroupItem[] },
): boolean {
  if (previous.items.length !== next.items.length) return false
  return previous.items.every((item, index) => item === next.items[index])
}
