export type AiUsageLogStatus = 'success' | 'error' | 'aborted';

export interface AiUsageLogRecord {
  id: string;
  provider?: string | undefined;
  model?: string | undefined;
  startedAt: string;
  firstTokenAt?: string | undefined;
  endedAt?: string | undefined;
  durationMs: number;
  firstTokenLatencyMs?: number | undefined;
  streamed: boolean;
  status: AiUsageLogStatus;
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

export interface AiUsageDataSource {
  listLogs(): Promise<AiUsageLogRecord[]>;
  deleteLogs?(ids: string[]): Promise<void>;
}

export interface CreateAiUsagePluginOptions {
  dataSource: AiUsageDataSource;
  id?: string | undefined;
  name?: string | undefined;
  activityItemId?: string | undefined;
  panelId?: string | undefined;
  activityLabel?: string | undefined;
  panelLabel?: string | undefined;
  activityOrder?: number | undefined;
  panelOrder?: number | undefined;
}
