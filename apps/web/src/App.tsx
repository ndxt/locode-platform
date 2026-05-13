import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  Plus,
  RefreshCw,
  Save,
  Search,
  Upload,
} from 'lucide-react'
import type {
  DirEntry,
  PermissionDecision,
  RuntimeAttachment,
} from '@local/claude-code-agent-runtime/browser'
import type { WebAttachmentRecord } from '@local/claude-code-agent-web'
import type { AtMentionMatch } from './chat/atSuggestions.js'
import { buildAtSuggestions, insertAtMention, type AtSuggestion } from './chat/atSuggestions.js'
import { ChatPane } from './chat/ChatPane.js'
import {
  loadModelOptions,
  normalizeSelection,
  type ModelOptions,
  type ModelSelection,
} from './chat/modelOptions.js'
import type { SlashCommandMatch, SlashCommandSuggestion } from './chat/slashCommands.js'
import {
  buildSlashSuggestions,
  formatContextUsage,
  formatSlashHelp,
  getLatestContextUsage,
  insertSlashCommand,
  parseSlashCommand,
} from './chat/slashCommands.js'
import { CodeEditor } from './CodeEditor.js'
import {
  createRuntimeHost,
  listRuntimeAttachmentHistory,
  runtimeAttachmentsFromFiles,
  type RuntimeHost,
} from './runtimeHost.js'
import { useAppStore } from './store.js'

interface FileNode extends DirEntry {
  children?: FileNode[]
}

export function App() {
  const [host, setHost] = useState<RuntimeHost>()
  const [hostStatus, setHostStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [tree, setTree] = useState<FileNode[]>([])
  const [workspaceFiles, setWorkspaceFiles] = useState<DirEntry[]>([])
  const [attachmentHistory, setAttachmentHistory] = useState<WebAttachmentRecord[]>([])
  const [selectedFile, setSelectedFile] = useState<string>()
  const [editorText, setEditorText] = useState('')
  const [savedText, setSavedText] = useState('')
  const [prompt, setPrompt] = useState('')
  const [attachments, setAttachments] = useState<RuntimeAttachment[]>([])
  const [atMatch, setAtMatch] = useState<AtMentionMatch>()
  const [slashMatch, setSlashMatch] = useState<SlashCommandMatch>()
  const [modelOptions, setModelOptions] = useState<ModelOptions>({
    defaultProvider: localStorage.getItem('claude-web:provider') || 'openai',
    defaultModel: localStorage.getItem('claude-web:model') || 'gpt-4.1-mini',
    providers: [{
      provider: localStorage.getItem('claude-web:provider') || 'openai',
      models: [localStorage.getItem('claude-web:model') || 'gpt-4.1-mini'],
      defaultModel: localStorage.getItem('claude-web:model') || 'gpt-4.1-mini',
    }],
  })
  const [modelSelection, setModelSelection] = useState<ModelSelection>({
    provider: localStorage.getItem('claude-web:provider') || 'openai',
    model: localStorage.getItem('claude-web:model') || 'gpt-4.1-mini',
  })
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const timelineItems = useAppStore(state => state.timelineItems)
  const rawEvents = useAppStore(state => state.rawEvents)
  const pendingPermission = useAppStore(state => state.pendingPermission)
  const running = useAppStore(state => state.running)
  const dirty = editorText !== savedText
  const atSuggestions: AtSuggestion[] = useMemo(() => atMatch
    ? buildAtSuggestions({
        files: workspaceFiles,
        attachments: attachmentHistory,
        query: atMatch.query,
      })
    : [], [attachmentHistory, atMatch, workspaceFiles])
  const slashSuggestions: SlashCommandSuggestion[] = useMemo(() => slashMatch
    ? buildSlashSuggestions(slashMatch.query, running)
    : [], [running, slashMatch])

  const refreshTree = useCallback(async (nextHost = host) => {
    if (!nextHost) return
    setTree(await loadTree(nextHost.workspace, nextHost.workspace.cwd()))
    setWorkspaceFiles(await nextHost.workspace.listFiles())
  }, [host])

  const refreshAttachmentHistory = useCallback(async (nextHost = host) => {
    if (!nextHost) return
    setAttachmentHistory(await listRuntimeAttachmentHistory(nextHost))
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
    void loadModelOptions().then(options => {
      if (disposed) return
      setModelOptions(options)
      const hasStoredSelection = Boolean(localStorage.getItem('claude-web:provider') || localStorage.getItem('claude-web:model'))
      if (!hasStoredSelection) {
        const nextSelection = normalizeSelection({}, options)
        persistModelSelection(nextSelection)
        setModelSelection(nextSelection)
      }
    }).catch(error => {
      console.warn('Failed to load model options', error)
    })
    return () => {
      disposed = true
    }
  }, [])

  useEffect(() => {
    let disposed = false
    let activeHost: RuntimeHost | undefined
    setHostStatus('loading')
    setLoading(true)
    void createRuntimeHost(modelSelection).then(async nextHost => {
      if (disposed) {
        await nextHost.session.dispose()
        await nextHost.runtime.dispose()
        return
      }
      activeHost = nextHost
      setHost(nextHost)
      setHostStatus('ready')
      setLoading(false)
      await refreshTree(nextHost)
      await refreshAttachmentHistory(nextHost)
      await openFile('/workspace/README.md', nextHost)
    }).catch(error => {
      console.error('Failed to create runtime host', error)
      if (!disposed) {
        setHostStatus('error')
        setLoading(false)
      }
    })
    return () => {
      disposed = true
      void activeHost?.session.dispose()
      void activeHost?.runtime.dispose()
    }
  }, [modelSelection.provider, modelSelection.model])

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
    await refreshMentionSources()
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function attachFiles(files: FileList | null) {
    if (!files?.length) return
    const nextAttachments = await runtimeAttachmentsFromFiles(files)
    setAttachments(prev => [...prev, ...nextAttachments])
  }

  function clearAttachment(index: number) {
    setAttachments(prev => prev.filter((_, itemIndex) => itemIndex !== index))
  }

  function selectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch) {
    setPrompt(current => insertAtMention(current, match, suggestion.label))
    setAttachments(prev => [...prev, suggestion.attachment])
    setAtMatch(undefined)
  }

  function selectSlashSuggestion(suggestion: SlashCommandSuggestion, match: SlashCommandMatch) {
    if (suggestion.disabled) return
    setPrompt(current => insertSlashCommand(current, match, suggestion.command))
    setSlashMatch(undefined)
  }

  async function refreshMentionSources(nextHost = host) {
    if (!nextHost) return
    setWorkspaceFiles(await nextHost.workspace.listFiles())
    setAttachmentHistory(await listRuntimeAttachmentHistory(nextHost))
  }

  function applyModelSelection(selection: ModelSelection) {
    const normalized = normalizeSelection(selection, modelOptions)
    persistModelSelection(normalized)
    setModelSelection(normalized)
  }

  async function sendPrompt() {
    const text = prompt.trim()
    if (!text) return
    const command = parseSlashCommand(text)
    if (command.type === 'unknown') {
      setPrompt('')
      useAppStore.getState().addLocalSystemMessage(
        'Unknown command',
        `/${command.command} is not a known command. Run /help to see available commands.`,
      )
      return
    }
    if (command.type === 'local') {
      setPrompt('')
      await runLocalCommand(command.command)
      return
    }
    if (!host || running) return
    setPrompt('')
    const inputAttachments = attachments
    useAppStore.getState().addUserMessage(text, inputAttachments)
    useAppStore.getState().setRunning(true)
    try {
      const input = inputAttachments.length > 0
        ? { text, attachments: inputAttachments, metadata: { source: 'web' } }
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
      await refreshAttachmentHistory()
    }
  }

  async function runLocalCommand(command: 'context' | 'compact' | 'help') {
    if (command === 'context') {
      useAppStore.getState().addLocalSystemMessage(
        'Context usage',
        formatContextUsage(getLatestContextUsage(timelineItems, rawEvents)),
      )
      return
    }
    if (command === 'help') {
      useAppStore.getState().addLocalSystemMessage('Web commands', formatSlashHelp())
      return
    }
    if (command === 'compact') {
      if (!host) {
        useAppStore.getState().addLocalSystemMessage('Compact unavailable', 'Runtime is not ready yet.')
        return
      }
      if (running) {
        useAppStore.getState().addLocalSystemMessage('Compact unavailable', 'Cannot compact while the agent is running.')
        return
      }
      useAppStore.getState().addUserMessage('/compact')
      try {
        const event = await host.session.compact({ reason: 'manual' })
        useAppStore.getState().addRuntimeEvent(event)
      } catch (error) {
        useAppStore.getState().addLocalSystemMessage(
          'Compact failed',
          error instanceof Error ? error.message : String(error),
        )
      }
    }
  }

  function canSendPrompt() {
    const text = prompt.trim()
    if (!text) return false
    const command = parseSlashCommand(text)
    if (command.type === 'unknown') return true
    if (command.type === 'local') {
      if (command.command === 'compact') return Boolean(host && !running)
      return true
    }
    return Boolean(host && !running)
  }

  async function resolvePermission(decision: PermissionDecision) {
    if (!host || !pendingPermission) return
    await host.session.resolvePermission(pendingPermission.requestId, decision)
    useAppStore.getState().clearPermission(decision)
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">CW</div>
          <div>
            <h1>Claude Web Workspace</h1>
            <span>{host?.session.id ?? hostStatus}</span>
          </div>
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

        <ChatPane
          items={timelineItems}
          rawEvents={rawEvents}
          pendingPermission={pendingPermission}
          running={running}
          hostStatus={hostStatus}
          modelOptions={modelOptions}
          modelSelection={modelSelection}
          prompt={prompt}
          attachments={attachments}
          atQuery={atMatch?.query}
          atSuggestions={atSuggestions}
          slashQuery={slashMatch?.query}
          slashSuggestions={slashSuggestions}
          canSend={canSendPrompt()}
          onModelSelectionChange={applyModelSelection}
          onPromptChange={setPrompt}
          onAtQueryChange={setAtMatch}
          onSelectAtSuggestion={selectAtSuggestion}
          onSlashQueryChange={setSlashMatch}
          onSelectSlashSuggestion={selectSlashSuggestion}
          onAttachFiles={files => void attachFiles(files)}
          onClearAttachment={clearAttachment}
          onSend={() => void sendPrompt()}
          onResolvePermission={decision => void resolvePermission(decision)}
          onOpenFile={path => void openFile(path)}
        />
      </main>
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

function persistModelSelection(selection: ModelSelection) {
  localStorage.setItem('claude-web:provider', selection.provider)
  localStorage.setItem('claude-web:model', selection.model)
}
