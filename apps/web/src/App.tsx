import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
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
  Trash2,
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
import type { CommandMatch, CommandSuggestion } from './chat/commands/commandTypes.js'
import {
  getLatestContextUsage,
  runWebCommand,
  type CommandRunnerContext,
} from './chat/commands/commandRunner.js'
import {
  applyCommandSuggestionText,
  buildCommandSuggestions,
  getCommandArgumentHint,
  parseWebCommand,
} from './chat/commands/commandSearch.js'
import {
  loadModelOptions,
  normalizeSelection,
  type ModelOptions,
  type ModelSelection,
} from './chat/modelOptions.js'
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

const SIDEBAR_WIDTH_KEY = 'claude-web:layout:sidebar-width'
const CHAT_WIDTH_KEY = 'claude-web:layout:chat-width'
const SIDEBAR_MIN_WIDTH = 180
const SIDEBAR_MAX_WIDTH = 520
const CHAT_MIN_WIDTH = 320
const CHAT_MAX_WIDTH = 760
const EDITOR_MIN_WIDTH = 360
const RESIZE_HANDLE_TOTAL_WIDTH = 12

function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  const value = Number(localStorage.getItem(key))
  return Number.isFinite(value) ? clamp(value, min, max) : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, value)))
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
  const [commandMatch, setCommandMatch] = useState<CommandMatch>()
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
  const [modelSelectorFocusToken, setModelSelectorFocusToken] = useState(0)
  const [sidebarWidth, setSidebarWidth] = useState(() =>
    readStoredNumber(SIDEBAR_WIDTH_KEY, 280, SIDEBAR_MIN_WIDTH, SIDEBAR_MAX_WIDTH),
  )
  const [chatWidth, setChatWidth] = useState(() =>
    readStoredNumber(CHAT_WIDTH_KEY, 420, CHAT_MIN_WIDTH, CHAT_MAX_WIDTH),
  )
  const [resizingPane, setResizingPane] = useState<'sidebar' | 'chat'>()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const layoutRef = useRef<HTMLElement | null>(null)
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
  const commandSuggestions: CommandSuggestion[] = useMemo(() => commandMatch
    ? buildCommandSuggestions(commandMatch.query, running)
    : [], [commandMatch, running])
  const latestContextUsage = useMemo(
    () => getLatestContextUsage(timelineItems, rawEvents),
    [rawEvents, timelineItems],
  )
  const commandArgumentHint = useMemo(() => getCommandArgumentHint(prompt), [prompt])
  const composerStatusItems = useMemo(() => buildComposerStatusItems({
    provider: modelSelection.provider,
    model: modelSelection.model,
    running,
    attachmentCount: attachments.length,
    context: latestContextUsage,
    commandHint: commandArgumentHint,
  }), [attachments.length, commandArgumentHint, latestContextUsage, modelSelection.model, modelSelection.provider, running])
  const layoutStyle = useMemo(() => ({
    '--sidebar-width': `${sidebarWidth}px`,
    '--chat-width': `${chatWidth}px`,
  }) as CSSProperties, [chatWidth, sidebarWidth])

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

  async function clearWorkspace() {
    if (!host) return
    const fileCount = workspaceFiles.filter(entry => !entry.isDirectory).length
    const confirmed = window.confirm(
      `Clear ${fileCount} workspace file${fileCount === 1 ? '' : 's'} from IndexedDB? This cannot be undone.`,
    )
    if (!confirmed) return
    await host.workspace.clear()
    setSelectedFile(undefined)
    setEditorText('')
    setSavedText('')
    setFilter('')
    await refreshTree()
    await refreshMentionSources()
    useAppStore.getState().addLocalSystemMessage('Workspace cleared', 'All workspace files were removed from IndexedDB.')
  }

  async function attachFiles(files: FileList | File[] | null, source: 'uploaded' | 'pasted' = 'uploaded') {
    if (!files?.length) return
    try {
      const nextAttachments = await runtimeAttachmentsFromFiles(files, source)
      setAttachments(prev => [...prev, ...nextAttachments])
    } catch (error) {
      useAppStore.getState().addLocalSystemMessage(
        'Attachment failed',
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  function clearAttachment(index: number) {
    setAttachments(prev => prev.filter((_, itemIndex) => itemIndex !== index))
  }

  function selectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch) {
    setPrompt(current => insertAtMention(current, match, suggestion.label))
    setAttachments(prev => [...prev, suggestion.attachment])
    setAtMatch(undefined)
  }

  function selectCommandSuggestion(suggestion: CommandSuggestion, match: CommandMatch) {
    if (suggestion.disabled) return
    setPrompt(current => applyCommandSuggestionText(current, match, suggestion))
    setCommandMatch(undefined)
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
    const command = parseWebCommand(text)
    if (command.type !== 'message') {
      setPrompt('')
      const result = await runWebCommand(command, createCommandRunnerContext())
      if (result.type === 'runtime' || result.type === 'prompt') {
        await submitToRuntime(result.input)
      }
      return
    }
    setPrompt('')
    await submitToRuntime(text)
  }

  async function submitToRuntime(text: string) {
    if (!host || running) return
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

  function createCommandRunnerContext(): CommandRunnerContext {
    return {
      host,
      hostReady: Boolean(host),
      hostStatus,
      sessionId: host?.session.id,
      running,
      provider: modelSelection.provider,
      model: modelSelection.model,
      modelOptions,
      attachmentCount: attachments.length,
      workspaceFileCount: workspaceFiles.filter(entry => !entry.isDirectory).length,
      workspaceFiles,
      selectedFile,
      editorDirty: dirty,
      latestContextUsage,
      timelineItems,
      rawEvents,
      confirm: message => window.confirm(message),
      actions: {
        addUserMessage: useAppStore.getState().addUserMessage,
        addLocalSystemMessage: useAppStore.getState().addLocalSystemMessage,
        addLocalContextUsage: useAppStore.getState().addLocalContextUsage,
        addRuntimeEvent: useAppStore.getState().addRuntimeEvent,
        clearConversation: () => {
          setAttachments([])
          useAppStore.getState().clearConversation()
        },
        applyModelSelection,
        openModelSelector: () => setModelSelectorFocusToken(token => token + 1),
        openFile,
      },
    }
  }

  function canSendPrompt() {
    const text = prompt.trim()
    if (!text) return false
    const command = parseWebCommand(text)
    if (command.type === 'message') return Boolean(host && !running)
    if (command.type === 'unknown') return true
    if (command.definition.runPolicy === 'idle') return Boolean(host && !running)
    if (command.definition.kind === 'runtime' || command.definition.kind === 'prompt') return Boolean(host && !running)
    return true
  }

  function canCompleteCommand() {
    if (!commandMatch || commandSuggestions.length === 0) return undefined
    return commandSuggestions.find(suggestion => !suggestion.disabled)
  }

  function completeActiveCommand() {
    const suggestion = canCompleteCommand()
    if (!suggestion || !commandMatch) return
    selectCommandSuggestion(suggestion, commandMatch)
  }

  function runSelectedCommand(suggestion: CommandSuggestion, match: CommandMatch) {
    selectCommandSuggestion(suggestion, match)
  }

  function commandCompletionLabel() {
    const suggestion = canCompleteCommand()
    if (!suggestion || !commandMatch?.query) return undefined
    if (!suggestion.definition.name.startsWith(commandMatch.query.toLowerCase())) return undefined
    return suggestion.command
  }

  function commandPaletteTitle() {
    const suggestion = canCompleteCommand()
    if (suggestion && commandMatch?.query) return `Tab to complete ${suggestion.command}`
    const parsed = parseWebCommand(prompt)
    if (parsed.type === 'known' && parsed.definition.argumentHint) {
      return `/${parsed.definition.name} ${parsed.definition.argumentHint}`
    }
    return undefined
  }

  async function resolvePermission(decision: PermissionDecision) {
    if (!host || !pendingPermission) return
    await host.session.resolvePermission(pendingPermission.requestId, decision)
    useAppStore.getState().clearPermission(decision)
  }

  function startResize(pane: 'sidebar' | 'chat', event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    const layout = layoutRef.current
    if (!layout) return
    const rect = layout.getBoundingClientRect()
    setResizingPane(pane)

    const move = (moveEvent: PointerEvent) => {
      if (pane === 'sidebar') {
        const max = Math.min(SIDEBAR_MAX_WIDTH, rect.width - chatWidth - EDITOR_MIN_WIDTH - RESIZE_HANDLE_TOTAL_WIDTH)
        const width = clamp(moveEvent.clientX - rect.left, SIDEBAR_MIN_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, max))
        setSidebarWidth(width)
        localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width))
        return
      }
      const max = Math.min(CHAT_MAX_WIDTH, rect.width - sidebarWidth - EDITOR_MIN_WIDTH - RESIZE_HANDLE_TOTAL_WIDTH)
      const width = clamp(rect.right - moveEvent.clientX, CHAT_MIN_WIDTH, Math.max(CHAT_MIN_WIDTH, max))
      setChatWidth(width)
      localStorage.setItem(CHAT_WIDTH_KEY, String(width))
    }

    const up = () => {
      setResizingPane(undefined)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up, { once: true })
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

      <main
        ref={layoutRef}
        className={resizingPane ? 'workspace-layout resizing' : 'workspace-layout'}
        style={layoutStyle}
      >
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
              <button className="icon-button danger-button" disabled={!host || workspaceFiles.length === 0} onClick={() => void clearWorkspace()} title="Clear workspace">
                <Trash2 size={16} />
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

        <div
          aria-label="Resize files sidebar"
          className={resizingPane === 'sidebar' ? 'resize-handle active' : 'resize-handle'}
          onPointerDown={event => startResize('sidebar', event)}
          role="separator"
          title="Drag to resize files sidebar"
        />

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

        <div
          aria-label="Resize conversation sidebar"
          className={resizingPane === 'chat' ? 'resize-handle active' : 'resize-handle'}
          onPointerDown={event => startResize('chat', event)}
          role="separator"
          title="Drag to resize conversation sidebar"
        />

        <ChatPane
          items={timelineItems}
          rawEvents={rawEvents}
          pendingPermission={pendingPermission}
          running={running}
          hostStatus={hostStatus}
          modelOptions={modelOptions}
          modelSelection={modelSelection}
          modelSelectorFocusToken={modelSelectorFocusToken}
          prompt={prompt}
          attachments={attachments}
          atQuery={atMatch?.query}
          atSuggestions={atSuggestions}
          commandQuery={commandMatch?.query}
          commandSuggestions={commandSuggestions}
          commandArgumentHint={commandArgumentHint}
          commandCompletion={commandCompletionLabel()}
          commandPaletteTitle={commandPaletteTitle()}
          statusItems={composerStatusItems}
          canSend={canSendPrompt()}
          onModelSelectionChange={applyModelSelection}
          onPromptChange={setPrompt}
          onAtQueryChange={setAtMatch}
          onSelectAtSuggestion={selectAtSuggestion}
          onCommandQueryChange={setCommandMatch}
          onSelectCommandSuggestion={runSelectedCommand}
          onCompleteCommand={completeActiveCommand}
          onAttachFiles={(files, source) => void attachFiles(files, source)}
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

function buildComposerStatusItems({
  provider,
  model,
  running,
  attachmentCount,
  context,
  commandHint,
}: {
  provider: string
  model: string
  running: boolean
  attachmentCount: number
  context?: { inputTokensEstimate: number; maxInputTokens?: number; status: string }
  commandHint?: string
}): string[] {
  const items = [
    running ? 'running' : 'idle',
    `${provider}/${model}`,
    attachmentCount > 0 ? `${attachmentCount} attachments` : '@ files',
    '/ commands',
    'Ctrl/Cmd+Enter',
  ]
  if (context?.maxInputTokens) {
    items.splice(2, 0, `context ${Math.round((context.inputTokensEstimate / context.maxInputTokens) * 100)}%`)
  } else if (context) {
    items.splice(2, 0, `context ${context.status}`)
  }
  if (commandHint) items.unshift(commandHint)
  return items
}

function persistModelSelection(selection: ModelSelection) {
  localStorage.setItem('claude-web:provider', selection.provider)
  localStorage.setItem('claude-web:model', selection.model)
}
