import type { BatchCheck } from './batchProgress.js';

export function valueAtPointer(document: unknown, pointer: string): unknown {
  if (!pointer) return document;
  if (!pointer.startsWith('/')) throw new Error(`Invalid JSON pointer: ${pointer}`);
  return pointer
    .slice(1)
    .split('/')
    .reduce<unknown>((value, segment) => {
      const key = segment.replaceAll('~1', '/').replaceAll('~0', '~');
      return value && typeof value === 'object' && Object.hasOwn(value, key)
        ? (value as Record<string, unknown>)[key]
        : undefined;
    }, document);
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

export function sameBatchCheck(left: BatchCheck, right: BatchCheck): boolean {
  return canonical(left) === canonical(right);
}

export function validBatchReference(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const reference = value as Record<string, unknown>;
  return (
    typeof reference.target === 'string' &&
    !!reference.target.trim() &&
    typeof reference.pointer === 'string' &&
    /^(\/.*)?$/.test(reference.pointer) &&
    (reference.source === undefined ||
      reference.source === 'actual' ||
      reference.source === 'identity') &&
    Object.keys(reference).every((key) => ['target', 'pointer', 'source'].includes(key))
  );
}

export async function fingerprint(value: unknown): Promise<string> {
  const hash = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(canonical(value)),
  );
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
