import type { ClaudeWebDatabase, WebAiRequestLogRecord } from './database.js';

export interface NormalizedModelUsage {
  inputTokens: number;
  outputTokens: number;
  inputCacheTokens: number;
  totalTokens: number;
}

export interface ModelPricingRate {
  inputMissPerMillion: number;
  inputHitPerMillion: number;
  outputPerMillion: number;
}

export interface ModelPricingTier extends ModelPricingRate {
  maxInputTokens?: number;
}

export interface ModelPricingMetadata extends Partial<ModelPricingRate> {
  currency: string;
  matchedModel?: string;
  tiers?: ModelPricingTier[];
}

export interface AiRequestCost {
  inputMissTokens: number;
  inputMissCost: number;
  inputCacheCost: number;
  outputCost: number;
  totalCost: number;
  currency: string;
  pricingMatchedModel?: string;
}

export interface AiUsageRange {
  start?: Date | string;
  end?: Date | string;
}

export type AiUsageBucket = 'day' | 'month' | 'none';
export type AiUsageGroupBy = 'provider' | 'model' | 'providerModel';

export interface AiUsageSummaryOptions {
  range?: AiUsageRange;
  bucket?: AiUsageBucket;
  groupBy?: AiUsageGroupBy[];
}

export interface AiUsageSummary {
  provider?: string;
  model?: string;
  bucketKey?: string;
  requestCount: number;
  successCount: number;
  errorCount: number;
  abortedCount: number;
  inputTokens: number;
  inputMissTokens: number;
  outputTokens: number;
  inputCacheTokens: number;
  totalTokens: number;
  credits: number;
  inputMissCost: number;
  inputCacheCost: number;
  outputCost: number;
  totalCost: number;
  currency?: string;
  durationMs: number;
  avgDurationMs: number;
  avgFirstTokenLatencyMs?: number;
}

export function normalizeModelUsage(usage: unknown): NormalizedModelUsage {
  const input = asRecord(usage);
  const promptDetails = asRecord(input?.prompt_tokens_details);
  const inputDetails = asRecord(input?.input_token_details);
  const inputTokens =
    numberValue(input?.prompt_tokens) ??
    numberValue(input?.input_tokens) ??
    numberValue(input?.inputTokens) ??
    0;
  const outputTokens =
    numberValue(input?.completion_tokens) ??
    numberValue(input?.output_tokens) ??
    numberValue(input?.outputTokens) ??
    0;
  const inputCacheTokens =
    numberValue(promptDetails?.cached_tokens) ??
    numberValue(inputDetails?.cache_read) ??
    numberValue(inputDetails?.cached_tokens) ??
    numberValue(asRecord(input?.input_tokens_details)?.cached_tokens) ??
    0;
  const totalTokens =
    numberValue(input?.total_tokens) ??
    numberValue(input?.totalTokens) ??
    inputTokens + outputTokens;

  return {
    inputTokens,
    outputTokens,
    inputCacheTokens,
    totalTokens,
  };
}

export function calculateAiRequestCredits(
  usage: Pick<NormalizedModelUsage, 'inputTokens' | 'inputCacheTokens' | 'outputTokens'>,
  multiplier = 1,
): number {
  const normalizedMultiplier = numberValue(multiplier) ?? 1;
  const credits =
    usage.inputTokens / 5000 + usage.inputCacheTokens / 50000 + usage.outputTokens / 1000;
  return Math.ceil(credits * normalizedMultiplier);
}

export function calculateAiRequestCost(
  usage: Pick<NormalizedModelUsage, 'inputTokens' | 'inputCacheTokens' | 'outputTokens'>,
  pricing: ModelPricingMetadata | undefined,
): AiRequestCost | undefined {
  const rate = selectPricingRate(pricing, usage.inputTokens);
  if (!pricing || !rate) return undefined;
  const inputMissTokens = Math.max(usage.inputTokens - usage.inputCacheTokens, 0);
  const inputMissCost = costForTokens(inputMissTokens, rate.inputMissPerMillion);
  const inputCacheCost = costForTokens(usage.inputCacheTokens, rate.inputHitPerMillion);
  const outputCost = costForTokens(usage.outputTokens, rate.outputPerMillion);
  return {
    inputMissTokens,
    inputMissCost,
    inputCacheCost,
    outputCost,
    totalCost: roundCost(inputMissCost + inputCacheCost + outputCost),
    currency: pricing.currency || 'CNY',
    ...(pricing.matchedModel ? { pricingMatchedModel: pricing.matchedModel } : {}),
  };
}

export async function listAiRequestLogs(
  db: ClaudeWebDatabase,
  range: AiUsageRange = {},
): Promise<WebAiRequestLogRecord[]> {
  const bounds = normalizeRange(range);
  const records = await db.aiRequestLogs.toArray();
  return records
    .filter((record) => inRange(record.startedAt, bounds))
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}

export async function deleteAiRequestLogs(
  db: ClaudeWebDatabase,
  ids: readonly string[],
): Promise<void> {
  const uniqueIds = [...new Set(ids)].filter(Boolean);
  if (uniqueIds.length === 0) return;
  await db.aiRequestLogs.bulkDelete(uniqueIds);
}

export async function summarizeAiUsage(
  db: ClaudeWebDatabase,
  options: AiUsageSummaryOptions = {},
): Promise<AiUsageSummary[]> {
  const bucket = options.bucket ?? 'none';
  const groupBy = options.groupBy ?? ['providerModel'];
  const records = await listAiRequestLogs(db, options.range);
  const summaries = new Map<string, AiUsageSummary & { firstTokenLatencyCount: number }>();

  for (const record of records) {
    const bucketKey = bucketKeyFor(record.startedAt, bucket);
    const key = summaryKey(record, bucketKey, groupBy);
    const summary = summaries.get(key) ?? {
      ...(groupBy.includes('provider') || groupBy.includes('providerModel')
        ? { provider: record.provider }
        : {}),
      ...(groupBy.includes('model') || groupBy.includes('providerModel')
        ? { model: record.model }
        : {}),
      ...(bucketKey ? { bucketKey } : {}),
      requestCount: 0,
      successCount: 0,
      errorCount: 0,
      abortedCount: 0,
      inputTokens: 0,
      outputTokens: 0,
      inputCacheTokens: 0,
      inputMissTokens: 0,
      totalTokens: 0,
      credits: 0,
      inputMissCost: 0,
      inputCacheCost: 0,
      outputCost: 0,
      totalCost: 0,
      durationMs: 0,
      avgDurationMs: 0,
      firstTokenLatencyCount: 0,
    };

    summary.requestCount += 1;
    if (record.status === 'success') summary.successCount += 1;
    if (
      record.status === 'error' ||
      record.status === 'incomplete' ||
      record.status === 'timeout'
    ) {
      summary.errorCount += 1;
    }
    if (record.status === 'aborted') summary.abortedCount += 1;
    summary.inputTokens += record.inputTokens;
    summary.outputTokens += record.outputTokens;
    summary.inputCacheTokens += record.inputCacheTokens;
    summary.inputMissTokens +=
      record.inputMissTokens ?? Math.max(record.inputTokens - record.inputCacheTokens, 0);
    summary.totalTokens += record.totalTokens;
    summary.credits += calculateAiRequestCredits(record, record.creditMultiplier);
    summary.inputMissCost += record.inputMissCost ?? 0;
    summary.inputCacheCost += record.inputCacheCost ?? 0;
    summary.outputCost += record.outputCost ?? 0;
    summary.totalCost += record.totalCost ?? 0;
    if (!summary.currency && record.currency) summary.currency = record.currency;
    summary.durationMs += record.durationMs;
    if (record.firstTokenLatencyMs !== undefined) {
      summary.avgFirstTokenLatencyMs =
        ((summary.avgFirstTokenLatencyMs ?? 0) * summary.firstTokenLatencyCount +
          record.firstTokenLatencyMs) /
        (summary.firstTokenLatencyCount + 1);
      summary.firstTokenLatencyCount += 1;
    }
    summaries.set(key, summary);
  }

  return [...summaries.values()]
    .map((summary) => {
      const { firstTokenLatencyCount, ...publicSummary } = summary;
      void firstTokenLatencyCount;
      return {
        ...publicSummary,
        avgDurationMs:
          publicSummary.requestCount === 0
            ? 0
            : publicSummary.durationMs / publicSummary.requestCount,
      };
    })
    .sort(
      (a, b) =>
        (a.bucketKey ?? '').localeCompare(b.bucketKey ?? '') ||
        (a.provider ?? '').localeCompare(b.provider ?? '') ||
        (a.model ?? '').localeCompare(b.model ?? ''),
    );
}

function selectPricingRate(
  pricing: ModelPricingMetadata | undefined,
  inputTokens: number,
): ModelPricingRate | undefined {
  if (!pricing) return undefined;
  if (Array.isArray(pricing.tiers) && pricing.tiers.length > 0) {
    return [...pricing.tiers]
      .sort((left, right) => {
        const leftMax = left.maxInputTokens ?? Number.POSITIVE_INFINITY;
        const rightMax = right.maxInputTokens ?? Number.POSITIVE_INFINITY;
        return leftMax - rightMax;
      })
      .find((tier) => tier.maxInputTokens === undefined || inputTokens <= tier.maxInputTokens);
  }
  if (
    pricing.inputMissPerMillion === undefined ||
    pricing.inputHitPerMillion === undefined ||
    pricing.outputPerMillion === undefined
  ) {
    return undefined;
  }
  return {
    inputMissPerMillion: pricing.inputMissPerMillion,
    inputHitPerMillion: pricing.inputHitPerMillion,
    outputPerMillion: pricing.outputPerMillion,
  };
}

function costForTokens(tokens: number, perMillion: number): number {
  return roundCost((tokens / 1_000_000) * perMillion);
}

function roundCost(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function summaryKey(
  record: WebAiRequestLogRecord,
  bucketKey: string | undefined,
  groupBy: AiUsageGroupBy[],
): string {
  return [
    bucketKey ?? '',
    groupBy.includes('provider') || groupBy.includes('providerModel')
      ? (record.provider ?? '')
      : '',
    groupBy.includes('model') || groupBy.includes('providerModel') ? (record.model ?? '') : '',
  ].join('\u0000');
}

function bucketKeyFor(value: string, bucket: AiUsageBucket): string | undefined {
  if (bucket === 'none') return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  if (bucket === 'month') return `${year}-${month}`;
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeRange(range: AiUsageRange): { start?: number; end?: number } {
  return {
    start: dateMs(range.start),
    end: dateMs(range.end),
  };
}

function inRange(value: string, range: { start?: number; end?: number }): boolean {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return false;
  if (range.start !== undefined && time < range.start) return false;
  if (range.end !== undefined && time > range.end) return false;
  return true;
}

function dateMs(value: Date | string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}
