import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bot,
  ChevronDown,
  FileCode2,
  GitBranch,
  HelpCircle,
  Play,
  Plus,
  Save,
  Settings,
  UserCircle,
  X,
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
  transcriptToTimelineItems,
  WEB_UI_CLEAR_AFTER_MESSAGE_ID,
} from './chat/transcriptTimeline.js'
import {
  loadModelOptions,
  normalizeSelection,
  type ModelOptions,
  type ModelSelection,
} from './chat/modelOptions.js'
import { CodeEditor, type CodeEditorStatus } from './CodeEditor.js'
import {
  createRuntimeHost,
  listRuntimeAttachmentHistory,
  runtimeAttachmentsFromFiles,
  type RuntimeHost,
} from './runtimeHost.js'
import { useAppStore } from './store.js'
import { FileIcon, FileSidebar, type FileNode } from './workspace/FileSidebar.js'
import {
  createEditorTab,
  parseEditorTabs,
  pinEditorTab,
  serializeTabPaths,
  upsertEditorTab,
  type EditorTab,
} from './workspace/editorTabs.js'
import { fileLanguage, fileNameFromPath } from './workspace/fileMeta.js'

interface EditorBuffer {
  content: string
  savedContent: string
  lineEndings: 'LF' | 'CRLF'
}

const SIDEBAR_WIDTH_KEY = 'claude-web:layout:sidebar-width'
const CHAT_WIDTH_KEY = 'claude-web:layout:chat-width'
const OPEN_TABS_KEY = 'claude-web:layout:open-tabs'
const ACTIVE_TAB_KEY = 'claude-web:layout:active-tab'
const SIDEBAR_MIN_WIDTH = 220
const SIDEBAR_MAX_WIDTH = 560
const CHAT_MIN_WIDTH = 420
const CHAT_MAX_WIDTH = 780
const EDITOR_MIN_WIDTH = 420
const ACTIVITY_RAIL_WIDTH = 64
const RESIZE_HANDLE_TOTAL_WIDTH = 12
const VISIBLE_TAB_LIMIT = 8

function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  const value = Number(localStorage.getItem(key))
  return Number.isFinite(value) ? clamp(value, min, max) : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, value)))
}

export function App() {
  const [host, setHost] = useState<RuntimeHost>()
  const [hostGeneration, setHostGeneration] = useState(0)
  const [hostStatus, setHostStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [runStartedAt, setRunStartedAt] = useState<number | undefined>()
  const [tree, setTree] = useState<FileNode[]>([])
  const [workspaceFiles, setWorkspaceFiles] = useState<DirEntry[]>([])
  const [attachmentHistory, setAttachmentHistory] = useState<WebAttachmentRecord[]>([])
  const [openTabs, setOpenTabs] = useState<EditorTab[]>(() => readStoredTabs())
  const [activeTabPath, setActiveTabPath] = useState<string | undefined>(() => readStoredActivePath())
  const [tabContextMenu, setTabContextMenu] = useState<{ path: string; x: number; y: number }>()
  const [tabsOverflowOpen, setTabsOverflowOpen] = useState(false)
  const [editorBuffers, setEditorBuffers] = useState<Record<string, EditorBuffer>>({})
  const [editorStatus, setEditorStatus] = useState<CodeEditorStatus>({
    line: 1,
    column: 1,
    language: 'Plain Text',
    lineEndings: 'LF',
  })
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
    readStoredNumber(SIDEBAR_WIDTH_KEY, 340, SIDEBAR_MIN_WIDTH, SIDEBAR_MAX_WIDTH),
  )
  const [chatWidth, setChatWidth] = useState(() =>
    readStoredNumber(CHAT_WIDTH_KEY, 460, CHAT_MIN_WIDTH, CHAT_MAX_WIDTH),
  )
  const [resizingPane, setResizingPane] = useState<'sidebar' | 'chat'>()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const folderInputRef = useRef<HTMLInputElement | null>(null)
  const layoutRef = useRef<HTMLElement | null>(null)
  const allowAllPermissionsRef = useRef(false)
  const stopRequestedRef = useRef(false)
  const timelineItems = useAppStore(state => state.timelineItems)
  const rawEvents = useAppStore(state => state.rawEvents)
  const pendingPermission = useAppStore(state => state.pendingPermission)
  const running = useAppStore(state => state.running)
  const activeBuffer = activeTabPath ? editorBuffers[activeTabPath] : undefined
  const selectedFile = activeTabPath
  const editorText = activeBuffer?.content ?? ''
  const savedText = activeBuffer?.savedContent ?? ''
  const dirty = activeBuffer ? editorText !== savedText : false
  const visibleTree = useMemo(() => filterTree(tree, filter.trim().toLowerCase()), [tree, filter])
  const { visibleTabs, overflowTabs } = useMemo(
    () => partitionVisibleTabs(openTabs, activeTabPath, VISIBLE_TAB_LIMIT),
    [activeTabPath, openTabs],
  )
  const atSuggestions: AtSuggestion[] = useMemo(() => atMatch
    ? buildAtSuggestions({
        files: workspaceFiles,
        attachments: attachmentHistory,
        currentAttachments: attachments,
        query: atMatch.query,
      })
    : [], [attachmentHistory, atMatch, attachments, workspaceFiles])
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

  const openFile = useCallback(async (
    path: string,
    nextHost = host,
    options: { reload?: boolean; activate?: boolean; pinned?: boolean } = {},
  ): Promise<boolean> => {
    if (!nextHost) return false
    const loaded = await loadEditorFile(nextHost, path)
    if (!loaded) return false
    setOpenTabs(prev => upsertEditorTab(prev, loaded.path, { pinned: options.pinned }))
    setEditorBuffers(prev => {
      const existing = prev[loaded.path]
      if (existing && !options.reload) return prev
      return {
        ...prev,
        [loaded.path]: {
          content: loaded.content,
          savedContent: loaded.content,
          lineEndings: loaded.lineEndings,
        },
      }
    })
    if (options.activate !== false) setActiveTabPath(loaded.path)
    return true
  }, [host])

  useEffect(() => {
    localStorage.setItem(OPEN_TABS_KEY, serializeTabPaths(openTabs))
    if (activeTabPath) localStorage.setItem(ACTIVE_TAB_KEY, activeTabPath)
    else localStorage.removeItem(ACTIVE_TAB_KEY)
  }, [activeTabPath, openTabs])

  useEffect(() => {
    const openPaths = new Set(openTabs.map(tab => tab.path))
    setEditorBuffers(prev => {
      const next = Object.fromEntries(Object.entries(prev).filter(([path]) => openPaths.has(path)))
      return Object.keys(next).length === Object.keys(prev).length ? prev : next
    })
    setTabContextMenu(menu => menu && openPaths.has(menu.path) ? menu : undefined)
  }, [openTabs])

  useEffect(() => {
    if (!tabContextMenu && !tabsOverflowOpen) return
    function closeFloatingMenus() {
      setTabContextMenu(undefined)
      setTabsOverflowOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') closeFloatingMenus()
    }
    window.addEventListener('click', closeFloatingMenus)
    window.addEventListener('blur', closeFloatingMenus)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('click', closeFloatingMenus)
      window.removeEventListener('blur', closeFloatingMenus)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [tabContextMenu, tabsOverflowOpen])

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
    void createRuntimeHost({
      ...modelSelection,
      allowAllPermissions: () => allowAllPermissionsRef.current,
    }).then(async nextHost => {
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
      await restoreConversation(nextHost)
      const restored = await restoreTabs(nextHost)
      if (!restored) await openFile('/workspace/README.md', nextHost, { reload: true })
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
  }, [hostGeneration, modelSelection.provider, modelSelection.model])

  async function restoreTabs(nextHost: RuntimeHost): Promise<boolean> {
    const storedTabs = parseEditorTabs(localStorage.getItem(OPEN_TABS_KEY))
    if (storedTabs.length === 0) return false
    const activePath = localStorage.getItem(ACTIVE_TAB_KEY)
    const restoredTabs: EditorTab[] = []
    const restoredBuffers: Record<string, EditorBuffer> = {}
    for (const tab of storedTabs) {
      const loaded = await loadEditorFile(nextHost, tab.path)
      if (!loaded) continue
      restoredTabs.push(createEditorTab(loaded.path, { pinned: tab.pinned }))
      restoredBuffers[loaded.path] = {
        content: loaded.content,
        savedContent: loaded.content,
        lineEndings: loaded.lineEndings,
      }
    }
    setOpenTabs(restoredTabs)
    setEditorBuffers(restoredBuffers)
    const nextActive = restoredTabs.some(tab => tab.path === activePath)
      ? activePath ?? restoredTabs[0]?.path
      : restoredTabs[0]?.path
    setActiveTabPath(nextActive)
    return restoredTabs.length > 0
  }

  async function restoreConversation(nextHost: RuntimeHost): Promise<void> {
    const messages = await nextHost.session.getMessages()
    const sessionRecord = await nextHost.db.sessions.get(nextHost.session.id)
    const timelineItems = transcriptToTimelineItems(messages, {
      clearAfterMessageId: clearAfterMessageIdFromMetadata(sessionRecord?.metadata),
    })
    useAppStore.getState().hydrateConversation(timelineItems)
  }

  async function saveFile() {
    if (!host || !activeTabPath || !activeBuffer) return
    await host.workspace.writeTextAtomic(activeTabPath, activeBuffer.content, {
      createDirs: true,
      lineEndings: activeBuffer.lineEndings,
    })
    setEditorBuffers(prev => ({
      ...prev,
      [activeTabPath]: {
        ...activeBuffer,
        savedContent: activeBuffer.content,
      },
    }))
    await refreshTree()
  }

  async function createFile() {
    if (!host) return
    const name = window.prompt('File path', 'src/new-file.ts')
    if (!name) return
    const path = await host.workspace.resolvePath(name, host.workspace.cwd())
    await host.workspace.writeTextAtomic(path, '', { createDirs: true })
    await refreshTree()
    await openFile(path, host, { reload: true, pinned: true })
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
    if (folderInputRef.current) folderInputRef.current.value = ''
  }

  async function clearWorkspace() {
    if (!host) return
    const fileCount = workspaceFiles.filter(entry => !entry.isDirectory).length
    const confirmed = window.confirm(
      `Clear ${fileCount} workspace file${fileCount === 1 ? '' : 's'} from IndexedDB? This cannot be undone.`,
    )
    if (!confirmed) return
    await host.workspace.clear()
    setOpenTabs([])
    setEditorBuffers({})
    setActiveTabPath(undefined)
    setEditorStatus({ line: 1, column: 1, language: 'Plain Text', lineEndings: 'LF' })
    setFilter('')
    await refreshTree()
    await refreshMentionSources()
    useAppStore.getState().addLocalSystemMessage('Workspace cleared', 'All workspace files were removed from IndexedDB.')
  }

  async function deleteFile(path: string) {
    if (!host || !host.workspace.deleteFile) return
    const info = await host.workspace.stat(path)
    const isDirectory = info.isDirectory
    const affectedTabs = openTabs
      .filter(tab => isDirectory ? isSameOrChildPath(tab.path, path) : tab.path === path)
      .map(tab => tab.path)
    if (!window.confirm(`Delete ${path} from the browser workspace? This cannot be undone.`)) return
    if (affectedTabs.length > 0 && !confirmCloseTabs(affectedTabs)) return
    await host.workspace.deleteFile(path, { recursive: isDirectory })
    removeDeletedTabs(path, isDirectory)
    await refreshTree()
    await refreshMentionSources()
  }

  async function attachFiles(files: FileList | File[] | null, source: 'uploaded' | 'pasted' = 'uploaded') {
    if (!files?.length) return
    try {
      const nextAttachments = await runtimeAttachmentsFromFiles(files, source)
      setAttachments(prev => appendUniqueAttachments(prev, nextAttachments))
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

  function updateActiveEditorText(value: string) {
    if (!activeTabPath) return
    setOpenTabs(prev => pinEditorTab(prev, activeTabPath))
    setEditorBuffers(prev => ({
      ...prev,
      [activeTabPath]: {
        ...(prev[activeTabPath] ?? { savedContent: '', lineEndings: 'LF' as const }),
        content: value,
      },
    }))
  }

  function closeTab(path: string) {
    closeTabs([path])
  }

  function removeTab(path: string) {
    closeTabs([path])
  }

  function removeDeletedTabs(path: string, isDirectory: boolean) {
    const remainingTabs = openTabs.filter(tab => !(isDirectory ? isSameOrChildPath(tab.path, path) : tab.path === path))
    if (remainingTabs.length === openTabs.length) return
    const nextActive = activeTabPath && remainingTabs.some(tab => tab.path === activeTabPath)
      ? activeTabPath
      : remainingTabs.at(-1)?.path
    setOpenTabs(remainingTabs)
    setEditorBuffers(prev => {
      const next = { ...prev }
      for (const tab of openTabs) {
        if (isDirectory ? isSameOrChildPath(tab.path, path) : tab.path === path) delete next[tab.path]
      }
      return next
    })
    setActiveTabPath(nextActive)
    setTabContextMenu(undefined)
    setTabsOverflowOpen(false)
  }

  function closeTabs(paths: string[]) {
    const closingPaths = new Set(paths)
    const tabsToClose = openTabs.filter(tab => closingPaths.has(tab.path))
    if (tabsToClose.length === 0 || !confirmCloseTabs(tabsToClose.map(tab => tab.path))) return
    const firstClosedIndex = openTabs.findIndex(tab => closingPaths.has(tab.path))
    const remainingTabs = openTabs.filter(tab => !closingPaths.has(tab.path))
    const nextActive = activeTabPath && !closingPaths.has(activeTabPath)
      ? activeTabPath
      : remainingTabs[Math.min(firstClosedIndex, remainingTabs.length - 1)]?.path
    setOpenTabs(remainingTabs)
    setEditorBuffers(prev => {
      const next = { ...prev }
      for (const path of closingPaths) delete next[path]
      return next
    })
    setActiveTabPath(nextActive)
    setTabContextMenu(undefined)
    setTabsOverflowOpen(false)
  }

  function closeOtherTabs(path: string) {
    closeTabs(openTabs.filter(tab => tab.path !== path).map(tab => tab.path))
  }

  function closeAllTabs() {
    closeTabs(openTabs.map(tab => tab.path))
  }

  function confirmCloseTabs(paths: string[]): boolean {
    const dirtyPaths = paths.filter(path => {
      const buffer = editorBuffers[path]
      return buffer && buffer.content !== buffer.savedContent
    })
    if (dirtyPaths.length === 0) return true
    const fileList = dirtyPaths.map(fileNameFromPath).slice(0, 3).join(', ')
    const suffix = dirtyPaths.length > 3 ? ` and ${dirtyPaths.length - 3} more` : ''
    return window.confirm(`Close ${dirtyPaths.length} file${dirtyPaths.length === 1 ? '' : 's'} with unsaved changes (${fileList}${suffix})?`)
  }

  function pinTab(path: string) {
    setOpenTabs(prev => pinEditorTab(prev, path))
  }

  function openTabContextMenu(event: ReactMouseEvent, path: string) {
    event.preventDefault()
    setActiveTabPath(path)
    setTabsOverflowOpen(false)
    setTabContextMenu({ path, x: event.clientX, y: event.clientY })
  }

  function selectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch) {
    setPrompt(current => insertAtMention(current, match, suggestion.label))
    setAttachments(prev => prev.some(attachment => sameAttachment(attachment, suggestion.attachment))
      ? prev
      : [...prev, suggestion.attachment])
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

  async function clearVisibleConversation(nextHost = host): Promise<void> {
    setAttachments([])
    useAppStore.getState().clearConversation()
    if (!nextHost) return
    await persistConversationClearBoundary(nextHost)
  }

  async function clearCurrentSessionHistory(): Promise<void> {
    if (!host || running) return
    const confirmed = window.confirm(
      'Clear current session history? This removes transcript messages from IndexedDB and resets the runtime context.',
    )
    if (!confirmed) return

    try {
      const sessionId = host.session.id
      const sessionRecord = await host.db.sessions.get(sessionId)
      const metadata = { ...(sessionRecord?.metadata ?? {}) }
      delete metadata[WEB_UI_CLEAR_AFTER_MESSAGE_ID]
      delete metadata.webUiClearAt
      const now = new Date().toISOString()
      await host.db.sessions.put({
        sessionId,
        cwd: sessionRecord?.cwd ?? host.workspace.cwd(),
        createdAt: sessionRecord?.createdAt ?? now,
        updatedAt: now,
        messageCount: 0,
        model: modelSelection.model,
        provider: modelSelection.provider,
        metadata,
        messages: [],
      })
      await clearSessionAttachments(host, sessionId)
      await host.db.sidechains.clear()
      await host.db.agentMetadata.clear()

      setPrompt('')
      setAttachments([])
      setAttachmentHistory([])
      setAtMatch(undefined)
      setCommandMatch(undefined)
      allowAllPermissionsRef.current = false
      useAppStore.getState().clearConversation()
      setHost(undefined)
      setHostStatus('loading')
      setLoading(true)
      setHostGeneration(value => value + 1)
    } catch (error) {
      addRuntimeErrorToTimeline('Clear session failed', error)
    }
  }

  async function persistConversationClearBoundary(nextHost: RuntimeHost): Promise<void> {
    const messages = await nextHost.session.getMessages()
    const boundaryMessageId = messages.at(-1)?.id
    if (!boundaryMessageId) return
    const sessionRecord = await nextHost.db.sessions.get(nextHost.session.id)
    if (!sessionRecord) return
    const now = new Date().toISOString()
    await nextHost.db.sessions.update(nextHost.session.id, {
      updatedAt: now,
      metadata: {
        ...(sessionRecord.metadata ?? {}),
        [WEB_UI_CLEAR_AFTER_MESSAGE_ID]: boundaryMessageId,
        webUiClearAt: now,
      },
    })
  }

  async function sendPrompt() {
    const text = prompt.trim()
    if (!text) return
    try {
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
    } catch (error) {
      addRuntimeErrorToTimeline('Send failed', error)
    }
  }

  async function submitToRuntime(text: string) {
    if (!host || running) return
    const inputAttachments = attachments
    useAppStore.getState().addUserMessage(text, inputAttachments)
    stopRequestedRef.current = false
    setRunStartedAt(Date.now())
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
          await openFile(event.filePath, host, { reload: true })
        }
        if (event.type === 'file_delete_applied') {
          await refreshTree()
          removeDeletedTabs(event.filePath, event.isDirectory)
          await refreshMentionSources()
        }
      }
    } catch (error) {
      if (stopRequestedRef.current) {
        useAppStore.getState().addLocalSystemMessage('Run stopped', 'Interrupted by user.')
      } else {
        addRuntimeErrorToTimeline('Run failed', error)
      }
    } finally {
      useAppStore.getState().setRunning(false)
      stopRequestedRef.current = false
      setRunStartedAt(undefined)
      await refreshAttachmentHistory()
    }
  }

  function stopCurrentRun() {
    if (!host || !running) return
    stopRequestedRef.current = true
    host.session.interrupt('Stopped by web user.')
  }

  function addRuntimeErrorToTimeline(title: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    useAppStore.getState().addRuntimeEvent({
      type: 'runtime_error',
      message: `${title}: ${message}`,
      error: serializeError(error),
    })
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
        clearConversation: () => clearVisibleConversation(),
        applyModelSelection,
        openModelSelector: () => setModelSelectorFocusToken(token => token + 1),
        openFile: async path => {
          await openFile(path)
        },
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

  async function resolvePermission(decision: PermissionDecision, options: { allowAll?: boolean } = {}) {
    if (!host || !pendingPermission) return
    if (options.allowAll && decision.behavior === 'allow') allowAllPermissionsRef.current = true
    await host.session.resolvePermission(pendingPermission.requestId, decision)
    useAppStore.getState().clearPermission(decision)
  }

  function startFolderImport() {
    folderInputRef.current?.setAttribute('webkitdirectory', '')
    folderInputRef.current?.click()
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
        const max = Math.min(
          SIDEBAR_MAX_WIDTH,
          rect.width - ACTIVITY_RAIL_WIDTH - chatWidth - EDITOR_MIN_WIDTH - RESIZE_HANDLE_TOTAL_WIDTH,
        )
        const width = clamp(moveEvent.clientX - rect.left - ACTIVITY_RAIL_WIDTH, SIDEBAR_MIN_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, max))
        setSidebarWidth(width)
        localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width))
        return
      }
      const max = Math.min(
        CHAT_MAX_WIDTH,
        rect.width - ACTIVITY_RAIL_WIDTH - sidebarWidth - EDITOR_MIN_WIDTH - RESIZE_HANDLE_TOTAL_WIDTH,
      )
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
        <div className="topbar-actions">
          <button className="icon-button subtle-button" title="Settings">
            <Settings size={17} />
          </button>
          <button className="profile-button" title="Workspace profile">
            <UserCircle size={24} />
            <span>CW</span>
            <ChevronDown size={14} />
          </button>
        </div>
      </header>

      <main
        ref={layoutRef}
        className={resizingPane ? 'workspace-layout resizing' : 'workspace-layout'}
        style={layoutStyle}
      >
        <ActivityRail />
        <FileSidebar
          tree={visibleTree}
          filter={filter}
          loading={loading}
          selectedFile={selectedFile}
          canClear={Boolean(host && workspaceFiles.length > 0)}
          onFilterChange={setFilter}
          onCreateFile={() => void createFile()}
          onImportFiles={() => fileInputRef.current?.click()}
          onImportFolder={startFolderImport}
          onClearWorkspace={() => void clearWorkspace()}
          onOpenFile={(path, options) => void openFile(path, host, options)}
          onDeleteFile={path => void deleteFile(path)}
        />
        <input ref={fileInputRef} hidden type="file" multiple onChange={event => void importFiles(event.target.files)} />
        <input ref={folderInputRef} hidden type="file" multiple onChange={event => void importFiles(event.target.files)} />

        <div
          aria-label="Resize files sidebar"
          className={resizingPane === 'sidebar' ? 'resize-handle active' : 'resize-handle'}
          onPointerDown={event => startResize('sidebar', event)}
          role="separator"
          title="Drag to resize files sidebar"
        />

        <section className="editor-pane">
          <div className="editor-tabs">
            {visibleTabs.map(tab => {
              const tabBuffer = editorBuffers[tab.path]
              const tabDirty = tabBuffer ? tabBuffer.content !== tabBuffer.savedContent : false
              const tabClassName = [
                'editor-tab',
                tab.path === activeTabPath ? 'active' : '',
                tab.pinned ? 'pinned' : 'preview',
              ].filter(Boolean).join(' ')
              return (
                <button
                  className={tabClassName}
                  key={tab.path}
                  onClick={() => setActiveTabPath(tab.path)}
                  onContextMenu={event => openTabContextMenu(event, tab.path)}
                  onDoubleClick={() => pinTab(tab.path)}
                  title={tab.path}
                >
                  <FileIcon path={tab.path} />
                  <span>{tab.name}</span>
                  {tabDirty && <span className="dirty-dot mini" />}
                  <span
                    className="tab-close"
                    role="button"
                    tabIndex={0}
                    onClick={event => {
                      event.stopPropagation()
                      closeTab(tab.path)
                    }}
                    onKeyDown={event => {
                      if (event.key !== 'Enter' && event.key !== ' ') return
                      event.preventDefault()
                      event.stopPropagation()
                      closeTab(tab.path)
                    }}
                  >
                    <X size={13} />
                  </span>
                </button>
              )
            })}
            {overflowTabs.length > 0 && (
              <div className="editor-tab-overflow-wrap">
                <button
                  className="editor-tab overflow-tab"
                  onClick={event => {
                    event.stopPropagation()
                    setTabsOverflowOpen(open => !open)
                    setTabContextMenu(undefined)
                  }}
                  title={`${overflowTabs.length} hidden tabs`}
                >
                  ...
                </button>
                {tabsOverflowOpen && (
                  <div className="tab-overflow-menu" onClick={event => event.stopPropagation()}>
                    {overflowTabs.map(tab => {
                      const tabBuffer = editorBuffers[tab.path]
                      const tabDirty = tabBuffer ? tabBuffer.content !== tabBuffer.savedContent : false
                      return (
                        <button
                          className={tab.path === activeTabPath ? 'tab-overflow-item active' : 'tab-overflow-item'}
                          key={tab.path}
                          onClick={() => {
                            setActiveTabPath(tab.path)
                            setTabsOverflowOpen(false)
                          }}
                          onContextMenu={event => openTabContextMenu(event, tab.path)}
                          onDoubleClick={() => pinTab(tab.path)}
                          title={tab.path}
                        >
                          <FileIcon path={tab.path} />
                          <span>{tab.name}</span>
                          {!tab.pinned && <span className="preview-marker">preview</span>}
                          {tabDirty && <span className="dirty-dot mini" />}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
            <button className="editor-tab add-tab" onClick={() => void createFile()} title="New file">
              <Plus size={16} />
            </button>
          </div>

          <div className="editor-toolbar">
            <div className="file-title">
              <FileCode2 size={17} />
              <strong>{activeTabPath ?? 'No file selected'}</strong>
            </div>
            <button className="primary-button save-button" disabled={!activeTabPath || !dirty} onClick={() => void saveFile()}>
              <Save size={16} />
              Save
            </button>
          </div>

          {activeTabPath && activeBuffer ? (
            <CodeEditor
              path={activeTabPath}
              value={activeBuffer.content}
              lineEndings={activeBuffer.lineEndings}
              onChange={updateActiveEditorText}
              onStatusChange={setEditorStatus}
            />
          ) : (
            <div className="empty-editor">
              <FileCode2 size={26} />
              <span>Select or create a file</span>
            </div>
          )}

          <div className="editor-statusbar">
            <span>Ln {editorStatus.line}, Col {editorStatus.column}</span>
            <span>Spaces: 2</span>
            <span>UTF-8</span>
            <span>{activeBuffer?.lineEndings ?? editorStatus.lineEndings}</span>
            <span>{activeTabPath ? fileLanguage(activeTabPath) : editorStatus.language}</span>
            <span className="status-ok">No errors</span>
          </div>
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
          runStartedAt={runStartedAt}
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
          canClearSessionHistory={Boolean(host && !running)}
          onModelSelectionChange={applyModelSelection}
          onClearSessionHistory={() => void clearCurrentSessionHistory()}
          onPromptChange={setPrompt}
          onAtQueryChange={setAtMatch}
          onSelectAtSuggestion={selectAtSuggestion}
          onCommandQueryChange={setCommandMatch}
          onSelectCommandSuggestion={runSelectedCommand}
          onCompleteCommand={completeActiveCommand}
          onAttachFiles={(files, source) => void attachFiles(files, source)}
          onClearAttachment={clearAttachment}
          onSend={() => void sendPrompt()}
          onStop={stopCurrentRun}
          onResolvePermission={(decision, options) => void resolvePermission(decision, options)}
          onOpenFile={path => void openFile(path)}
        />
        {tabContextMenu && (
          <div
            className="tab-context-menu"
            onClick={event => event.stopPropagation()}
            style={{ left: tabContextMenu.x, top: tabContextMenu.y }}
          >
            <button onClick={() => closeTab(tabContextMenu.path)}>Close</button>
            <button onClick={() => closeOtherTabs(tabContextMenu.path)} disabled={openTabs.length <= 1}>Close Others</button>
            <button onClick={closeAllTabs} disabled={openTabs.length === 0}>Close All</button>
          </div>
        )}
      </main>
    </div>
  )
}

function ActivityRail() {
  return (
    <nav className="activity-rail" aria-label="Workspace navigation">
      <div className="rail-group">
        <button className="rail-button active" title="Files">
          <FileCode2 size={20} />
        </button>
        <button className="rail-button" title="Source control">
          <GitBranch size={20} />
        </button>
        <button className="rail-button" title="Run">
          <Play size={20} />
        </button>
        <button className="rail-button" title="Agents">
          <Bot size={20} />
        </button>
        <button className="rail-button" title="Help">
          <HelpCircle size={20} />
        </button>
      </div>
      <button className="rail-button" title="Status">
        <UserCircle size={20} />
      </button>
    </nav>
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

async function loadEditorFile(host: RuntimeHost, path: string): Promise<{
  path: string
  content: string
  lineEndings: 'LF' | 'CRLF'
} | undefined> {
  const fullPath = await host.workspace.resolvePath(path, host.workspace.cwd())
  const file = await host.workspace.readTextWithMetadata(fullPath)
  if (!file.exists) return undefined
  return {
    path: fullPath,
    content: file.content,
    lineEndings: file.lineEndings ?? 'LF',
  }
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

function partitionVisibleTabs(
  tabs: EditorTab[],
  activePath: string | undefined,
  limit: number,
): { visibleTabs: EditorTab[]; overflowTabs: EditorTab[] } {
  if (tabs.length <= limit) return { visibleTabs: tabs, overflowTabs: [] }
  const activeTab = tabs.find(tab => tab.path === activePath)
  const visible = activeTab && tabs.findIndex(tab => tab.path === activeTab.path) >= limit - 1
    ? [...tabs.slice(0, Math.max(0, limit - 2)), activeTab]
    : tabs.slice(0, limit - 1)
  const visiblePaths = new Set(visible.map(tab => tab.path))
  return {
    visibleTabs: visible,
    overflowTabs: tabs.filter(tab => !visiblePaths.has(tab.path)),
  }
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

function readStoredTabs(): EditorTab[] {
  return parseEditorTabs(localStorage.getItem(OPEN_TABS_KEY))
}

function readStoredActivePath(): string | undefined {
  return localStorage.getItem(ACTIVE_TAB_KEY) ?? undefined
}

function clearAfterMessageIdFromMetadata(metadata?: Record<string, unknown>): string | undefined {
  const value = metadata?.[WEB_UI_CLEAR_AFTER_MESSAGE_ID]
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function sameAttachment(left: RuntimeAttachment, right: RuntimeAttachment): boolean {
  if (left === right) return true
  const leftHash = attachmentContentHash(left)
  const rightHash = attachmentContentHash(right)
  if (leftHash && rightHash) return leftHash === rightHash
  return attachmentKey(left) === attachmentKey(right)
}

function appendUniqueAttachments(
  current: RuntimeAttachment[],
  next: RuntimeAttachment[],
): RuntimeAttachment[] {
  const out = [...current]
  for (const attachment of next) {
    if (!out.some(existing => sameAttachment(existing, attachment))) out.push(attachment)
  }
  return out
}

function isSameOrChildPath(path: string, base: string): boolean {
  const normalizedPath = normalizeWorkspacePath(path)
  const normalizedBase = normalizeWorkspacePath(base)
  return normalizedPath === normalizedBase || normalizedPath.startsWith(`${normalizedBase}/`)
}

function normalizeWorkspacePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '')
}

function attachmentContentHash(attachment: RuntimeAttachment): string | undefined {
  const metadata = attachment.metadata ?? {}
  const hash = metadata.contentHash ?? metadata.hash
  return typeof hash === 'string' && hash.length > 0 ? hash : undefined
}

function attachmentKey(attachment: RuntimeAttachment): string {
  const metadata = attachment.metadata ?? {}
  const source = typeof metadata.source === 'string' ? metadata.source : ''
  const attachmentId = typeof metadata.attachmentId === 'string' ? metadata.attachmentId : ''
  const path = typeof metadata.path === 'string' ? metadata.path : ''
  const lastModified = typeof metadata.lastModified === 'number' ? String(metadata.lastModified) : ''
  const contentHash = attachmentContentHash(attachment) ?? ''
  const size = typeof metadata.size === 'number' ? String(metadata.size) : ''
  return [
    attachment.type,
    attachment.name ?? '',
    attachment.mimeType ?? '',
    attachment.uri ?? '',
    source,
    attachmentId,
    path,
    contentHash,
    size,
    lastModified,
    attachment.data?.byteLength ?? '',
  ].join('\u0000')
}

async function clearSessionAttachments(host: RuntimeHost, sessionId: string): Promise<void> {
  const records = await host.db.attachments.toArray()
  for (const record of records) {
    if (!record.sessions.includes(sessionId) && record.sessionId !== sessionId) continue
    const remainingSessions = record.sessions.filter(id => id !== sessionId)
    if (remainingSessions.length === 0) {
      await host.db.attachments.delete(record.id)
      continue
    }
    await host.db.attachments.update(record.id, {
      sessionId: record.sessionId === sessionId ? remainingSessions[0] : record.sessionId,
      sessions: remainingSessions,
      updatedAt: new Date().toISOString(),
    })
  }
}

function serializeError(error: unknown): unknown {
  if (!(error instanceof Error)) return error
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
  }
}
