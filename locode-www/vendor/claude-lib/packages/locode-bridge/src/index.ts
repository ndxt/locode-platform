import './styles.css';
export {
  gatewayDocumentToDraftFields,
  type LocodeGatewayDocument,
} from '@local/claude-code-agent-locode-mcp/browser';

export {
  createLocodeAgentPlugin,
  type CreateLocodeAgentPluginOptions,
  type LocodeAgentContext,
} from './plugin.js';

export {
  createLocodeWorkspaceAdapter,
  type LocodeWorkspaceAdapter,
  type LocodeWorkspaceAdapterOptions,
  type LocodeWorkspaceChange,
} from './locodeWorkspaceAdapter.js';

export {
  createLocodeRuntimeHost,
  runtimeAttachmentsFromFiles,
  type LocodeRuntimeHost,
  type LocodeRuntimeHostOptions,
} from './runtimeHost.js';

export {
  LOCODE_DICTIONARY_WORKBENCH_VIEW_ID,
  buildConfirmedDictionaryRefreshPayload,
  isConfirmedDictionaryWrite,
  publishConfirmedDictionaryWriteRefresh,
  resolveConfirmedDictionaryCatalogCode,
} from './dictionaryWriteRefresh.js';

export { resolveAgentApiPath } from './agentApi.js';
export * from './locodeApiWriterAgent.js';
export * from './locodeApiRuntimeTools.js';
export type {
  LocodeApiWriterWorkOrder,
  LocodeApiWriterContext,
} from '@local/claude-code-agent-locode-mcp/browser';
export {
  LocodeBusinessProgressStore,
  createLocodeProgressHostTools,
  LOCODE_PROGRESS_HOST_BIND_TOOL_NAME,
} from './locodeBusinessProgressStore.js';
export type { LocodeProgressPlanBinding } from './locodeBusinessProgressStore.js';
export {
  LOCODE_PROGRESS_WORKBENCH_COMMAND_ID,
  LOCODE_PROGRESS_WORKBENCH_VIEW_ID,
  BusinessProgressWorkbenchController,
  type ProgressWorkbenchOwner,
  type ProgressWorkbenchPlan,
  type ProgressWorkbenchState,
} from './businessProgressWorkbenchController.js';
export { createLocodeBrowserResearchSourceService } from './locodeResearchSourceService.js';
export type { LocodeBrowserResearchSourceOptions } from './locodeResearchSourceService.js';

export {
  dispatchLocodeAgentDebugCommand,
  getLocodeAgentExecutionPolicyState,
  type ArmLocodeExecutionPolicyCommand,
} from './agentDebugCommands.js';

export {
  LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION,
  LOCODE_RUNTIME_IDENTITY_SEED,
  LOCODE_TRACE_SCHEMA_VERSION,
  type LocodeRuntimeIdentity,
} from './runtimeIdentity.js';

export {
  publishLocodeAgentCompose,
  subscribeLocodeAgentCompose,
  type LocodeAgentComposeRequest,
} from './composeBridge.js';
