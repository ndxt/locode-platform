import type { AgentDefinition } from '../protocol/agents.js';
import type { SkillDefinition } from '../protocol/skills.js';
import type { RuntimeAdapters, ThinkingRuntimeOptions } from '../adapters/types.js';
import type {
  AttachmentRuntimeOptions,
  ContextRuntimeOptions,
  MemoryRuntimeOptions,
  ResolvedPlanModeRuntimeOptions,
  SubagentRuntimeOptions,
  WebFetchRuntimeOptions,
} from './types.js';
import type {
  RuntimeAttachmentService,
  RuntimeMemoryService,
  RuntimeWebFetchService,
} from './services.js';
import type { RuntimeTool, ToolRegistryContext } from '../tools/types.js';
import { FileStateCache } from './fileState.js';
import { PermissionChannel } from './permissionChannel.js';
import { RuntimeAppStateStore } from './RuntimeAppState.js';
import { RuntimeEventBus } from './RuntimeEventBus.js';
import { createRuntimeSkillProvider } from './skills.js';
import type { SubagentCoordinator } from './SubagentCoordinator.js';

export interface RuntimeContainer {
  sessionId: string;
  cwd: string;
  currentDirectory: string;
  model?: string;
  maxTurns: number;
  adapters: RuntimeAdapters;
  appState: RuntimeAppStateStore;
  eventBus: RuntimeEventBus;
  permissionChannel: PermissionChannel;
  fileState: FileStateCache;
  abortController: AbortController;
  thinking?: ThinkingRuntimeOptions;
  context?: ContextRuntimeOptions;
  attachments?: AttachmentRuntimeOptions;
  attachmentStore?: RuntimeAttachmentService;
  memory?: MemoryRuntimeOptions;
  memoryLoader?: RuntimeMemoryService;
  webFetch?: WebFetchRuntimeOptions;
  webFetchClient?: RuntimeWebFetchService;
  planMode: ResolvedPlanModeRuntimeOptions;
  subagents?: SubagentRuntimeOptions;
  agents: AgentDefinition[];
  subagentCoordinator: SubagentCoordinator;
  skills: SkillDefinition[];
  createToolsForSession: (context: ToolRegistryContext) => RuntimeTool[];
  metadata?: Record<string, unknown>;
}

export function createToolRegistryContext(container: RuntimeContainer): ToolRegistryContext {
  const appState = container.appState.get();
  return {
    planMode: container.planMode,
    attachments: container.attachments,
    attachmentStore: container.attachmentStore,
    webFetch: container.webFetch,
    webFetchClient: container.webFetchClient,
    skillsProvider: createRuntimeSkillProvider(container.adapters),
    mcp: container.adapters.mcp,
    lsp: container.adapters.lsp,
    subagents: container.subagents,
    activeSkillTools: appState.activeSkillTools,
  };
}
