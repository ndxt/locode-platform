import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  Settings,
  UserCircle,
} from 'lucide-react'
import type {
  AgentStreamEvent,
  DirEntry,
  PermissionDecision,
  RuntimeMessage,
  RuntimeAttachment,
  ThinkingRuntimeOptions,
} from '@local/claude-code-agent-runtime/browser'
import type { WebAttachmentRecord } from '@local/claude-code-agent-web'
import {
  applyCommandSuggestionText,
  buildAtSuggestions,
  buildCommandSuggestions,
  ChatPanel,
  createEditorTab,
  createWebUiEventBus,
  EditorPane,
  FileSidebar,
  fileNameFromPath,
  getCommandArgumentHint,
  getLatestContextUsage,
  InstructionsSidebar,
  insertAtMention,
  normalizeSelection,
  parseWebCommand,
  pinEditorTab,
  providerModels,
  runWebCommand,
  SkillSidebar,
  transcriptToTimelineItems,
  upsertEditorTab,
  WEB_UI_CLEAR_AFTER_MESSAGE_ID,
  WorkbenchLayout,
  type ActivityPane,
  type AtMentionMatch,
  type AtSuggestion,
  type CodeEditorStatus,
  type CommandRunnerContext,
  type CommandMatch,
  type CommandSuggestion,
  type EditorTab,
  type FileOpenOptions,
  type FileNode,
  type InstructionFileStatus,
  type ChatSessionSummary,
  type ModelOptions,
  type ModelSelection,
  type SkillSidebarItem,
  type ThinkingEffortOption,
  type WebUiEvent,
} from '@local/claude-code-agent-web-ui'
import {
  createRuntimeHost,
  listRuntimeAttachmentHistory,
  runtimeAttachmentsFromFiles,
  type RuntimeHost,
} from './runtimeHost.js'
import {
  listBrowserWorkspaceSkills,
  type BrowserWorkspaceSkill,
} from '@local/claude-code-agent-web'
import { useAppStore } from './store.js'
import { loadModelOptions } from './modelOptions.js'
import {
  ACTIVITY_RAIL_WIDTH,
  CHAT_MAX_WIDTH,
  CHAT_MIN_WIDTH,
  CHAT_WIDTH_KEY,
  EDITOR_MIN_WIDTH,
  RESIZE_HANDLE_TOTAL_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_WIDTH_KEY,
  VISIBLE_TAB_LIMIT,
  clamp,
  persistModelSelection,
  persistOpenTabs,
  persistSubagentsEnabled,
  persistThinkingEffort,
  persistThinkingEnabled,
  readStoredActivePath,
  readStoredNumber,
  readStoredSubagentsEnabled,
  readStoredThinkingEffort,
  readStoredThinkingEnabled,
  readStoredTabs,
} from './app/storagePrefs.js'
import { appendUniqueAttachments, clearSessionAttachments, sameAttachment } from './app/attachments.js'
import {
  fallbackSessionTitle,
  sanitizeGeneratedTitle,
  sessionRecordsToSummaries,
  titleSourceFromRecord,
  WEB_UI_TITLE_METADATA,
  WEB_UI_TITLE_SOURCE_METADATA,
  type WebUiTitleSource,
} from './app/sessions.js'
import { isSameOrChildPath, loadEditorFile, loadTree } from './app/workspaceFiles.js'
import { buildComposerStatusItems, partitionVisibleTabs } from './app/viewModels.js'
import {
  importSkillZipFiles,
  type SkillZipBatchImportResult,
} from './app/skillImports.js'
import { permissionScopeForTool, shouldAutoAllowPermission } from './app/permissions.js'
import { contextRuntimeOptionsForSelection } from './app/contextBudget.js'

interface EditorBuffer {
  content: string
  savedContent: string
  lineEndings: 'LF' | 'CRLF'
}

interface FileRevealRequest {
  path: string
  token: number
}

const AGENTS_FILE_PATH = '/workspace/.claude/AGENTS.md'

type RuntimeFileOpenEvent = Extract<AgentStreamEvent, {
  type: 'file_edit_applied' | 'file_write_applied'
}>
type RuntimeFileChangeEvent = Extract<AgentStreamEvent, {
  type: 'file_edit_applied' | 'file_write_applied' | 'file_delete_applied' | 'directory_create_applied'
}>

export function shouldOpenRuntimeEventFile(event: AgentStreamEvent): event is RuntimeFileOpenEvent {
  return event.type === 'file_edit_applied' || event.type === 'file_write_applied'
}

export function runtimeFileChangeEvents(event: AgentStreamEvent): RuntimeFileChangeEvent[] {
  if (isRuntimeFileChangeEvent(event)) return [event]
  if (event.type === 'subagent_event') return runtimeFileChangeEvents(event.event)
  return []
}

function isRuntimeFileChangeEvent(event: AgentStreamEvent): event is RuntimeFileChangeEvent {
  return event.type === 'file_edit_applied' ||
    event.type === 'file_write_applied' ||
    event.type === 'file_delete_applied' ||
    event.type === 'directory_create_applied'
}

function runtimeFileChangePath(event: RuntimeFileChangeEvent): string {
  return event.type === 'directory_create_applied' ? event.path : event.filePath
}

export function WebAppShell() {
  const [host, setHost] = useState<RuntimeHost>()
  const [hostGeneration, setHostGeneration] = useState(0)
  const [hostStatus, setHostStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([])
  const [runStartedAt, setRunStartedAt] = useState<number | undefined>()
  const [runElapsedOffsetMs, setRunElapsedOffsetMs] = useState(0)
  const [tree, setTree] = useState<FileNode[]>([])
  const [workspaceFiles, setWorkspaceFiles] = useState<DirEntry[]>([])
  const [attachmentHistory, setAttachmentHistory] = useState<WebAttachmentRecord[]>([])
  const [openTabs, setOpenTabs] = useState<EditorTab[]>(() => readStoredTabs())
  const [activeTabPath, setActiveTabPath] = useState<string | undefined>(() => readStoredActivePath())
  const [fileRevealRequest, setFileRevealRequest] = useState<FileRevealRequest>()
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
  const [subagentsEnabled, setSubagentsEnabled] = useState(() => readStoredSubagentsEnabled())
  const [chatMode, setChatMode] = useState<'assistant' | 'design'>('assistant')
  const [thinkingEnabled, setThinkingEnabled] = useState(() => readStoredThinkingEnabled())
  const [thinkingEffort, setThinkingEffort] = useState<ThinkingEffortOption>(() => readStoredThinkingEffort())
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [activeActivity, setActiveActivity] = useState<ActivityPane>('files')
  const [workspaceSkills, setWorkspaceSkills] = useState<BrowserWorkspaceSkill[]>([])
  const [skillFilter, setSkillFilter] = useState('')
  const [skillsLoading, setSkillsLoading] = useState(true)
  const [skillImporting, setSkillImporting] = useState(false)
  const [skillsError, setSkillsError] = useState<string>()
  const [instructionsContent, setInstructionsContent] = useState('')
  const [instructionsSavedContent, setInstructionsSavedContent] = useState('')
  const [instructionsExists, setInstructionsExists] = useState(false)
  const [instructionsStatus, setInstructionsStatus] = useState<InstructionFileStatus>('missing')
  const [instructionsError, setInstructionsError] = useState<string>()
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
  const skillZipInputRef = useRef<HTMLInputElement | null>(null)
  const layoutRef = useRef<HTMLElement | null>(null)
  const allowedPermissionScopesRef = useRef<Set<string>>(new Set())
  const stopRequestedRef = useRef(false)
  const sessionTargetRef = useRef<{ sessionId?: string; resume: boolean }>({ resume: true })
  const runStartedAtRef = useRef<number | undefined>(undefined)
  const runElapsedOffsetMsRef = useRef(0)
  const hostRef = useRef<RuntimeHost | undefined>(undefined)
  const workspaceRefreshTimerRef = useRef<number | undefined>(undefined)
  const workspaceRefreshInFlightRef = useRef(false)
  const workspaceRefreshPromiseRef = useRef<Promise<void> | undefined>(undefined)
  const workspaceRefreshDirtyRef = useRef(false)
  const pendingWorkspaceChangesRef = useRef<RuntimeFileChangeEvent[]>([])
  const bus = useMemo(() => createWebUiEventBus(), [])
  const timelineItems = useAppStore(state => state.timelineItems)
  const rawEvents = useAppStore(state => state.rawEvents)
  const pendingPermission = useAppStore(state => state.pendingPermission)
  const running = useAppStore(state => state.running)
  const currentSessionTitle = sessions.find(session => session.active)?.title ?? 'New session'
  const activeBuffer = activeTabPath ? editorBuffers[activeTabPath] : undefined
  const selectedFile = activeTabPath
  const editorText = activeBuffer?.content ?? ''
  const savedText = activeBuffer?.savedContent ?? ''
  const dirty = activeBuffer ? editorText !== savedText : false
  const skillItems: SkillSidebarItem[] = workspaceSkills
  const { visibleTabs, overflowTabs } = useMemo(
    () => partitionVisibleTabs(openTabs, activeTabPath, VISIBLE_TAB_LIMIT),
    [activeTabPath, openTabs],
  )
  const tabDirtyPaths = useMemo(() => new Set(openTabs.flatMap(tab => {
    const buffer = editorBuffers[tab.path]
    return buffer && buffer.content !== buffer.savedContent ? [tab.path] : []
  })), [editorBuffers, openTabs])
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
  const runtimeContextOptions = useMemo(
    () => contextRuntimeOptionsForSelection(modelOptions, modelSelection),
    [modelOptions, modelSelection],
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

  const refreshSkillList = useCallback(async (nextHost = host) => {
    if (!nextHost) return
    setSkillsLoading(true)
    try {
      setWorkspaceSkills(await listBrowserWorkspaceSkills({
        workspace: nextHost.workspace,
        cwd: nextHost.workspace.cwd(),
      }))
      setSkillsError(undefined)
    } catch (error) {
      setSkillsError(error instanceof Error ? error.message : String(error))
    } finally {
      setSkillsLoading(false)
    }
  }, [host])

  const refreshInstructions = useCallback(async (nextHost = host) => {
    if (!nextHost) return
    try {
      const source = await nextHost.workspace.readTextWithMetadata(AGENTS_FILE_PATH)
      if (!source.exists) {
        setInstructionsContent('')
        setInstructionsSavedContent('')
        setInstructionsExists(false)
        setInstructionsStatus('missing')
        setInstructionsError(undefined)
        return
      }
      setInstructionsContent(source.content)
      setInstructionsSavedContent(source.content)
      setInstructionsExists(true)
      setInstructionsStatus('saved')
      setInstructionsError(undefined)
    } catch (error) {
      setInstructionsStatus('error')
      setInstructionsError(error instanceof Error ? error.message : String(error))
    }
  }, [host])

  const refreshAttachmentHistory = useCallback(async (nextHost = host) => {
    if (!nextHost) return
    setAttachmentHistory(await listRuntimeAttachmentHistory(nextHost))
  }, [host])

  useEffect(() => {
    hostRef.current = host
  }, [host])

  useEffect(() => () => {
    if (workspaceRefreshTimerRef.current !== undefined) {
      window.clearTimeout(workspaceRefreshTimerRef.current)
      workspaceRefreshTimerRef.current = undefined
    }
  }, [])

  const openFile = useCallback(async (
    path: string,
    nextHost = host,
    options: FileOpenOptions = {},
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
    if (options.activate !== false) {
      setActiveTabPath(loaded.path)
      if (options.revealInFileTree) {
        setFileRevealRequest(current => ({
          path: loaded.path,
          token: (current?.token ?? 0) + 1,
        }))
      }
    }
    return true
  }, [host])

  useEffect(() => bus.subscribe(event => {
    void handleWebUiEvent(event)
  }))

  useEffect(() => {
    persistOpenTabs(openTabs, activeTabPath)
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
    const sessionTarget = sessionTargetRef.current
    setHostStatus('loading')
    setLoading(true)
    void createRuntimeHost({
      ...modelSelection,
      sessionId: sessionTarget.sessionId,
      resume: sessionTarget.resume,
      subagentsEnabled,
      subagentAvailableModels: providerModels(modelOptions, modelSelection.provider),
      thinking: resolveThinkingOptions(thinkingEnabled, thinkingEffort),
      context: runtimeContextOptions,
      allowAllPermissions: request => shouldAutoAllowPermission(allowedPermissionScopesRef.current, request),
    }).then(async nextHost => {
      if (disposed) {
        await nextHost.session.dispose()
        await nextHost.runtime.dispose()
        return
      }
      activeHost = nextHost
      sessionTargetRef.current = { sessionId: nextHost.session.id, resume: true }
      await ensureSessionRecord(nextHost)
      setHost(nextHost)
      setHostStatus('ready')
      setLoading(false)
      await refreshTree(nextHost)
      await refreshSkillList(nextHost)
      await refreshInstructions(nextHost)
      await refreshAttachmentHistory(nextHost)
      await refreshSessionList(nextHost)
      await restoreConversation(nextHost)
      const restored = await restoreTabs(nextHost)
      if (!restored) await openFile('/workspace/README.md', nextHost, { reload: true })
    }).catch(error => {
      console.error('Failed to create runtime host', error)
      if (!disposed) {
        setHostStatus('error')
        setLoading(false)
        setSkillsLoading(false)
        setInstructionsStatus('error')
        setInstructionsError(error instanceof Error ? error.message : String(error))
      }
    })
    return () => {
      disposed = true
      void activeHost?.session.dispose()
      void activeHost?.runtime.dispose()
    }
  }, [
    hostGeneration,
    modelSelection.provider,
    modelSelection.model,
    runtimeContextOptions,
    subagentsEnabled,
    thinkingEnabled,
    thinkingEffort,
  ])

  async function restoreTabs(nextHost: RuntimeHost): Promise<boolean> {
    const storedTabs = readStoredTabs()
    if (storedTabs.length === 0) return false
    const activePath = readStoredActivePath()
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

  async function ensureSessionRecord(nextHost: RuntimeHost): Promise<void> {
    const sessionId = nextHost.session.id
    const existing = await nextHost.db.sessions.get(sessionId)
    if (existing) return
    const now = new Date().toISOString()
    await nextHost.db.sessions.put({
      sessionId,
      cwd: nextHost.workspace.cwd(),
      createdAt: now,
      updatedAt: now,
      messageCount: 0,
      model: nextHost.model,
      provider: nextHost.provider,
      metadata: {
        provider: nextHost.provider,
        model: nextHost.model,
      },
      messages: [],
    })
  }

  async function refreshSessionList(nextHost = host): Promise<void> {
    if (!nextHost) {
      setSessions([])
      return
    }
    const records = await nextHost.db.sessions.toArray()
    setSessions(sessionRecordsToSummaries(records, nextHost.workspace.cwd(), nextHost.session.id))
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
    if (isInstructionsWorkspacePath(activeTabPath)) {
      setInstructionsContent(activeBuffer.content)
      setInstructionsSavedContent(activeBuffer.content)
      setInstructionsExists(true)
      setInstructionsStatus('saved')
      setInstructionsError(undefined)
      await refreshMentionSources()
    }
    if (isSkillWorkspacePath(activeTabPath)) {
      await host.session.refreshSkills()
      await refreshSkillList()
    }
  }

  async function createFile() {
    if (!host) return
    const name = window.prompt('File path', 'src/new-file.ts')
    if (!name) return
    const path = await host.workspace.resolvePath(name, host.workspace.cwd())
    await host.workspace.writeTextAtomic(path, '', { createDirs: true })
    await refreshTree()
    if (isInstructionsWorkspacePath(path)) await refreshInstructions(host)
    if (isSkillWorkspacePath(path)) {
      await host.session.refreshSkills()
      await refreshSkillList()
    }
    await openFile(path, host, { reload: true, pinned: true })
  }

  async function importFiles(files: FileList | null) {
    if (!host || !files?.length) return
    let importedSkillFiles = false
    let importedInstructionsFile = false
    for (const file of Array.from(files)) {
      const webkitPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath
      const path = webkitPath || file.name
      await host.workspace.writeTextAtomic(path, await file.text(), { createDirs: true })
      importedSkillFiles ||= isSkillWorkspacePath(path)
      importedInstructionsFile ||= isInstructionsWorkspacePath(path)
    }
    await refreshTree()
    await refreshMentionSources()
    if (importedInstructionsFile) await refreshInstructions(host)
    if (importedSkillFiles) {
      await host.session.refreshSkills()
      await refreshSkillList()
    }
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (folderInputRef.current) folderInputRef.current.value = ''
  }

  async function clearWorkspace() {
    if (!host) return
    if (!host.workspace.deleteFile) return
    const rootEntries = await host.workspace.listDir(host.workspace.cwd())
    const deleteEntries = rootEntries.filter(entry => entry.name !== '.claude')
    const itemCount = deleteEntries.length
    const confirmed = window.confirm(
      `Clear ${itemCount} top-level workspace item${itemCount === 1 ? '' : 's'} outside .claude from IndexedDB? This cannot be undone.`,
    )
    if (!confirmed) return
    const deletedPaths = deleteEntries.map(entry => entry.path)
    for (const entry of deleteEntries) {
      await host.workspace.deleteFile(entry.path, { recursive: entry.isDirectory })
    }
    removeDeletedWorkspaceEntries(deletedPaths)
    setFilter('')
    await refreshTree()
    await refreshMentionSources()
    await host.session.refreshSkills()
    await refreshSkillList()
    await refreshInstructions(host)
    useAppStore.getState().addLocalSystemMessage('Workspace cleared', 'All files outside .claude were removed from IndexedDB.')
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
    if (isInstructionsWorkspacePath(path)) await refreshInstructions(host)
    if (isSkillWorkspacePath(path)) {
      await host.session.refreshSkills()
      await refreshSkillList()
    }
  }

  async function importSkillZip(files: FileList | null) {
    if (!host || !files?.length) return
    const selectedFiles = Array.from(files)
    setSkillImporting(true)
    setSkillsError(undefined)
    try {
      const summary = await importSkillZipFiles({
        workspace: host.workspace,
        cwd: host.workspace.cwd(),
        files: selectedFiles,
        confirmOverwrite: ({ fileName, message }) => window.confirm(
          `${fileName}: ${message}\n\nOverwrite this Skill?`,
        ),
      })
      if (summary.imported.length > 0) {
        setActiveActivity('skills')
        await refreshAfterSkillMutation(host)
      }
      if (summary.failed.length > 0) setSkillsError(formatSkillImportFailures(summary))
      useAppStore.getState().addLocalSystemMessage(
        skillImportSummaryTitle(summary),
        skillImportSummaryDetail(summary),
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setSkillsError(message)
      useAppStore.getState().addLocalSystemMessage('Skill import failed', message)
    } finally {
      setSkillImporting(false)
      if (skillZipInputRef.current) skillZipInputRef.current.value = ''
    }
  }

  async function deleteSkill(path: string, isDirectory: boolean, name: string) {
    if (!host || !host.workspace.deleteFile) return
    const affectedTabs = openTabs
      .filter(tab => isDirectory ? isSameOrChildPath(tab.path, path) : tab.path === path)
      .map(tab => tab.path)
    if (!window.confirm(`Delete Skill "${name}" from the browser workspace? This cannot be undone.`)) return
    if (affectedTabs.length > 0 && !confirmCloseTabs(affectedTabs)) return
    await host.workspace.deleteFile(path, { recursive: isDirectory })
    removeDeletedTabs(path, isDirectory)
    await refreshAfterSkillMutation(host)
    useAppStore.getState().addLocalSystemMessage('Skill deleted', `${name} was removed from the workspace.`)
  }

  function updateInstructionsDraft(value: string) {
    setInstructionsContent(value)
    setInstructionsError(undefined)
    setInstructionsStatus(value === instructionsSavedContent ? (instructionsExists ? 'saved' : 'missing') : 'dirty')
  }

  async function refreshInstructionsFromUser() {
    if (instructionsStatus === 'dirty') {
      const confirmed = window.confirm('Discard unsaved AGENTS.md changes and reload from the workspace?')
      if (!confirmed) return
    }
    await refreshInstructions()
  }

  async function saveInstructions(nextHost = host): Promise<boolean> {
    if (!nextHost) return false
    const path = await nextHost.workspace.resolvePath(AGENTS_FILE_PATH, nextHost.workspace.cwd())
    const openBuffer = editorBuffers[path]
    if (
      openBuffer &&
      openBuffer.content !== openBuffer.savedContent &&
      openBuffer.content !== instructionsContent
    ) {
      const confirmed = window.confirm('AGENTS.md is open with unsaved editor changes. Overwrite them with the sidebar content?')
      if (!confirmed) return false
    }

    setInstructionsStatus('saving')
    setInstructionsError(undefined)
    try {
      await nextHost.workspace.writeTextAtomic(path, instructionsContent, {
        createDirs: true,
        lineEndings: openBuffer?.lineEndings ?? 'LF',
      })
      setInstructionsSavedContent(instructionsContent)
      setInstructionsExists(true)
      setInstructionsStatus('saved')
      setInstructionsError(undefined)
      if (openBuffer) {
        setEditorBuffers(prev => ({
          ...prev,
          [path]: {
            ...openBuffer,
            content: instructionsContent,
            savedContent: instructionsContent,
          },
        }))
      }
      await refreshTree(nextHost)
      await refreshMentionSources(nextHost)
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setInstructionsStatus('error')
      setInstructionsError(message)
      useAppStore.getState().addLocalSystemMessage('AGENTS.md save failed', message)
      return false
    }
  }

  async function openInstructions() {
    if (!host) return
    if (instructionsStatus === 'dirty') {
      const confirmed = window.confirm('Save AGENTS.md before opening it in the editor?')
      if (!confirmed) return
      const saved = await saveInstructions(host)
      if (!saved) return
    } else if (!instructionsExists) {
      const path = await host.workspace.resolvePath(AGENTS_FILE_PATH, host.workspace.cwd())
      await host.workspace.writeTextAtomic(path, '', { createDirs: true })
      setInstructionsContent('')
      setInstructionsSavedContent('')
      setInstructionsExists(true)
      setInstructionsStatus('saved')
      setInstructionsError(undefined)
      await refreshTree(host)
      await refreshMentionSources(host)
    }
    await openFile(AGENTS_FILE_PATH, host, { reload: true, pinned: true })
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
    if (isInstructionsWorkspacePath(activeTabPath)) updateInstructionsDraft(value)
  }

  function closeTab(path: string) {
    closeTabs([path])
  }

  function removeTab(path: string) {
    closeTabs([path])
  }

  function removeDeletedTabs(path: string, isDirectory: boolean) {
    const shouldRemove = (candidate: string) => isDirectory ? isSameOrChildPath(candidate, path) : candidate === path
    setOpenTabs(currentTabs => {
      const remainingTabs = currentTabs.filter(tab => !shouldRemove(tab.path))
      if (remainingTabs.length === currentTabs.length) return currentTabs
      setActiveTabPath(current => current && remainingTabs.some(tab => tab.path === current)
        ? current
        : remainingTabs.at(-1)?.path)
      setTabContextMenu(undefined)
      setTabsOverflowOpen(false)
      return remainingTabs
    })
    setEditorBuffers(prev => {
      const removedPaths = Object.keys(prev).filter(shouldRemove)
      if (removedPaths.length === 0) return prev
      const next = { ...prev }
      for (const removedPath of removedPaths) delete next[removedPath]
      return next
    })
  }

  function removeDeletedWorkspaceEntries(paths: string[]) {
    if (paths.length === 0) return
    const remainingTabs = openTabs.filter(tab => !paths.some(path => isSameOrChildPath(tab.path, path)))
    const nextActive = activeTabPath && remainingTabs.some(tab => tab.path === activeTabPath)
      ? activeTabPath
      : remainingTabs.at(-1)?.path
    setOpenTabs(remainingTabs)
    setEditorBuffers(prev => {
      const next = { ...prev }
      for (const tab of openTabs) {
        if (paths.some(path => isSameOrChildPath(tab.path, path))) delete next[tab.path]
      }
      return next
    })
    setActiveTabPath(nextActive)
    setEditorStatus({ line: 1, column: 1, language: 'Plain Text', lineEndings: 'LF' })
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

  function queueWorkspaceRefresh(changes: RuntimeFileChangeEvent[]) {
    pendingWorkspaceChangesRef.current.push(...changes)
    workspaceRefreshDirtyRef.current = true
    scheduleWorkspaceRefresh()
  }

  function scheduleWorkspaceRefresh(delayMs = 120) {
    if (workspaceRefreshTimerRef.current !== undefined) return
    workspaceRefreshTimerRef.current = window.setTimeout(() => {
      workspaceRefreshTimerRef.current = undefined
      void flushWorkspaceRefresh()
    }, delayMs)
  }

  async function flushWorkspaceRefresh(nextHost = hostRef.current) {
    if (workspaceRefreshTimerRef.current !== undefined) {
      window.clearTimeout(workspaceRefreshTimerRef.current)
      workspaceRefreshTimerRef.current = undefined
    }
    if (workspaceRefreshInFlightRef.current) {
      workspaceRefreshDirtyRef.current = true
      await workspaceRefreshPromiseRef.current
      if (pendingWorkspaceChangesRef.current.length > 0 || workspaceRefreshDirtyRef.current) {
        await flushWorkspaceRefresh(nextHost)
      }
      return
    }
    const changes = pendingWorkspaceChangesRef.current.splice(0)
    if (!workspaceRefreshDirtyRef.current && changes.length === 0) return
    workspaceRefreshDirtyRef.current = false
    if (!nextHost) return

    workspaceRefreshInFlightRef.current = true
    workspaceRefreshPromiseRef.current = (async () => {
      await refreshTree(nextHost)
      await refreshMentionSources(nextHost)
      const shouldRefreshInstructions = changes.some(change => isInstructionsWorkspacePath(runtimeFileChangePath(change)))
      const shouldRefreshSkills = changes.some(change => isSkillWorkspacePath(runtimeFileChangePath(change)))
      if (shouldRefreshInstructions) await refreshInstructions(nextHost)
      if (shouldRefreshSkills) await refreshSkillList(nextHost)
      for (const fileEvent of changes) {
        if (fileEvent.type === 'file_delete_applied') removeDeletedTabs(fileEvent.filePath, fileEvent.isDirectory)
      }
      const revealChange = changes.find(change => change.type !== 'file_delete_applied')
      if (revealChange) {
        setFileRevealRequest(current => ({
          path: runtimeFileChangePath(revealChange),
          token: (current?.token ?? 0) + 1,
        }))
      }
    })()
    try {
      await workspaceRefreshPromiseRef.current
    } finally {
      workspaceRefreshInFlightRef.current = false
      workspaceRefreshPromiseRef.current = undefined
      if (pendingWorkspaceChangesRef.current.length > 0 || workspaceRefreshDirtyRef.current) {
        scheduleWorkspaceRefresh(0)
      }
    }
  }

  async function refreshAfterSkillMutation(nextHost = host) {
    if (!nextHost) return
    await nextHost.session.refreshSkills()
    await refreshTree(nextHost)
    await refreshMentionSources(nextHost)
    await refreshSkillList(nextHost)
  }

  function applyModelSelection(selection: ModelSelection) {
    const normalized = normalizeSelection(selection, modelOptions)
    persistModelSelection(normalized)
    setModelSelection(normalized)
  }

  function applySubagentsEnabled(enabled: boolean) {
    persistSubagentsEnabled(enabled)
    setSubagentsEnabled(enabled)
  }

  function applyThinkingEnabled(enabled: boolean) {
    persistThinkingEnabled(enabled)
    setThinkingEnabled(enabled)
  }

  function applyThinkingEffort(effort: ThinkingEffortOption) {
    persistThinkingEffort(effort)
    setThinkingEffort(effort)
  }

  function prepareSessionHostReload(target: { sessionId?: string; resume: boolean }) {
    sessionTargetRef.current = target
    setPrompt('')
    setAttachments([])
    setAtMatch(undefined)
    setCommandMatch(undefined)
    setAttachmentHistory([])
    allowedPermissionScopesRef.current.clear()
    useAppStore.getState().clearConversation()
    setHost(undefined)
    setHostStatus('loading')
    setLoading(true)
    setHostGeneration(value => value + 1)
  }

  async function createNewSession(): Promise<void> {
    if (running) return
    prepareSessionHostReload({ resume: false })
  }

  async function selectSession(sessionId: string): Promise<void> {
    if (running || host?.session.id === sessionId) return
    prepareSessionHostReload({ sessionId, resume: true })
  }

  async function renameSession(sessionId: string, title: string): Promise<void> {
    if (!host || running) return
    const nextTitle = title.trim()
    if (!nextTitle) return
    const record = await host.db.sessions.get(sessionId)
    if (!record) return
    await host.db.sessions.update(sessionId, {
      updatedAt: new Date().toISOString(),
      metadata: {
        ...(record.metadata ?? {}),
        [WEB_UI_TITLE_METADATA]: nextTitle,
        [WEB_UI_TITLE_SOURCE_METADATA]: 'user',
      },
    })
    await refreshSessionList(host)
  }

  async function deleteSession(sessionId: string): Promise<void> {
    if (!host || running) return
    const record = await host.db.sessions.get(sessionId)
    const title = record ? sessionRecordsToSummaries([record], host.workspace.cwd(), sessionId)[0]?.title : sessionId
    const confirmed = window.confirm(`Delete session "${title ?? sessionId}"? This removes its local transcript.`)
    if (!confirmed) return

    await host.db.sessions.delete(sessionId)
    await clearSessionAttachments(host, sessionId)
    await clearSessionScopedRuntimeData(host, sessionId)

    if (sessionId !== host.session.id) {
      await refreshSessionList(host)
      return
    }

    const remaining = sessionRecordsToSummaries(await host.db.sessions.toArray(), host.workspace.cwd(), undefined)
    prepareSessionHostReload(
      remaining[0]
        ? { sessionId: remaining[0].sessionId, resume: true }
        : { resume: false },
    )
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
      await clearSessionScopedRuntimeData(host, sessionId)

      setPrompt('')
      setAttachments([])
      setAttachmentHistory([])
      setAtMatch(undefined)
      setCommandMatch(undefined)
      allowedPermissionScopesRef.current.clear()
      useAppStore.getState().clearConversation()
      setHost(undefined)
      setHostStatus('loading')
      setLoading(true)
      setHostGeneration(value => value + 1)
      await refreshSessionList(host)
    } catch (error) {
      addRuntimeErrorToTimeline('Clear session failed', error)
    }
  }

  async function clearSessionScopedRuntimeData(nextHost: RuntimeHost, sessionId: string): Promise<void> {
    await nextHost.db.sidechains.where('sessionId').equals(sessionId).delete()
    await nextHost.db.agentMetadata.where('sessionId').equals(sessionId).delete()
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
    const shouldGenerateTitle = await shouldGenerateSessionTitle(host)
    useAppStore.getState().addUserMessage(text, inputAttachments)
    stopRequestedRef.current = false
    startRunTimer()
    useAppStore.getState().setRunning(true)
    let completedWithoutError = false
    try {
      const input = inputAttachments.length > 0
        ? { text, attachments: inputAttachments, metadata: { source: 'web' } }
        : text
      setAttachments([])
      for await (const event of host.session.send(input)) {
        useAppStore.getState().addRuntimeEvent(event)
        if (event.type === 'result') completedWithoutError = !event.isError
        if (event.type === 'permission_request') pauseRunTimer()
        if (event.type === 'permission_resolved') resumeRunTimer()
        const fileChangeEvents = runtimeFileChangeEvents(event)
        if (fileChangeEvents.length > 0) {
          queueWorkspaceRefresh(fileChangeEvents)
          if (shouldOpenRuntimeEventFile(event)) {
            await openFile(event.filePath, host, { reload: true, revealInFileTree: true })
          }
        }
      }
      if (shouldGenerateTitle && completedWithoutError) {
        await generateAndPersistSessionTitle(host, text)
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
      stopRunTimer()
      await flushWorkspaceRefresh(host)
      await refreshAttachmentHistory()
      await refreshSessionList()
    }
  }

  async function shouldGenerateSessionTitle(nextHost: RuntimeHost): Promise<boolean> {
    const record = await nextHost.db.sessions.get(nextHost.session.id)
    if (record && titleSourceFromRecord(record)) return false
    return (await nextHost.session.getMessages()).length === 0
  }

  async function generateAndPersistSessionTitle(nextHost: RuntimeHost, userText: string): Promise<void> {
    let title = fallbackSessionTitle(userText)
    let source: WebUiTitleSource = 'fallback'
    try {
      const generated = await requestGeneratedSessionTitle({
        provider: modelSelection.provider,
        model: modelSelection.model,
        userText,
        messages: await nextHost.session.getMessages(),
      })
      if (generated) {
        title = generated
        source = 'ai'
      }
    } catch {
      source = 'fallback'
    }
    await persistSessionTitle(nextHost, nextHost.session.id, title, source)
  }

  async function persistSessionTitle(
    nextHost: RuntimeHost,
    sessionId: string,
    title: string,
    source: WebUiTitleSource,
  ): Promise<void> {
    const record = await nextHost.db.sessions.get(sessionId)
    if (!record || titleSourceFromRecord(record) === 'user') return
    await nextHost.db.sessions.update(sessionId, {
      updatedAt: new Date().toISOString(),
      metadata: {
        ...(record.metadata ?? {}),
        [WEB_UI_TITLE_METADATA]: title,
        [WEB_UI_TITLE_SOURCE_METADATA]: source,
      },
    })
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

  async function resolvePermission(
    requestId: string,
    decision: PermissionDecision,
    options: { allowAll?: boolean } = {},
  ) {
    if (!host || !pendingPermission || pendingPermission.requestId !== requestId) return
    if (options.allowAll && decision.behavior === 'allow') {
      allowedPermissionScopesRef.current.add(permissionScopeForTool(pendingPermission.toolName))
    }
    await host.session.resolvePermission(pendingPermission.requestId, decision)
    resumeRunTimer()
    useAppStore.getState().clearPermission(decision)
  }

  function startRunTimer(now = Date.now()) {
    runElapsedOffsetMsRef.current = 0
    runStartedAtRef.current = now
    setRunElapsedOffsetMs(0)
    setRunStartedAt(now)
  }

  function pauseRunTimer(now = Date.now()) {
    const startedAt = runStartedAtRef.current
    if (startedAt !== undefined) {
      const elapsed = runElapsedOffsetMsRef.current + Math.max(0, now - startedAt)
      runElapsedOffsetMsRef.current = elapsed
      setRunElapsedOffsetMs(elapsed)
    }
    runStartedAtRef.current = undefined
    setRunStartedAt(undefined)
  }

  function resumeRunTimer(now = Date.now()) {
    if (runStartedAtRef.current !== undefined) return
    runStartedAtRef.current = now
    setRunStartedAt(now)
  }

  function stopRunTimer() {
    runElapsedOffsetMsRef.current = 0
    runStartedAtRef.current = undefined
    setRunElapsedOffsetMs(0)
    setRunStartedAt(undefined)
  }

  function startFolderImport() {
    folderInputRef.current?.setAttribute('webkitdirectory', '')
    folderInputRef.current?.click()
  }

  async function handleWebUiEvent(event: WebUiEvent) {
    switch (event.type) {
      case 'chat.clearSessionHistory':
        await clearCurrentSessionHistory()
        return
      case 'chat.session.new':
        await createNewSession()
        return
      case 'chat.session.select':
        await selectSession(event.sessionId)
        return
      case 'chat.session.rename':
        await renameSession(event.sessionId, event.title)
        return
      case 'chat.session.delete':
        await deleteSession(event.sessionId)
        return
      case 'chat.model.select':
        applyModelSelection(event.selection)
        return
      case 'chat.mode.select':
        if (running || !host) return
        await host.session.setMode(event.mode)
        setChatMode(event.mode)
        return
      case 'chat.engine.select':
        // The standalone host currently registers Claude only. Keeping this
        // case explicit preserves exhaustive protocol handling.
        return
      case 'chat.subagents.toggle':
        applySubagentsEnabled(event.enabled)
        return
      case 'chat.subagents.roleModel':
      case 'chat.subagent.open':
      case 'chat.subagent.close':
        // The standalone shell does not expose role routing or sidechain
        // drawers; LocodeAgentPanel owns those richer integrations.
        return
      case 'chat.subagent.cancel':
        host?.session.cancelSubagent(event.runId, 'Stopped by user.')
        return
      case 'chat.subagent.cancelAll':
        host?.session.cancelAllSubagents(undefined, 'Stopped by user.')
        return
      case 'chat.thinking.toggle':
        applyThinkingEnabled(event.enabled)
        return
      case 'chat.thinkingEffort.select':
        applyThinkingEffort(event.effort)
        return
      case 'chat.prompt.change':
        setPrompt(event.value)
        return
      case 'chat.atQuery.change':
        setAtMatch(event.match)
        return
      case 'chat.atSuggestion.select':
        selectAtSuggestion(event.suggestion, event.match)
        return
      case 'chat.commandQuery.change':
        setCommandMatch(event.match)
        return
      case 'chat.commandSuggestion.select':
        runSelectedCommand(event.suggestion, event.match)
        return
      case 'chat.command.complete':
        completeActiveCommand()
        return
      case 'chat.attachFiles':
        await attachFiles(event.files, event.source)
        return
      case 'chat.attachment.clear':
        clearAttachment(event.index)
        return
      case 'chat.send':
        await sendPrompt()
        return
      case 'chat.retryLastError':
      case 'chat.debug.open':
      case 'chat.debug.level':
      case 'chat.debug.consoleMirror':
      case 'chat.debug.trace.select':
      case 'chat.debug.export':
      case 'chat.debug.clear':
        // Optional diagnostics/retry integrations are not enabled by this host.
        return
      case 'chat.stop':
        stopCurrentRun()
        return
      case 'permission.resolve':
        await resolvePermission(event.requestId, event.decision, event.options)
        return
      case 'activity.select':
        setActiveActivity(event.activity)
        return
      case 'file.open':
        await openFile(event.path, host, event.options)
        return
      case 'file.delete':
        await deleteFile(event.path)
        return
      case 'workspace.filter.change':
        setFilter(event.value)
        return
      case 'workspace.file.create':
        await createFile()
        return
      case 'workspace.files.import':
        fileInputRef.current?.click()
        return
      case 'workspace.folder.import':
        startFolderImport()
        return
      case 'workspace.clear':
        await clearWorkspace()
        return
      case 'skills.filter.change':
        setSkillFilter(event.value)
        return
      case 'skills.refresh':
        await refreshSkillList()
        return
      case 'skills.importZip':
        skillZipInputRef.current?.click()
        return
      case 'skills.delete':
        await deleteSkill(event.path, event.isDirectory, event.name)
        return
      case 'skills.open':
        await openFile(event.path, host, { reload: true, pinned: true })
        return
      case 'instructions.refresh':
        await refreshInstructionsFromUser()
        return
      case 'instructions.change':
        updateInstructionsDraft(event.value)
        return
      case 'instructions.save':
        await saveInstructions()
        return
      case 'instructions.open':
        await openInstructions()
        return
      case 'editor.save':
        await saveFile()
        return
      case 'editor.text.change':
        updateActiveEditorText(event.value)
        return
      case 'editor.status.change':
        setEditorStatus(event.status as CodeEditorStatus)
        return
      case 'editor.tab.activate':
        setActiveTabPath(event.path)
        return
      case 'editor.tab.close':
        closeTab(event.path)
        return
      case 'editor.tabs.closeOther':
        closeOtherTabs(event.path)
        return
      case 'editor.tabs.closeAll':
        closeAllTabs()
        return
      case 'editor.tab.pin':
        pinTab(event.path)
        return
      case 'editor.tab.contextMenu':
        setActiveTabPath(event.path)
        setTabsOverflowOpen(false)
        setTabContextMenu({ path: event.path, x: event.x, y: event.y })
        return
      case 'editor.tabsOverflow.toggle':
        setTabsOverflowOpen(open => !open)
        setTabContextMenu(undefined)
        return
      case 'editor.tabsOverflow.close':
        setTabsOverflowOpen(false)
        setTabContextMenu(undefined)
        return
      case 'layout.resize.start':
        startResize(event.pane, event.event)
        return
      default:
        return assertNeverWebUiEvent(event)
    }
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

      <input ref={fileInputRef} hidden type="file" multiple onChange={event => void importFiles(event.target.files)} />
      <input ref={folderInputRef} hidden type="file" multiple onChange={event => void importFiles(event.target.files)} />
      <input
        ref={skillZipInputRef}
        hidden
        type="file"
        accept=".zip,application/zip,application/x-zip-compressed"
        multiple
        onChange={event => void importSkillZip(event.target.files)}
      />
      <WorkbenchLayout
        layoutRef={layoutRef}
        layoutStyle={layoutStyle}
        resizingPane={resizingPane}
        activeActivity={activeActivity}
        bus={bus}
        fileSidebar={(
          <FileSidebar
            bus={bus}
            snapshot={{
              tree,
              filter,
              loading,
              selectedFile,
              revealFile: fileRevealRequest?.path,
              revealToken: fileRevealRequest?.token,
              canClear: Boolean(host && workspaceFiles.some(entry => !isClaudeWorkspacePath(entry.path))),
            }}
          />
        )}
        skillSidebar={(
          <SkillSidebar
            bus={bus}
            snapshot={{
              skills: skillItems,
              filter: skillFilter,
              loading: skillsLoading,
              importing: skillImporting,
              error: skillsError,
              selectedPath: activeTabPath,
            }}
          />
        )}
        instructionsSidebar={(
          <InstructionsSidebar
            bus={bus}
            snapshot={{
              content: instructionsContent,
              status: instructionsStatus,
              error: instructionsError,
            }}
          />
        )}
        editorPane={(
          <EditorPane
            bus={bus}
            snapshot={{
              visibleTabs,
              overflowTabs,
              activeTabPath,
              activeContent: activeBuffer?.content,
              activeLineEndings: activeBuffer?.lineEndings,
              dirty,
              tabDirtyPaths,
              editorStatus,
              tabsOverflowOpen,
              tabContextMenu,
            }}
          />
        )}
        chatPanel={(
          <ChatPanel
            bus={bus}
            snapshot={{
              engineId: 'claude',
              engineOptions: [{ id: 'claude', label: 'Claude Agent' }],
              capabilities: host?.session.capabilities ?? {
                mcp: true,
                skills: true,
                forkSkills: true,
                subagents: true,
                planMode: true,
                designMode: true,
                thinking: true,
                attachments: true,
                permissions: true,
                compaction: true,
                lsp: true,
                webFetch: true,
              },
              items: timelineItems,
              rawEvents,
              pendingPermission,
              running,
              runStartedAt,
              runElapsedOffsetMs,
              hostStatus,
              modelOptions,
              modelSelection,
              modelSelectorFocusToken,
              chatMode,
              subagentsEnabled,
              thinkingEnabled,
              thinkingEffort,
              prompt,
              attachments,
              atQuery: atMatch?.query,
              atSuggestions,
              commandQuery: commandMatch?.query,
              commandSuggestions,
              commandArgumentHint,
              commandCompletion: commandCompletionLabel(),
              commandPaletteTitle: commandPaletteTitle(),
              statusItems: composerStatusItems,
              contextUsage: latestContextUsage,
              canSend: canSendPrompt(),
              canClearSessionHistory: Boolean(host && !running),
              currentSessionId: host?.session.id,
              currentSessionTitle,
              sessions,
              canManageSessions: Boolean(host && !running),
            }}
          />
        )}
      />
    </div>
  )
}

function skillImportSummaryTitle(summary: SkillZipBatchImportResult): string {
  if (summary.imported.length > 0 && summary.failed.length > 0) return 'Skill import completed with errors'
  if (summary.imported.length > 1) return 'Skills imported'
  if (summary.imported.length === 1) return 'Skill imported'
  if (summary.failed.length > 0) return 'Skill import failed'
  if (summary.skipped.length > 0) return 'Skill import skipped'
  return 'No Skill zips selected'
}

function skillImportSummaryDetail(summary: SkillZipBatchImportResult): string {
  if (summary.imported.length === 1 && summary.skipped.length === 0 && summary.failed.length === 0) {
    const imported = summary.imported[0]!
    return `${imported.result.skill.name} was imported to ${imported.result.targetRoot}.`
  }

  const lines: string[] = []
  if (summary.imported.length > 0) {
    lines.push(`Imported ${summary.imported.length}: ${summary.imported
      .map(item => item.result.skill.name)
      .join(', ')}.`)
  }
  if (summary.skipped.length > 0) {
    lines.push(`Skipped ${summary.skipped.length}: ${summary.skipped.map(item => item.fileName).join(', ')}.`)
  }
  if (summary.failed.length > 0) {
    lines.push(`Failed ${summary.failed.length}: ${summary.failed
      .map(item => `${item.fileName}: ${item.message}`)
      .join('; ')}.`)
  }
  return lines.join('\n')
}

function formatSkillImportFailures(summary: SkillZipBatchImportResult): string {
  return summary.failed.map(item => `${item.fileName}: ${item.message}`).join('\n')
}

function clearAfterMessageIdFromMetadata(metadata?: Record<string, unknown>): string | undefined {
  const value = metadata?.[WEB_UI_CLEAR_AFTER_MESSAGE_ID]
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function resolveThinkingOptions(
  enabled: boolean,
  effort: ThinkingEffortOption,
): ThinkingRuntimeOptions {
  if (!enabled) {
    return {
      mode: 'none',
      enabled: false,
      type: 'disabled',
    }
  }
  return {
    mode: 'provider-blocks',
    enabled: true,
    effort,
  }
}

async function requestGeneratedSessionTitle(input: {
  provider: string
  model: string
  userText: string
  messages: RuntimeMessage[]
}): Promise<string | undefined> {
  const assistantText = input.messages.find(message => message.role === 'assistant')?.content ?? ''
  const response = await fetch('/api/model/stream', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      provider: input.provider,
      model: input.model,
      request: {
        model: input.model,
        system: [
          'You create concise chat session titles.',
          'Return only one short title, no quotes, no punctuation-only response.',
          'Use the same language as the user when possible.',
        ].join(' '),
        messages: [{
          id: 'session_title_user',
          role: 'user',
          content: [
            'Create a concise title for this conversation.',
            'Keep it under 40 characters.',
            '',
            'User first message:',
            input.userText.slice(0, 1200),
            '',
            'Assistant first response:',
            assistantText.slice(0, 1200),
          ].join('\n'),
        }],
        tools: [],
        thinking: { mode: 'none', enabled: false, type: 'disabled' },
        metadata: { querySource: 'web_session_title' },
      },
    }),
  })
  if (!response.ok || !response.body) {
    throw new Error(`Title generation failed: ${response.status} ${response.statusText}`)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let text = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newline = buffer.indexOf('\n')
    while (newline !== -1) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (line) text += titleTextFromModelEvent(line)
      newline = buffer.indexOf('\n')
    }
  }
  buffer += decoder.decode()
  if (buffer.trim()) text += titleTextFromModelEvent(buffer.trim())
  return sanitizeGeneratedTitle(text)
}

function titleTextFromModelEvent(line: string): string {
  const event = JSON.parse(line) as { type?: string; text?: unknown; error?: unknown }
  if (event.type === 'error') throw new Error(errorMessage(event.error))
  return event.type === 'text_delta' && typeof event.text === 'string' ? event.text : ''
}

function errorMessage(value: unknown): string {
  if (!value) return 'Unknown error'
  if (typeof value === 'string') return value
  if (typeof value === 'object' && 'message' in value) return String((value as { message: unknown }).message)
  return JSON.stringify(value)
}

function serializeError(error: unknown): unknown {
  if (!(error instanceof Error)) return error
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
  }
}

function isSkillWorkspacePath(path: string): boolean {
  const normalized = path.replace(/\\/g, '/')
  return normalized === '.claude' ||
    normalized === '/workspace/.claude' ||
    normalized === '.claude/skills' ||
    normalized === '/workspace/.claude/skills' ||
    normalized.startsWith('.claude/') ||
    normalized.startsWith('/workspace/.claude/') ||
    normalized.startsWith('.claude/skills/') ||
    normalized.includes('/.claude/skills/')
}

function isInstructionsWorkspacePath(path: string): boolean {
  const normalized = path.replace(/\\/g, '/').replace(/\/+/g, '/')
  return normalized === '.claude/AGENTS.md' || normalized === '/workspace/.claude/AGENTS.md'
}

function isClaudeWorkspacePath(path: string): boolean {
  const normalized = path.replace(/\\/g, '/').replace(/\/+/g, '/')
  return normalized === '.claude' ||
    normalized === '/workspace/.claude' ||
    normalized.startsWith('.claude/') ||
    normalized.startsWith('/workspace/.claude/')
}

function assertNeverWebUiEvent(event: never): never {
  throw new Error(`Unhandled UI event: ${JSON.stringify(event)}`)
}
