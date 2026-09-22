import type { ModelAdapter, ModelContextProjection, ModelRequest } from '../adapters/types.js';
import { projectModelContext } from '../adapters/contextProjection.js';
import type { ContextUsageEvent } from '../protocol/events.js';

type Breakdown = NonNullable<ContextUsageEvent['breakdown']>;
type TextCategory = Exclude<keyof Breakdown, 'imageTokens'>;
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
    estimateSource,
    bodyChars: text.length,
    toolResultChars: parts.toolResultChars,
  };
}

function partitionProjection(projection: ModelContextProjection) {
  const buckets: Record<TextCategory, string[]> = {
    systemTokens: [],
    toolSchemaTokens: [],
    messageTokens: [],
    toolResultTokens: [],
    reasoningTokens: [],
  };
  const add = (category: TextCategory, value: unknown) => {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    if (text) buckets[category].push(text);
  };
  add('systemTokens', projection.system);
  if (projection.tools.length) add('toolSchemaTokens', projection.tools);
  let imageCount = 0;
  let toolResultChars = 0;
  for (const value of projection.messages) {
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
      add('toolResultTokens', message);
      toolResultChars += typeof message.content === 'string' ? message.content.length : 0;
      continue;
    }
    if (Array.isArray(message.content)) {
      message.content = message.content.filter((block: unknown) => {
        if (!isRecord(block)) return true;
        if (['image', 'image_url', 'input_image'].includes(String(block.type))) {
          imageCount += 1;
          return false;
        }
        if (block.type === 'tool_result') {
          add('toolResultTokens', block);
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
    add(message.role === 'system' ? 'systemTokens' : 'messageTokens', message);
  }
  return {
    text: Object.fromEntries(
      TEXT_CATEGORIES.map((category) => [category, buckets[category].join('\n')]),
    ) as Record<TextCategory, string>,
    imageCount,
    toolResultChars,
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
  let ascii = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) <= 127) ascii += 1;
  }
  return Math.ceil(ascii / 4 + (text.length - ascii) * 1.2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
