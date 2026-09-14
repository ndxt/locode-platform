import { validatePageStaticDocument, type PageSchema } from '@shenbi/schema';

const equal = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => equal(v, b[i]));
  if (record(a) && record(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && equal(a[key], b[key]))
    );
  }
  return false;
};
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const identified = (value: unknown): value is Array<Record<string, unknown> & { id: string }> =>
  Array.isArray(value) &&
  value.every((item) => record(item) && typeof item.id === 'string' && item.id.length > 0) &&
  new Set(value.map((item) => item.id)).size === value.length;

/** Reconcile review drafts only. Conflicts retain the current editor value and prevent automatic acceptance. */
export function reconcileOntologyPageDraft(
  base: PageSchema,
  current: PageSchema,
  generated: PageSchema,
) {
  if (!base.id || base.id !== current.id || base.id !== generated.id)
    throw new Error('只能合并同一页面的生成基线与编辑版本');
  const conflicts: string[] = [];
  function merge(old: unknown, edited: unknown, next: unknown, path: string): unknown {
    if (equal(edited, old)) return structuredClone(next);
    if (equal(next, old) || equal(edited, next)) return structuredClone(edited);
    if (record(old) && record(edited) && record(next)) {
      const result: Record<string, unknown> = {};
      for (const key of new Set([
        ...Object.keys(old),
        ...Object.keys(edited),
        ...Object.keys(next),
      ])) {
        const value = merge(
          old[key],
          edited[key],
          next[key],
          `${path}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`,
        );
        if (value !== undefined)
          Object.defineProperty(result, key, {
            value,
            enumerable: true,
            writable: true,
            configurable: true,
          });
      }
      return result;
    }
    // Editor node arrays use stable semantic IDs. Preserve manual order; append new generated nodes.
    // Options/rules without IDs are atomic so independent-looking edits cannot corrupt their meaning.
    if (identified(old) && identified(edited) && identified(next)) {
      const index = (items: typeof old) => new Map(items.map((item) => [item.id, item]));
      const oldMap = index(old),
        editedMap = index(edited),
        nextMap = index(next);
      const ids = [
        ...edited.map((item) => item.id),
        ...next.filter((item) => !editedMap.has(item.id)).map((item) => item.id),
      ];
      return ids
        .map((id) =>
          merge(
            oldMap.get(id),
            editedMap.get(id),
            nextMap.get(id),
            `${path}/id=${encodeURIComponent(id)}`,
          ),
        )
        .filter((item) => item !== undefined);
    }
    conflicts.push(path);
    return structuredClone(edited);
  }
  const page = merge(base, current, generated, '') as PageSchema;
  const validation = validatePageStaticDocument(page);
  return { page, conflicts, validation, ready: conflicts.length === 0 && validation.ok };
}
