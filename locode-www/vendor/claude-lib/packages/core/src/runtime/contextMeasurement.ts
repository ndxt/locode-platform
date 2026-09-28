import type {
  ModelAdapter,
  ModelContextProjection,
  ModelContextSource,
  ModelRequest,
} from '../adapters/types.js';
import { projectModelContext } from '../adapters/contextProjection.js';
import type { ContextUsageEvent } from '../protocol/events.js';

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
      add('toolResultTokens', message, source);
      toolResultChars += typeof message.content === 'string' ? message.content.length : 0;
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
          add('toolResultTokens', block, provenance?.contentSources?.[blockIndex] ?? source);
          toolResultChars += typeof block.content === 'string' ? block.content.length : 0;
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
  };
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
