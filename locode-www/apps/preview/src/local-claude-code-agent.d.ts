declare module '@local/claude-code-agent-locode-bridge' {
  export interface LocodeGatewayDocument {
    id: string;
    name: string;
    type: 'api-gateway';
    nodes: unknown[];
    edges: unknown[];
    meta?: Record<string, unknown>;
    [key: string]: unknown;
  }
  export function gatewayDocumentToDraftFields(
    document: LocodeGatewayDocument,
    previousFlow?: unknown,
  ): Record<string, unknown>;
  export function resolveAgentApiPath(path: string): string;

  export interface LocodeWorkspaceChange {
    operation: 'create' | 'write' | 'delete' | 'move';
    fileId: string;
    path: string;
    previousPath?: string | undefined;
    docType?: import('@shenbi/editor-core').DocType | undefined;
    content?: import('@shenbi/editor-core').FileContent | undefined;
  }

  export interface LocodeAgentPluginOptions {
    vfs: import('@shenbi/editor-core').VirtualFileSystemAdapter;
    getProjectId: () => string | undefined;
    getProjectName?: (() => string | undefined) | undefined;
    getLocodeContext?: (() => {
      applicationId?: string | undefined;
      moduleId?: string | undefined;
      topUnit?: string | undefined;
      userCode?: string | undefined;
    }) | undefined;
    getActiveFile?: (() => unknown) | undefined;
    getDirtyFileIds?: (() => readonly string[]) | undefined;
    isWorkspaceReady?: (() => boolean) | undefined;
    refreshWorkspace?: (() => void) | undefined;
    headerTrailingActionSlot?: import('react').ReactNode | undefined;
    personalModels?: PersonalModelIntegration | undefined;
    subscribeWorkspaceChanges?:
      | ((listener: (change?: LocodeWorkspaceChange) => void | Promise<void>) => () => void)
      | undefined;
  }

  export function createLocodeAgentPlugin(
    options: LocodeAgentPluginOptions,
  ): import('@shenbi/editor-plugin-api').EditorPluginManifest;
}

declare module '@shenbi/editor-plugin-agent' {
  export function createLocodeAgentPlugin(
    options: import('@local/claude-code-agent-locode-bridge').LocodeAgentPluginOptions,
  ): import('@shenbi/editor-plugin-api').EditorPluginManifest;
}

declare module '@local/claude-code-agent-web' {
  export interface WebAiRequestLogRecord {
    id: string;
    provider: string;
    model: string;
    startedAt: string;
    firstTokenAt?: string | undefined;
    endedAt: string;
    durationMs: number;
    firstTokenLatencyMs?: number | undefined;
    streamed: boolean;
    status: import('@shenbi/editor-plugin-ai-usage').AiUsageLogStatus;
    inputTokens: number;
    inputMissTokens?: number | undefined;
    outputTokens: number;
    inputCacheTokens: number;
    totalTokens: number;
    creditMultiplier: number;
    credits: number;
    inputMissCost?: number | undefined;
    inputCacheCost?: number | undefined;
    outputCost?: number | undefined;
    totalCost?: number | undefined;
    currency?: string | undefined;
    pricingMatchedModel?: string | undefined;
    stopReason?: string | undefined;
  }

  export interface WebAttachmentRecord {
    id: string;
    [key: string]: unknown;
  }

  export class ClaudeWebDatabase {
    constructor(name: string);
    close(): void;
    aiRequestLogs: {
      bulkDelete(ids: readonly string[]): Promise<void>;
    };
  }

  export function listAiRequestLogs(db: ClaudeWebDatabase): Promise<WebAiRequestLogRecord[]>;
}
