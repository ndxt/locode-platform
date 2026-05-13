import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  Paperclip,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Upload,
  X,
} from 'lucide-react'
import type {
  AgentStreamEvent,
  DirEntry,
  PermissionDecision,
  RuntimeAttachment,
} from '@local/claude-code-agent-runtime/browser'
import { CodeEditor } from './CodeEditor.js'
import { createRuntimeHost, runtimeAttachmentsFromFiles, type RuntimeHost } from './runtimeHost.js'
import { useAppStore, type PermissionRequestEvent, type RuntimeEventRecord } from './store.js'

interface FileNode extends DirEntry {
  children?: FileNode[]
}

interface PatchHunk {
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  lines: string[]
}

export function App() {
  const [host, setHost] = useState<RuntimeHost>()
  const [tree, setTree] = useState<FileNode[]>([])
  const [selectedFile, setSelectedFile] = useState<string>()
  const [editorText, setEditorText] = useState('')
  const [savedText, setSavedText] = useState('')
  const [prompt, setPrompt] = useState('')
  const [attachments, setAttachments] = useState<RuntimeAttachment[]>([])
  const [provider, setProvider] = useState(localStorage.getItem('claude-web:provider') ?? '')
  const [model, setModel] = useState(localStorage.getItem('claude-web:model') ?? '')
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const attachInputRef = useRef<HTMLInputElement | null>(null)
  const messages = useAppStore(state => state.messages)
  const events = useAppStore(state => state.events)
  const pendingPermission = useAppStore(state => state.pendingPermission)
  const running = useAppStore(state => state.running)
  const dirty = editorText !== savedText

  const refreshTree = useCallback(async (nextHost = host) => {
    if (!nextHost) return
    setTree(await loadTree(nextHost.workspace, nextHost.workspace.cwd()))
  }, [host])

  const openFile = useCallback(async (path: string, nextHost = host) => {
    if (!nextHost) return
    const file = await nextHost.workspace.readTextWithMetadata(path)
    if (!file.exists) return
    setSelectedFile(path)
    setEditorText(file.content)
    setSavedText(file.content)
  }, [host])

  useEffect(() => {
    let disposed = false
    let activeHost: RuntimeHost | undefined
    void createRuntimeHost().then(async nextHost => {
      if (disposed) {
        await nextHost.session.dispose()
        await nextHost.runtime.dispose()
        return
      }
      activeHost = nextHost
      setHost(nextHost)
      setLoading(false)
      await refreshTree(nextHost)
      await openFile('/workspace/README.md', nextHost)
    })
    return () => {
      disposed = true
      void activeHost?.session.dispose()
      void activeHost?.runtime.dispose()
    }
  }, [])

  const visibleTree = useMemo(() => filterTree(tree, filter.trim().toLowerCase()), [tree, filter])

  async function saveFile() {
    if (!host || !selectedFile) return
    await host.workspace.writeTextAtomic(selectedFile, editorText, { createDirs: true })
    setSavedText(editorText)
    await refreshTree()
  }

  async function createFile() {
    if (!host) return
    const name = window.prompt('File path', 'src/new-file.ts')
    if (!name) return
    const path = await host.workspace.resolvePath(name, host.workspace.cwd())
    await host.workspace.writeTextAtomic(path, '', { createDirs: true })
    await refreshTree()
    await openFile(path)
  }

  async function importFiles(files: FileList | null) {
    if (!host || !files?.length) return
    for (const file of Array.from(files)) {
      const webkitPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath
      const path = webkitPath || file.name
      await host.workspace.writeTextAtomic(path, await file.text(), { createDirs: true })
    }
    await refreshTree()
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function attachFiles(files: FileList | null) {
    if (!files?.length) return
    setAttachments(await runtimeAttachmentsFromFiles(files))
    if (attachInputRef.current) attachInputRef.current.value = ''
  }

  async function sendPrompt() {
    if (!host || running || !prompt.trim()) return
    const text = prompt.trim()
    setPrompt('')
    useAppStore.getState().addUserMessage(text)
    useAppStore.getState().setRunning(true)
    try {
      const input = attachments.length > 0
        ? { text, attachments, metadata: { source: 'web' } }
        : text
      setAttachments([])
      for await (const event of host.session.send(input)) {
        useAppStore.getState().addRuntimeEvent(event)
        if (event.type === 'file_read') await openFile(event.filePath)
        if (event.type === 'file_edit_applied' || event.type === 'file_write_applied') {
          await refreshTree()
          if (selectedFile === event.filePath) await openFile(event.filePath)
        }
      }
    } finally {
      useAppStore.getState().setRunning(false)
    }
  }

  async function resolvePermission(decision: PermissionDecision) {
    if (!host || !pendingPermission) return
    await host.session.resolvePermission(pendingPermission.requestId, decision)
    useAppStore.getState().clearPermission()
  }

  function applySettings() {
    if (provider.trim()) localStorage.setItem('claude-web:provider', provider.trim())
    else localStorage.removeItem('claude-web:provider')
    if (model.trim()) localStorage.setItem('claude-web:model', model.trim())
    else localStorage.removeItem('claude-web:model')
    window.location.reload()
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">CW</div>
          <div>
            <h1>Claude Web Workspace</h1>
            <span>{host?.session.id ?? 'initializing'}</span>
          </div>
        </div>
        <div className="settings-row">
          <Settings size={16} />
          <input value={provider} onChange={event => setProvider(event.target.value)} placeholder="provider" />
          <input value={model} onChange={event => setModel(event.target.value)} placeholder="model" />
          <button className="icon-button" onClick={applySettings} title="Apply model settings">
            <Check size={16} />
          </button>
        </div>
      </header>

      <main className="workspace-layout">
        <aside className="sidebar">
          <div className="pane-header">
            <strong>Files</strong>
            <div className="header-actions">
              <button className="icon-button" onClick={() => void refreshTree()} title="Refresh">
                <RefreshCw size={16} />
              </button>
              <button className="icon-button" onClick={createFile} title="New file">
                <Plus size={16} />
              </button>
              <button className="icon-button" onClick={() => fileInputRef.current?.click()} title="Import files">
                <Upload size={16} />
              </button>
            </div>
          </div>
          <label className="search-box">
            <Search size={15} />
            <input value={filter} onChange={event => setFilter(event.target.value)} placeholder="Filter" />
          </label>
          <input ref={fileInputRef} hidden type="file" multiple onChange={event => void importFiles(event.target.files)} />
          <div className="file-tree">
            {loading ? <div className="muted">Loading</div> : visibleTree.map(node => (
              <FileTreeNode
                key={node.path}
                node={node}
                selectedFile={selectedFile}
                onOpen={path => void openFile(path)}
              />
            ))}
          </div>
        </aside>

        <section className="editor-pane">
          <div className="pane-header">
            <div className="file-title">
              <FileCode2 size={17} />
              <strong>{selectedFile ?? 'No file selected'}</strong>
              {dirty && <span className="dirty-dot" />}
            </div>
            <button className="primary-button" disabled={!selectedFile || !dirty} onClick={saveFile}>
              <Save size={16} />
              Save
            </button>
          </div>
          <CodeEditor path={selectedFile} value={editorText} onChange={setEditorText} />
        </section>

        <aside className="chat-pane">
          <div className="chat-messages">
            {messages.map(message => (
              <div className={`message ${message.role}`} key={message.id}>
                <div className="message-role">{message.role}</div>
                <pre>{message.text}</pre>
              </div>
            ))}
          </div>

          <div className="event-stream">
            {events.map(record => <EventRow key={record.id} record={record} />)}
          </div>

          <div className="composer">
            <textarea
              value={prompt}
              onChange={event => setPrompt(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void sendPrompt()
              }}
              placeholder="Message"
            />
            <div className="composer-actions">
              <input ref={attachInputRef} hidden type="file" multiple onChange={event => void attachFiles(event.target.files)} />
              <button className="icon-button" onClick={() => attachInputRef.current?.click()} title="Attach files">
                <Paperclip size={16} />
              </button>
              {attachments.length > 0 && <span className="attachment-count">{attachments.length}</span>}
              <button className="primary-button" disabled={!host || running || !prompt.trim()} onClick={sendPrompt}>
                <Play size={16} />
                Send
              </button>
            </div>
          </div>
        </aside>
      </main>

      {pendingPermission && (
        <PermissionModal
          event={pendingPermission}
          onAllow={() => void resolvePermission({ behavior: 'allow' })}
          onDeny={() => void resolvePermission({ behavior: 'deny', message: 'Denied by web user.' })}
        />
      )}
    </div>
  )
}

function FileTreeNode({
  node,
  selectedFile,
  onOpen,
}: {
  node: FileNode
  selectedFile?: string
  onOpen(path: string): void
}) {
  const [open, setOpen] = useState(true)
  if (node.isDirectory) {
    return (
      <div className="tree-group">
        <button className="tree-row" onClick={() => setOpen(prev => !prev)}>
          <ChevronRight className={open ? 'chevron open' : 'chevron'} size={14} />
          {open ? <FolderOpen size={15} /> : <Folder size={15} />}
          <span>{node.name}</span>
        </button>
        {open && <div className="tree-children">
          {(node.children ?? []).map(child => (
            <FileTreeNode key={child.path} node={child} selectedFile={selectedFile} onOpen={onOpen} />
          ))}
        </div>}
      </div>
    )
  }
  return (
    <button
      className={selectedFile === node.path ? 'tree-row selected' : 'tree-row'}
      onClick={() => onOpen(node.path)}
    >
      <FileCode2 size={15} />
      <span>{node.name}</span>
    </button>
  )
}

function EventRow({ record }: { record: RuntimeEventRecord }) {
  const event = record.event
  return (
    <details className={event.type === 'runtime_error' || ('isError' in event && event.isError) ? 'event-row error' : 'event-row'}>
      <summary>{eventLabel(event)}</summary>
      <pre>{formatEvent(event)}</pre>
    </details>
  )
}

function PermissionModal({
  event,
  onAllow,
  onDeny,
}: {
  event: PermissionRequestEvent
  onAllow(): void
  onDeny(): void
}) {
  return (
    <div className="modal-backdrop">
      <div className="permission-modal">
        <div className="pane-header">
          <strong>{event.toolName}</strong>
          <button className="icon-button" onClick={onDeny} title="Deny">
            <X size={16} />
          </button>
        </div>
        <p>{event.message}</p>
        {event.preview ? <DiffPreview preview={event.preview} /> : <pre>{formatUnknown(event.input)}</pre>}
        <div className="modal-actions">
          <button className="secondary-button" onClick={onDeny}>Deny</button>
          <button className="primary-button" onClick={onAllow}>Allow</button>
        </div>
      </div>
    </div>
  )
}

function DiffPreview({ preview }: { preview: unknown }) {
  if (Array.isArray(preview) && preview.every(isPatchHunk)) {
    return (
      <pre className="diff-preview">
        {preview.flatMap(hunk => [
          `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
          ...hunk.lines,
        ]).join('\n')}
      </pre>
    )
  }
  if (
    preview &&
    typeof preview === 'object' &&
    'plan' in preview &&
    typeof (preview as { plan?: unknown }).plan === 'string'
  ) {
    return <pre className="diff-preview">{(preview as { plan: string }).plan}</pre>
  }
  return <pre className="diff-preview">{formatUnknown(preview)}</pre>
}

async function loadTree(workspace: RuntimeHost['workspace'], path: string): Promise<FileNode[]> {
  const entries = await workspace.listDir(path)
  const nodes: FileNode[] = []
  for (const entry of entries) {
    nodes.push(entry.isDirectory
      ? { ...entry, children: await loadTree(workspace, entry.path) }
      : entry)
  }
  return nodes
}

function filterTree(nodes: FileNode[], needle: string): FileNode[] {
  if (!needle) return nodes
  const out: FileNode[] = []
  for (const node of nodes) {
    if (node.isDirectory) {
      const children = filterTree(node.children ?? [], needle)
      if (children.length > 0 || node.name.toLowerCase().includes(needle)) out.push({ ...node, children })
      continue
    }
    if (node.name.toLowerCase().includes(needle) || node.path.toLowerCase().includes(needle)) out.push(node)
  }
  return out
}

function isPatchHunk(value: unknown): value is PatchHunk {
  return Boolean(
    value &&
    typeof value === 'object' &&
    Array.isArray((value as PatchHunk).lines) &&
    typeof (value as PatchHunk).oldStart === 'number',
  )
}

function eventLabel(event: AgentStreamEvent): string {
  switch (event.type) {
    case 'session_init':
      return `session: ${event.tools.length} tools`
    case 'context_usage':
      return `context: ${event.status} ~${event.inputTokensEstimate}`
    case 'assistant_text_delta':
      return 'assistant delta'
    case 'assistant_message':
      return 'assistant message'
    case 'thinking_delta':
      return 'thinking'
    case 'tool_use_start':
      return `tool: ${event.toolName}`
    case 'tool_result':
      return `${event.isError ? 'tool error' : 'tool result'}: ${event.toolName ?? event.toolUseId}`
    case 'file_read':
      return `read: ${event.filePath}`
    case 'file_edit_preview':
      return `edit preview: ${event.filePath}`
    case 'file_edit_applied':
      return `edit applied: ${event.filePath}`
    case 'file_write_applied':
      return `write ${event.mode}: ${event.filePath}`
    case 'permission_request':
      return `permission: ${event.toolName}`
    case 'permission_resolved':
      return `permission resolved: ${event.decision.behavior}`
    case 'skill_start':
      return `skill: ${event.skill}`
    case 'skill_result':
      return `skill result: ${event.skill}`
    case 'subagent_start':
      return `subagent: ${event.agentType}`
    case 'subagent_event':
      return `subagent event: ${event.agentId}`
    case 'subagent_result':
      return `subagent result: ${event.agentId}`
    case 'compact_boundary':
      return 'compact'
    case 'runtime_error':
      return `error: ${event.message}`
    case 'result':
      return event.isError ? 'result error' : 'result'
    case 'tool_progress':
    case 'tool_preview':
    case 'task_update':
      return event.type
    default:
      return assertNever(event)
  }
}

function formatEvent(event: AgentStreamEvent): string {
  if (event.type === 'file_edit_preview' || event.type === 'file_edit_applied' || event.type === 'file_write_applied') {
    return event.structuredPatch.flatMap(hunk => [
      `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
      ...hunk.lines,
    ]).join('\n')
  }
  return formatUnknown(event)
}

function formatUnknown(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? String(value)
}

function assertNever(value: never): never {
  throw new Error(`Unhandled event: ${JSON.stringify(value)}`)
}
