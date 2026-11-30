export { ActivityRail, WorkbenchLayout, type WorkbenchLayoutProps } from './WorkbenchLayout.js';

export { CodeEditor, type CodeEditorStatus } from './CodeEditor.js';

export { EditorPane, type EditorPaneSnapshot } from './EditorPane.js';

export {
  ChatPanel,
  ChatPanelView,
  type ChatContextUsage,
  type ChatSnapshot,
  type ChatSessionSummary,
  type AgentDebugSnapshot,
  type AgentTraceCaptureLevel,
  type AgentTraceEventView,
  type AgentTraceRunView,
  type AgentSubagentRole,
  type AgentSubagentRunState,
  type AgentSubagentRunView,
  type AgentSubagentSquadSnapshot,
  type AgentSubagentThreadMessageView,
  type AgentSubagentThreadView,
} from './chat/ChatPanel.js';
export { ChatTimeline, isNearBottom } from './chat/ChatTimeline.js';
export {
  AskUserQuestionPanel,
  buildAskUserQuestionClarificationMessage,
  buildAskUserQuestionUpdatedInput,
} from './chat/AskUserQuestionPanel.js';
export { Composer } from './chat/Composer.js';
export { AgentSquadDetails } from './chat/AgentSquadDetails.js';
export { DebugEventDrawer } from './chat/DebugEventDrawer.js';
export { DiffPreview } from './chat/DiffPreview.js';

export {
  createWebUiEventBus,
  type ActivityPane,
  type ChatModeOption,
  type FileOpenOptions,
  type SubscriptionStore,
  type ThinkingEffortOption,
  type WebUiEvent,
  type WebUiEventBus,
} from './protocol.js';

export {
  appendLocalContextTimelineItem,
  appendLocalSystemTimelineItem,
  appendRuntimeEvents,
  appendUserTimelineItem,
  createRuntimeEventRecord,
  createTimelineState,
  hydrateTimelineState,
  reduceBackgroundSubagentRunUpdate,
  reduceTimelineEvent,
  reduceTimelineStateEvent,
  resolveTimelinePermission,
  timelineItemsFromState,
  type TimelineState,
} from './chat/timelineReducer.js';
export {
  transcriptToTimelineItems,
  WEB_UI_CLEAR_AFTER_MESSAGE_ID,
} from './chat/transcriptTimeline.js';
export type {
  CompactTimelineItem,
  ContextTimelineItem,
  ContextUsageDetails,
  FileChangeTimelineItem,
  FileReadTimelineItem,
  ModelSelectionView,
  PermissionRequestEvent,
  RuntimeErrorTimelineItem,
  RuntimeEventRecord,
  SystemTimelineItem,
  TimelineItem,
  ToolTimelineItem,
} from './chat/types.js';

export {
  buildAtSuggestions,
  fileToAttachment,
  fileToSuggestion,
  findAtMention,
  historyRecordToAttachment,
  insertAtMention,
  type AtMentionMatch,
  type AtSuggestion,
} from './chat/atSuggestions.js';
export {
  buildCommandSuggestions,
  applyCommandSuggestionText,
  findCommandMatch,
  formatCommandHelp,
  getCommandArgumentHint,
  insertCommand,
  parseWebCommand,
} from './chat/commands/commandSearch.js';
export {
  formatContextUsage,
  formatStatus,
  getLatestContextUsage,
  runWebCommand,
  type CommandRunnerActions,
  type CommandRunnerContext,
  type CommandRunnerHost,
} from './chat/commands/commandRunner.js';
export type {
  CommandMatch,
  CommandRunResult,
  CommandRuntimeSnapshot,
  CommandSuggestion,
  LatestContextUsage,
  ParsedWebCommand,
} from './chat/commands/commandTypes.js';

export {
  modelContextForSelection,
  normalizeModelOptions,
  normalizeSelection,
  providerModels,
  type ModelContextMetadata,
  type ModelOptions,
  type ModelPricingMetadata,
  type ModelPricingRate,
  type ModelPricingTier,
  type ModelProviderOption,
  type ModelSelection,
} from './chat/modelOptions.js';

export { filesFromClipboard } from './chat/clipboardAttachments.js';

export {
  FileIcon,
  FileSidebar,
  FileSidebarView,
  collectAncestorDirectoryPathsForFile,
  collectAncestorDirectoryPathsForPath,
  collectDefaultExpandedDirectoryPaths,
  collectDirectoryPaths,
  flattenFileTree,
  type FileNode,
  type FileSidebarSnapshot,
  type FlatFileTreeNode,
} from './workspace/FileSidebar.js';
export {
  SkillSidebar,
  SkillSidebarView,
  type SkillSidebarItem,
  type SkillSidebarSnapshot,
} from './workspace/SkillSidebar.js';
export {
  InstructionsSidebar,
  InstructionsSidebarView,
  type InstructionFileStatus,
  type InstructionsSidebarSnapshot,
} from './workspace/InstructionsSidebar.js';
export {
  createEditorTab,
  nextActivePathAfterClose,
  parseEditorTabs,
  parseTabPaths,
  pinEditorTab,
  serializeTabPaths,
  upsertEditorTab,
  type EditorTab,
} from './workspace/editorTabs.js';
export { fileBadge, fileExtension, fileLanguage, fileNameFromPath } from './workspace/fileMeta.js';
