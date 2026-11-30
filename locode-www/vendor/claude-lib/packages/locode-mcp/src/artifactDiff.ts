import type {
  LocodeArtifactDiffChange,
  LocodeArtifactDiffValue,
  LocodeArtifactType,
} from './types.js';
import { sha256Hex } from './sha256.js';

const MAX_PREVIEW_LENGTH = 160;

// Browser-safe, content-bound pagination. These are comparison digests, not native publication versions.
export async function artifactDiffDigest(value: unknown): Promise<string> {
  const serialized = JSON.stringify(canonical(value));
  if (serialized === undefined) throw new Error('Diff proposed content is required.');
  return sha256Hex(serialized);
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

export function projectArtifactDiff(
  before: unknown,
  after: unknown,
  offset: number,
  limit: number,
  docType?: LocodeArtifactType,
) {
  let total = 0;
  const changes: LocodeArtifactDiffChange[] = [];
  function add(path: string, left: unknown, right: unknown, elementId?: string) {
    const index = total++;
    if (index < offset || changes.length >= limit) return;
    changes.push({
      path,
      ...(elementId ? { elementId } : {}),
      type: left === undefined ? 'added' : right === undefined ? 'removed' : 'changed',
      ...(left !== undefined ? { beforeValue: summarize(left) } : {}),
      ...(right !== undefined ? { afterValue: summarize(right) } : {}),
    });
  }
  function visit(left: unknown, right: unknown, path: string, elementId?: string) {
    if (Object.is(left, right)) return;
    if (isContainer(left) && isContainer(right) && Array.isArray(left) === Array.isArray(right)) {
      const leftRecord = left as Record<string, unknown>;
      const rightRecord = right as Record<string, unknown>;
      const flowElements =
        docType === 'flow' && Array.isArray(left) && (path === '$.nodes' || path === '$.edges');
      for (const key of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
        const child = Array.isArray(left) ? `${path}[${key}]` : `${path}.${key}`;
        const hasLeft = Object.hasOwn(left, key);
        const hasRight = Object.hasOwn(right, key);
        const leftValue = hasLeft ? leftRecord[key] : undefined;
        const rightValue = hasRight ? rightRecord[key] : undefined;
        const childId = flowElements ? flowElementId(leftValue, rightValue) : elementId;
        if (!hasLeft || !hasRight) add(child, leftValue, rightValue, childId);
        else visit(leftValue, rightValue, child, childId);
      }
    } else add(path, left, right, elementId);
  }
  visit(before, after, '$');
  return {
    changed: total > 0,
    changes,
    changePage: {
      total,
      offset,
      limit,
      returned: changes.length,
      nextOffset: offset + changes.length < total ? offset + changes.length : null,
    },
  };
}

function flowElementId(before: unknown, after: unknown): string | undefined {
  const element = before === undefined ? after : before;
  if (!isContainer(element) || !('id' in element) || typeof element.id !== 'string') return;
  // Positional comparison can put two different elements at the same index after a reorder.
  if (
    before !== undefined &&
    after !== undefined &&
    (!isContainer(after) || !('id' in after) || after.id !== element.id)
  )
    return;
  if (element.id.length <= MAX_PREVIEW_LENGTH) return element.id;
}

function isContainer(value: unknown): value is object {
  return value !== null && typeof value === 'object';
}

function summarize(value: unknown): LocodeArtifactDiffValue {
  if (value === null) return { kind: 'null', value: null };
  if (typeof value === 'boolean') return { kind: 'boolean', value };
  if (typeof value === 'number') return { kind: 'number', value };
  if (typeof value === 'string') {
    return {
      kind: 'string',
      length: value.length,
      preview: value.slice(0, MAX_PREVIEW_LENGTH),
      truncated: value.length > MAX_PREVIEW_LENGTH,
    };
  }
  if (Array.isArray(value)) return { kind: 'array', length: value.length };
  const keys = Object.keys(value as object);
  return {
    kind: 'object',
    length: keys.length,
    preview: keys
      .slice(0, 8)
      .map((key) => key.slice(0, 40))
      .join(', '),
    truncated: keys.length > 8 || keys.some((key) => key.length > 40),
  };
}
