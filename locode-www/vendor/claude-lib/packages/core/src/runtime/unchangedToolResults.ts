import type { RuntimeToolCall } from '../protocol/tools.js';
import type { ReadFileStateEntry } from './fileState.js';
import type { RuntimeTool, ToolExecutionResult } from '../tools/types.js';

const MAX_SNAPSHOT_CHARS = 262_144;

export interface ToolResultObservation {
  context: string;
  tools: readonly RuntimeTool[];
  toolCallbacks: readonly unknown[];
  read?: ReadFileStateEntry;
  filePath?: string;
}

/** Bounded, in-memory evidence only. Unknown/cyclic/non-JSON state is not equality. */
export function toolObservationKey(value: unknown): string | undefined {
  const seen = new Set<object>();
  let remaining = MAX_SNAPSHOT_CHARS;
  const normalize = (item: unknown): unknown => {
    if (item === undefined) return ['undefined'];
    if (item === null) return ['null'];
    if (typeof item === 'boolean') return ['boolean', item];
    if (typeof item === 'string') {
      remaining -= item.length;
      if (remaining < 0) throw new Error('Snapshot too large');
      return ['string', item];
    }
    if (typeof item === 'number' && Number.isFinite(item)) return ['number', item];
    if (typeof item !== 'object' || item === null || seen.has(item))
      throw new Error('Unknown snapshot state');
    const prototype = Object.getPrototypeOf(item);
    if (!Array.isArray(item) && prototype !== Object.prototype && prototype !== null)
      throw new Error('Unknown snapshot object');
    seen.add(item);
    try {
      if (Array.isArray(item)) return ['array', item.map(normalize)];
      const descriptors = Object.getOwnPropertyDescriptors(item);
      if (Object.values(descriptors).some((descriptor) => descriptor.get || descriptor.set))
        throw new Error('Unknown snapshot accessor');
      return [
        'object',
        Object.keys(item)
          .sort()
          .map((key) => [key, normalize((item as Record<string, unknown>)[key])]),
      ];
    } finally {
      seen.delete(item);
    }
  };
  try {
    const key = JSON.stringify(normalize(value));
    return key.length <= MAX_SNAPSHOT_CHARS ? key : undefined;
  } catch {
    return undefined;
  }
}

function sameContext(a: ToolResultObservation, b: ToolResultObservation): boolean {
  return (
    a.context === b.context &&
    a.tools.length === b.tools.length &&
    a.tools.every((tool, index) => tool === b.tools[index]) &&
    a.toolCallbacks.length === b.toolCallbacks.length &&
    a.toolCallbacks.every((callback, index) => callback === b.toolCallbacks[index])
  );
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function fullVersionedRead(observation: ToolResultObservation): string | undefined {
  const read = observation.read;
  if (
    !observation.filePath ||
    !read ||
    typeof read.version !== 'string' ||
    !read.version ||
    !Number.isFinite(read.timestamp) ||
    read.offset !== 1 ||
    read.limit !== undefined ||
    read.isPartialView !== false
  )
    return undefined;
  return toolObservationKey({ filePath: observation.filePath, read });
}

export class UnchangedToolResultGuard {
  private previous?: { key: string; after: ToolResultObservation; read?: string };
  private consecutive = 0;

  get count(): number {
    return this.consecutive;
  }

  reset(): void {
    this.previous = undefined;
    this.consecutive = 0;
  }

  observe(input: {
    toolCall: RuntimeToolCall;
    result: ToolExecutionResult;
    before?: ToolResultObservation;
    after?: ToolResultObservation;
    disrupted: boolean;
  }): void {
    const { toolCall, result, before, after, disrupted } = input;
    const data = record(result.data);
    if (disrupted || result.isError || result.errorCode || !data || !before || !after) {
      this.reset();
      return;
    }
    let detail: unknown;
    let unchanged = sameContext(before, after) && !result.newMessages?.length;
    let read: string | undefined;
    if (toolCall.name === 'Skill') {
      const skill = record(data.skill);
      if (!skill || skill.context === 'fork' || typeof data.alreadyInContext !== 'boolean') {
        this.reset();
        return;
      }
      detail = skill;
      unchanged &&= data.alreadyInContext === true && !result.contextPatch?.refreshSkills;
    } else if (toolCall.name === 'Read') {
      const parsed = record(toolCall.input);
      read = fullVersionedRead(after);
      if (
        !parsed ||
        parsed.limit !== undefined ||
        parsed.pages !== undefined ||
        (parsed.offset !== undefined && parsed.offset !== 1) ||
        !read ||
        data.filePath !== after.filePath ||
        data.version !== after.read?.version ||
        data.startLine !== 1 ||
        !Number.isSafeInteger(data.numLines) ||
        data.numLines !== data.totalLines ||
        data.truncated !== false
      ) {
        this.reset();
        return;
      }
      detail = data;
      unchanged &&= fullVersionedRead(before) === read;
    } else {
      this.reset();
      return;
    }
    const key = toolObservationKey({ name: toolCall.name, input: toolCall.input, detail });
    if (!key) {
      this.reset();
      return;
    }
    // First observation is a baseline: a provider can also establish host readiness.
    this.consecutive =
      unchanged &&
      this.previous?.key === key &&
      this.previous.read === read &&
      sameContext(this.previous.after, before)
        ? this.consecutive + 1
        : 0;
    this.previous = { key, after, read };
  }
}
