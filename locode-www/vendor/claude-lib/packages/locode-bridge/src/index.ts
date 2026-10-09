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
