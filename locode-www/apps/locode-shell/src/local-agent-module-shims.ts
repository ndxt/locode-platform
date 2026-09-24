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
  export function createLocodeAgentPlugin(
    ...args: unknown[]
  ): import('@shenbi/editor-plugin-api').EditorPluginManifest;
  export interface LocodeWorkspaceChange {
    operation: 'create' | 'write' | 'delete' | 'move';
    fileId: string;
    path: string;
    previousPath?: string | undefined;
    fileType?: unknown;
    content?: unknown;
  }
}

declare module '@shenbi/editor-plugin-agent' {
  export function createLocodeAgentPlugin(
    ...args: unknown[]
  ): import('@shenbi/editor-plugin-api').EditorPluginManifest;
}

declare module '@local/claude-code-agent-web' {
  export class ClaudeWebDatabase {
    constructor(name?: string);
    readonly aiRequestLogs: {
      bulkDelete(ids: string[]): Promise<void>;
    };
    close(): void;
  }
  export function listAiRequestLogs(...args: unknown[]): Promise<WebAiRequestLogRecord[]>;
  export interface WebAiRequestLogRecord {
    id: string;
    provider?: string | undefined;
    model?: string | undefined;
    startedAt: string;
    firstTokenAt?: string | undefined;
    endedAt?: string | undefined;
    durationMs: number;
    firstTokenLatencyMs?: number | undefined;
    streamed: boolean;
    status: 'success' | 'error' | 'aborted';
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
    stopReason?: string | null | undefined;
  }
}
