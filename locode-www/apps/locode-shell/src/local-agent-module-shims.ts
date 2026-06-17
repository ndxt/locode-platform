declare module '@local/claude-code-agent-locode-bridge' {
  export function createLocodeAgentPlugin(...args: any[]): any;
  export interface LocodeWorkspaceChange {
    operation: 'create' | 'write' | 'delete' | 'move';
    fileId: string;
    path: string;
    previousPath?: string | undefined;
    fileType?: any;
    content?: any;
  }
}

declare module '@local/claude-code-agent-web' {
  export const ClaudeWebDatabase: any;
  export function listAiRequestLogs(...args: any[]): Promise<WebAiRequestLogRecord[]>;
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
