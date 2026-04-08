import type { ParsedToolCall } from './types';

const TOOL_CALL_PATTERN = /<tool\s+name="([^"]+)"\s*>([\s\S]*?)<\/tool>/i;

function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('```')) {
    return trimmed;
  }
  return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
}

function closeBalancedJsonObject(source: string): string {
  const start = source.indexOf('{');
  if (start === -1) {
    return source;
  }

  const closers: string[] = [];
  let inString = false;
  let escaped = false;
  let result = '';

  for (let index = start; index < source.length; index += 1) {
    const char = source[index]!;
    result += char;

    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === '\\') {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      closers.push('}');
      continue;
    }
    if (char === '[') {
      closers.push(']');
      continue;
    }
    if ((char === '}' || char === ']') && closers.length > 0) {
      const expected = closers[closers.length - 1];
      if (expected === char) {
        closers.pop();
        if (closers.length === 0) {
          return result;
        }
      }
    }
  }

  return `${result}${closers.reverse().join('')}`;
}

function parseToolInput(name: string, rawInput: string): Record<string, unknown> {
  const normalized = stripCodeFence(rawInput);
  const attempts = [normalized, closeBalancedJsonObject(normalized)];

  for (const candidate of attempts) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next recovery strategy.
    }
  }

  throw new Error(`Tool "${name}" input must be a valid JSON object`);
}

export function parseToolCall(responseText: string): ParsedToolCall | null {
  const match = TOOL_CALL_PATTERN.exec(responseText);
  if (!match) {
    return null;
  }

  const name = match[1];
  const rawInput = match[2];
  if (!name || rawInput === undefined) {
    return null;
  }

  return {
    name,
    input: parseToolInput(name, rawInput),
    raw: match[0],
  };
}
