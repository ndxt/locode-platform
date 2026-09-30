import type {
  ModelAdapter,
  ModelContextProjection,
  ModelContextSource,
  ModelRequest,
} from '../adapters/types.js';
import { projectModelContext } from '../adapters/contextProjection.js';
import type { ContextUsageEvent } from '../protocol/events.js';
import { toolCallDiagnosticHash } from '../adapters/modelErrors.js';

type Breakdown = NonNullable<ContextUsageEvent['breakdown']>;
type TextCategory = Exclude<keyof Breakdown, 'imageTokens'>;
type SourceBreakdown = NonNullable<ContextUsageEvent['sourceBreakdown']>;
type AttributedCategory = 'messageTokens' | 'toolResultTokens';
const SOURCE_CATEGORIES = {
  skill_entry: 'skillEntryTokens',
  skill_reference: 'skillReferenceTokens',
  tool_result: 'toolResultTokens',
  history: 'historyTokens',
  unattributed: 'unattributedTokens',
} as const satisfies Record<ModelContextSource, keyof SourceBreakdown>;
const TEXT_CATEGORIES: TextCategory[] = [
  'systemTokens',
  'toolSchemaTokens',
  'messageTokens',
  'toolResultTokens',
  'reasoningTokens',
];
// Dimensions/tokenizer are unavailable here. This is an explicit per-image estimate,
// independent of transport encoding length; provider usage later supplies actual totals.
const ESTIMATED_IMAGE_TOKENS = 1024;

export async function measureModelContext(adapter: ModelAdapter, request: ModelRequest) {
  const projection = adapter.contextProjection
    ? adapter.contextProjection(request)
    : projectModelContext({ model: request.model ?? '' }, request);
  const parts = partitionProjection(projection);
  const breakdown: Breakdown = {
    systemTokens: 0,
    toolSchemaTokens: 0,
    messageTokens: 0,
    toolResultTokens: 0,
    reasoningTokens: 0,
    imageTokens: parts.imageCount * ESTIMATED_IMAGE_TOKENS,
  };
  for (const category of TEXT_CATEGORIES) {
    breakdown[category] = roughTokenEstimate(parts.text[category]);
  }
  const text = TEXT_CATEGORIES.map((category) => parts.text[category])
    .filter(Boolean)
    .join('\n');
  let estimateSource: 'local' | 'adapter' = 'local';
  if (adapter.countTokens) {
    try {
      const count = await adapter.countTokens({ text, model: request.model });
      if (Number.isFinite(count) && count >= 0) {
        apportionTextTokens(breakdown, Math.ceil(count));
        estimateSource = 'adapter';
      }
    } catch {
      // Counting is optional. Preserve the same visible projection on local fallback.
    }
  }
  return {
    inputTokensEstimate: Object.values(breakdown).reduce((total, count) => total + count, 0),
    breakdown,
    sourceBreakdown: apportionSourceTokens(breakdown, parts.sourceWeights),
    toolResultBreakdown: attributeToolResults(request, parts, breakdown.toolResultTokens),
    estimateSource,
    bodyChars: text.length,
    toolResultChars: parts.toolResultChars,
  };
}

function partitionProjection(projection: ModelContextProjection) {
  const sourceWeights = {
    messageTokens: emptySourceBreakdown(),
    toolResultTokens: emptySourceBreakdown(),
  };
  const buckets: Record<TextCategory, string[]> = {
    systemTokens: [],
    toolSchemaTokens: [],
    messageTokens: [],
    toolResultTokens: [],
    reasoningTokens: [],
  };
  const add = (
    category: TextCategory,
    value: unknown,
    source: ModelContextSource = 'unattributed',
  ) => {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    if (!text) return;
    if (category === 'messageTokens' || category === 'toolResultTokens') {
      // Keep serialized content with its source. Standalone bucket separators and merged
      // provider envelopes have no unique owner and remain unattributed.
      if (buckets[category].length) sourceWeights[category].unattributedTokens += tokenWeight('\n');
      const field = Object.hasOwn(SOURCE_CATEGORIES, source)
        ? SOURCE_CATEGORIES[source]
        : 'unattributedTokens';
      sourceWeights[category][field] += tokenWeight(text);
    }
    buckets[category].push(text);
  };
  add('systemTokens', projection.system);
  if (projection.tools.length) add('toolSchemaTokens', projection.tools);
  let imageCount = 0;
  let toolResultChars = 0;
  const toolResults: Array<{ callId: unknown; chars: number; bytes: number; weight: number }> = [];
  const addToolResult = (
    value: Record<string, unknown>,
    source: ModelContextSource,
    callId: unknown,
  ) => {
    add('toolResultTokens', value, source);
    const serialized = buckets.toolResultTokens.at(-1)!;
    toolResults.push({
      callId,
      chars: serialized.length,
      bytes: utf8Bytes(serialized),
      weight: tokenWeight(serialized),
    });
    toolResultChars += typeof value.content === 'string' ? value.content.length : 0;
  };
  for (const [messageIndex, value] of projection.messages.entries()) {
    const provenance = projection.messageSources?.[messageIndex];
    const source = provenance?.source ?? 'unattributed';
    if (!isRecord(value)) {
      add('messageTokens', value);
      continue;
    }
    const message = { ...value };
    for (const field of projection.reasoningFields ?? []) {
      if (message[field] !== undefined) {
        add('reasoningTokens', { [field]: message[field] });
        delete message[field];
      }
    }
    if (message.role === 'tool') {
      addToolResult(message, source, message.tool_call_id ?? message.call_id);
      continue;
    }
    if (Array.isArray(message.content)) {
      message.content = message.content.filter((block: unknown, blockIndex: number) => {
        if (!isRecord(block)) return true;
        if (['image', 'image_url', 'input_image'].includes(String(block.type))) {
          imageCount += 1;
          return false;
        }
        if (block.type === 'tool_result') {
          addToolResult(
            block,
            provenance?.contentSources?.[blockIndex] ?? source,
            block.tool_use_id,
          );
          return false;
        }
        if (block.type === 'thinking' || block.type === 'redacted_thinking') {
          add('reasoningTokens', block);
          return false;
        }
        return true;
      });
    }
    add(message.role === 'system' ? 'systemTokens' : 'messageTokens', message, source);
  }
  return {
    text: Object.fromEntries(
      TEXT_CATEGORIES.map((category) => [category, buckets[category].join('\n')]),
    ) as Record<TextCategory, string>,
    imageCount,
    toolResultChars,
    sourceWeights,
    toolResults,
  };
}

function attributeToolResults(
  request: ModelRequest,
  parts: ReturnType<typeof partitionProjection>,
  total: number,
): NonNullable<ContextUsageEvent['toolResultBreakdown']> {
  const calls = new Map(
    request.messages.flatMap((message) => message.toolCalls ?? []).map((call) => [call.id, call]),
  );
  const weightTotal = tokenWeight(parts.text.toolResultTokens);
  let cumulative = 0;
  let assigned = 0;
  const ranked = parts.toolResults
    .map((result) => {
      cumulative += result.weight;
      const target = weightTotal > 0 ? Math.round((cumulative / weightTotal) * total) : 0;
      const tokensEstimate = target - assigned;
      assigned = target;
      return { ...result, tokensEstimate };
    })
    .sort((a, b) => b.tokensEstimate - a.tokensEstimate || b.chars - a.chars);
  // Bound diagnostic CPU; large inputs keep sizes but no fingerprint. Never hash result bodies.
  let hashCharsRemaining = 64 * 1024;
  const largestResults = Object.fromEntries(
    ranked.slice(0, 12).map((result, index) => {
      const call = typeof result.callId === 'string' ? calls.get(result.callId) : undefined;
      let serialized: string | undefined;
      try {
        if (call) serialized = JSON.stringify(call.input);
      } catch {
        /* explicitly unavailable */
      }
      const canHash =
        serialized !== undefined &&
        serialized.length <= 8192 &&
        serialized.length <= hashCharsRemaining;
      if (canHash) hashCharsRemaining -= serialized!.length;
      return [
        `rank_${index + 1}`,
        {
          toolName: call && /^[A-Za-z0-9_.:-]{1,128}$/.test(call.name) ? call.name : null,
          toolCallIdHash: call && call.id.length <= 256 ? toolCallDiagnosticHash(call.id) : null,
          inputHash: canHash ? toolCallDiagnosticHash(serialized!) : null,
          inputChars: serialized?.length ?? null,
          inputBytes: serialized === undefined ? null : utf8Bytes(serialized),
          inputHashBudgetExceeded: serialized !== undefined && !canHash,
          projectedChars: result.chars,
          projectedBytes: result.bytes,
          tokensEstimate: result.tokensEstimate,
        },
      ];
    }),
  );
  return {
    resultCount: ranked.length,
    projectedChars: parts.text.toolResultTokens.length,
    projectedBytes: utf8Bytes(parts.text.toolResultTokens),
    omittedResultCount: Math.max(0, ranked.length - 12),
    omittedTokensEstimate: ranked.slice(12).reduce((sum, result) => sum + result.tokensEstimate, 0),
    unattributedTokensEstimate: total - assigned,
    largestResults,
  };
}

/** UTF-8 transport size without allocating a second copy of a potentially huge result. */
function utf8Bytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (
      code >= 0xd800 &&
      code <= 0xdbff &&
      text.charCodeAt(i + 1) >= 0xdc00 &&
      text.charCodeAt(i + 1) <= 0xdfff
    ) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

function apportionTextTokens(breakdown: Breakdown, total: number): void {
  const localTotal = TEXT_CATEGORIES.reduce((sum, category) => sum + breakdown[category], 0);
  let assigned = 0;
  let cumulative = 0;
  for (const category of TEXT_CATEGORIES) {
    cumulative += breakdown[category];
    const target = localTotal > 0 ? Math.round((cumulative / localTotal) * total) : 0;
    breakdown[category] = target - assigned;
    assigned = target;
  }
  if (!localTotal) breakdown.messageTokens = total;
}

function roughTokenEstimate(text: string): number {
  return Math.ceil(tokenWeight(text));
}

function tokenWeight(text: string): number {
  let ascii = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) <= 127) ascii += 1;
  }
  return ascii / 4 + (text.length - ascii) * 1.2;
}

function emptySourceBreakdown(): SourceBreakdown {
  return {
    skillEntryTokens: 0,
    skillReferenceTokens: 0,
    toolResultTokens: 0,
    historyTokens: 0,
    unattributedTokens: 0,
  };
}

/** Split already-computed parent estimates, never estimate or count the request again. */
function apportionSourceTokens(
  breakdown: Breakdown,
  weights: Record<AttributedCategory, SourceBreakdown>,
): SourceBreakdown {
  const result = emptySourceBreakdown();
  const sources = Object.values(SOURCE_CATEGORIES);
  for (const category of ['messageTokens', 'toolResultTokens'] as const) {
    const total = breakdown[category];
    const weightTotal = sources.reduce((sum, source) => sum + weights[category][source], 0);
    if (!weightTotal) {
      result.unattributedTokens += total;
      continue;
    }
    let cumulative = 0;
    let assigned = 0;
    for (const [index, source] of sources.entries()) {
      cumulative += weights[category][source];
      const target =
        index === sources.length - 1 ? total : Math.round((cumulative / weightTotal) * total);
      result[source] += target - assigned;
      assigned = target;
    }
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
