import type { PageSchema, SchemaNode } from '@shenbi/schema';

export interface PluginCommandService {
  execute: (commandId: string, payload?: unknown) => unknown | Promise<unknown>;
}

export interface PluginWorkspaceService {
  getWorkspaceId: () => string;
}

export interface PluginPersistenceService {
  getJSON: <T>(namespace: string, key: string) => Promise<T | undefined>;
  setJSON: <T>(namespace: string, key: string, value: T) => Promise<void>;
  remove: (namespace: string, key: string) => Promise<void>;
}

export interface PluginBackendRequestOptions {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface PluginBackendService {
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  userCode?: string | undefined;
  /** Capture the initialized editor generation before creating a write task; never fetch a new value. */
  captureProjectGeneration?: (() => string) | undefined;
  request: <T>(path: string, options?: PluginBackendRequestOptions) => Promise<T>;
}

export interface PluginNotifications {
  info?: (message: string) => void;
  success?: (message: string) => void;
  warning?: (message: string) => void;
  error?: (message: string) => void;
}

export interface PluginDialogService {
  confirm?: (message: string) => Promise<boolean>;
  prompt?: (message: string, defaultValue?: string) => Promise<string | null>;
}

export interface PluginSelectionService {
  getSelectedNode?: () => SchemaNode | undefined;
  getSelectedNodeId?: () => string | undefined;
  subscribe?: (listener: (selectedNodeId: string | undefined) => void) => () => void;
}

export interface PluginDocumentPatchService {
  props?: (patch: Record<string, unknown>) => void;
  children?: (children: unknown) => void;
  columns?: (columns: unknown[]) => void;
  style?: (patch: Record<string, unknown>) => void;
  events?: (patch: Record<string, unknown>) => void;
  eventMeta?: (patch: Record<string, unknown>) => void;
  logic?: (patch: Record<string, unknown>) => void;
}

export interface PluginDocumentService {
  getSchema?: () => PageSchema;
  replaceSchema?: (schema: PageSchema) => void;
  patchSelectedNode?: PluginDocumentPatchService;
  subscribe?: (listener: (schema: PageSchema) => void) => () => void;
}

export interface PluginFileExecutionOptions {
  mode?: 'debug' | 'run';
  method?: string;
  query?: Record<string, unknown>;
  params?: Record<string, unknown>;
  headers?: Record<string, unknown>;
  cookies?: Record<string, unknown>;
  bodyMode?: 'json' | 'formData';
  formData?: Record<string, unknown>;
  runTargetNodeId?: string;
}

export interface PluginFileExecutionResult {
  status: number;
  data: unknown;
  logs: unknown[];
  duration: number;
  error?: unknown;
  /** Native host provenance after resolving the actual application/artifact invocation. */
  nativeExecution?: {
    applicationId: string;
    fileId: string;
    executor: 'gateway-draft' | 'gateway-published';
    outcome: 'completed' | 'unknown';
  };
}

export type PluginDebugCommand = 'continue' | 'stepInto' | 'stepOver' | 'stepOut' | 'stop';

export interface PluginDebugSessionStartOptions extends PluginFileExecutionOptions {
  breakpoints?: string[];
  breakStepNo?: number;
  debugId?: string;
}

export interface PluginDebugCommandRequest {
  command: PluginDebugCommand | string;
  targetNodeId?: string;
  debugId?: string;
  breakStepNo?: number;
  breakpoints?: string[];
}

export interface PluginDebugSessionState {
  sessionId?: string;
  status?: 'paused' | 'completed' | 'stopped' | 'error' | 'expired' | string;
  stepNo?: number;
  currentFrame?: Record<string, unknown>;
  snapshot?: Record<string, unknown>;
  result?: unknown;
  errorMessage?: string;
  errorData?: unknown;
  breakpoints?: string[];
  controls?: string[];
  trace?: Array<Record<string, unknown>>;
  startedAt?: number;
  updatedAt?: number;
  expiresAt?: number;
  [key: string]: unknown;
}

export interface PluginFileOption {
  /** Confirmed runtime target, including explicitly local-only workspaces. Never infer from rawValue. */
  runtimeId?: string | undefined;
  /** Runtime artifact identity; rawValue continues to identify the editor node. */
  remoteId?: string | undefined;
  label: string;
  path?: string;
  filePath?: string;
  fileName?: string;
  fileType?: string;
  rawValue: string;
  category?: 'state' | 'params' | 'computed' | 'methods' | 'ds' | 'gateway' | 'page';
  status?: 'available' | 'missing';
  typeHint?: string;
}

export interface PluginFSTreeNode {
  remoteModuleId?: string | undefined;
  remoteId?: string | undefined;
  id: string;
  name: string;
  type: 'file' | 'directory';
  fileType?: string | undefined;
  path: string;
  updatedAt?: number | undefined;
  docType?: string | undefined;
  syncStatus?: string | undefined;
  localRevision?: number | undefined;
  remoteNodeRevision?: string | undefined;
  remoteContentRevision?: string | undefined;
  contentCached?: boolean | undefined;
  children?: PluginFSTreeNode[] | undefined;
}

export interface PluginFileSystemService {
  listTree?(): Promise<PluginFSTreeNode[]>;
  /** Observe the existing workspace synchronization lifecycle without polling. */
  subscribe?: ((listener: () => void) => () => void) | undefined;
  createFile(
    name: string,
    fileType: string,
    content: Record<string, unknown> | string,
    parentId?: string,
    options?: { id?: string | undefined; suppressFileTreeRefresh?: boolean | undefined },
  ): Promise<string>;
  readFile(fileId: string): Promise<Record<string, unknown> | string>;
  /** Reload one clean native file and its version baseline; unresolved local changes reject. */
  reloadFile?(fileId: string): Promise<Record<string, unknown> | string>;
  writeFile(fileId: string, content: Record<string, unknown> | string): Promise<void>;
  deleteFile(
    fileId: string,
    options?: { suppressFileTreeRefresh?: boolean | undefined },
  ): Promise<void>;
  renameNode?(nodeId: string, newName: string): Promise<void>;
  moveNode?(
    nodeId: string,
    targetParentId: string | null,
    afterNodeId?: string | null,
  ): Promise<void>;
  copyNode?(
    nodeId: string,
    targetParentId: string | null,
    options?: { newName?: string | undefined },
  ): Promise<string>;
  executeFile?:
    | ((
        fileId: string,
        request: Record<string, unknown>,
        options?: PluginFileExecutionOptions,
      ) => Promise<PluginFileExecutionResult>)
    | undefined;
  startDebugSession?:
    | ((
        fileId: string,
        request: Record<string, unknown>,
        options?: PluginDebugSessionStartOptions,
      ) => Promise<PluginDebugSessionState>)
    | undefined;
  sendDebugCommand?:
    | ((sessionId: string, command: PluginDebugCommandRequest) => Promise<PluginDebugSessionState>)
    | undefined;
  stopDebugSession?: ((sessionId: string) => Promise<PluginDebugSessionState>) | undefined;
  queryFileOptions?:
    | ((
        type: 'api' | 'flow' | 'page' | 'mobile' | 'react-page' | 'db' | 'dict' | 'menu',
      ) => PluginFileOption[])
    | undefined;
}

export interface PluginContext {
  commands?: PluginCommandService;
  document?: PluginDocumentService;
  selection?: PluginSelectionService;
  workspace?: PluginWorkspaceService;
  persistence?: PluginPersistenceService;
  notifications?: PluginNotifications;
  dialogs?: PluginDialogService;
  filesystem?: PluginFileSystemService;
  backend?: PluginBackendService;
}

export function getPluginDocumentAccess(context: PluginContext) {
  return {
    getSchema: () => context.document?.getSchema?.(),
    replaceSchema: (schema: PageSchema) => {
      if (context.document?.replaceSchema) {
        context.document.replaceSchema(schema);
        return true;
      }
      return false;
    },
    patchSelectedNode: context.document?.patchSelectedNode,
    subscribe: (listener: (schema: PageSchema) => void) => context.document?.subscribe?.(listener),
  };
}

export function getPluginSelectionAccess(context: PluginContext) {
  return {
    getSelectedNode: () => context.selection?.getSelectedNode?.(),
    getSelectedNodeId: () =>
      context.selection?.getSelectedNodeId?.() ?? context.selection?.getSelectedNode?.()?.id,
    subscribe: (listener: (selectedNodeId: string | undefined) => void) =>
      context.selection?.subscribe?.(listener),
  };
}

export function getPluginCommandAccess(context: PluginContext) {
  return {
    canExecute: () => Boolean(context.commands?.execute),
    execute: (commandId: string, payload?: unknown) =>
      context.commands?.execute(commandId, payload),
  };
}

export function getPluginFeedbackAccess(context: PluginContext) {
  return {
    notifications: context.notifications,
    dialogs: context.dialogs,
  };
}

export function getPluginWorkspaceAccess(context: PluginContext) {
  return {
    getWorkspaceId: () => context.workspace?.getWorkspaceId(),
  };
}

export function getPluginStorageAccess(context: PluginContext) {
  return {
    persistence: context.persistence,
    filesystem: context.filesystem,
  };
}

export function getPluginBackendAccess(context: PluginContext) {
  return {
    applicationId: context.backend?.applicationId,
    topUnit: context.backend?.topUnit,
    userCode: context.backend?.userCode,
    captureProjectGeneration: () => context.backend?.captureProjectGeneration?.(),
    canRequest: () => Boolean(context.backend?.request),
    request: <T>(path: string, options?: PluginBackendRequestOptions) =>
      context.backend?.request<T>(path, options),
  };
}

/** All gated HTTP writes use the task's original canonical BIGINT decimal generation. */
export function projectWriteHeaders(generation: unknown): Record<string, string> {
  if (
    typeof generation !== 'string' ||
    !/^(0|[1-9]\d*)$/.test(generation) ||
    BigInt(generation) > 9223372036854775807n
  ) {
    throw Object.assign(new Error('项目版本上下文尚未加载，请重新打开工作区后操作'), {
      code: 'PROJECT_GENERATION_REQUIRED',
    });
  }
  return { 'X-Project-Generation': generation };
}

/** Freeze shared generations when loading the edit baseline; never replace these on send/retry. */
export function projectSharedWriteHeaders(generations: unknown): Record<string, string> {
  if (!generations || typeof generations !== 'object' || Array.isArray(generations)) {
    throw Object.assign(new Error('共享对象版本上下文尚未加载，请重新读取后操作'), {
      code: 'PROJECT_GENERATION_REQUIRED',
    });
  }
  const frozen: Record<string, string> = {};
  for (const [applicationId, generation] of Object.entries(generations)) {
    if (!applicationId.trim()) throw new Error('共享对象项目范围无效');
    frozen[applicationId] = projectWriteHeaders(generation)['X-Project-Generation']!;
  }
  return { 'X-Project-Generations': JSON.stringify(frozen) };
}
