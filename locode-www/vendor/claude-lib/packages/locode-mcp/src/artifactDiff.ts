import type { LocodeArtifactDiffChange, LocodeArtifactDiffValue } from './types.js';
import { sha256Hex } from './sha256.js';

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
) {
  let total = 0;
  const changes: LocodeArtifactDiffChange[] = [];
  function add(path: string, left: unknown, right: unknown) {
    const index = total++;
    if (index < offset || changes.length >= limit) return;
    changes.push({
      path,
      type: left === undefined ? 'added' : right === undefined ? 'removed' : 'changed',
      ...(left !== undefined ? { beforeValue: summarize(left) } : {}),
      ...(right !== undefined ? { afterValue: summarize(right) } : {}),
    });
  }
  function visit(left: unknown, right: unknown, path: string) {
    if (Object.is(left, right)) return;
    if (isContainer(left) && isContainer(right) && Array.isArray(left) === Array.isArray(right)) {
      const leftRecord = left as Record<string, unknown>;
      const rightRecord = right as Record<string, unknown>;
      for (const key of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
        const child = Array.isArray(left) ? `${path}[${key}]` : `${path}.${key}`;
        if (!Object.hasOwn(left, key)) add(child, undefined, rightRecord[key]);
        else if (!Object.hasOwn(right, key)) add(child, leftRecord[key], undefined);
        else visit(leftRecord[key], rightRecord[key], child);
      }
    } else add(path, left, right);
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
      preview: value.slice(0, 160),
      truncated: value.length > 160,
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
