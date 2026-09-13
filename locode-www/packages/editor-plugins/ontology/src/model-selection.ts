import { label, record, type ModelEntry } from './model-graph';

export function selectedDefinitions(model: ModelEntry, targets: string[]) {
  const result: ModelEntry = { objects: [], links: [] };
  for (const target of targets) {
    const [collection, index] = target.split(':');
    if (collection !== 'objects' && collection !== 'links') throw new Error('请选择对象或关系');
    const entries = model[collection];
    if (!Array.isArray(entries) || !entries.every(record) || !record(entries[Number(index)]))
      throw new Error('集合格式不正确，请通过 JSON 修正');
    (result[collection] as ModelEntry[]).push(entries[Number(index)]!);
  }
  return result;
}

/** Never cascade deletion into actions, policies, expressions or extension metadata. */
export function deleteDefinitions(model: ModelEntry, targets: string[]) {
  const selected = selectedDefinitions(model, targets);
  const next = { ...model };
  for (const collection of ['objects', 'links']) {
    const entries = model[collection];
    if (entries !== undefined) {
      if (!Array.isArray(entries) || !entries.every(record)) throw new Error('集合格式不正确');
      next[collection] = entries.filter((_, index) => !targets.includes(`${collection}:${index}`));
    }
  }
  const remainder = JSON.stringify(next);
  for (const entry of [
    ...(selected.objects as ModelEntry[]),
    ...(selected.links as ModelEntry[]),
  ]) {
    const id = label(entry.id);
    if (!id || remainder.includes(id))
      throw new Error(
        `仍可能存在 ${id || '未命名元素'} 的引用，请先通过 JSON 核对并处理；未删除任何内容`,
      );
  }
  return next;
}

/** Pasted definitions are reviewed explicitly and must use new semantic identities. */
export function pasteDefinitions(model: ModelEntry, source: string) {
  const pasted: unknown = JSON.parse(source);
  if (!record(pasted) || Object.keys(pasted).some((key) => !['objects', 'links'].includes(key)))
    throw new Error('请提供仅含 objects 和 links 的定义片段');
  const next = { ...model };
  for (const collection of ['objects', 'links']) {
    const incoming = pasted[collection] ?? [];
    const existing = model[collection] ?? [];
    if (
      !Array.isArray(incoming) ||
      !incoming.every(record) ||
      !Array.isArray(existing) ||
      !existing.every(record)
    )
      throw new Error('对象或关系集合格式不正确');
    const ids = new Set(existing.map((entry) => entry.id));
    for (const entry of incoming) {
      if (!/^[a-z][a-zA-Z0-9._-]*$/.test(label(entry.id)) || ids.has(entry.id))
        throw new Error('请为粘贴元素填写新的、无重复的语义 ID，并核对关系端点');
      ids.add(entry.id);
    }
    next[collection] = [...existing, ...incoming];
  }
  const objects = next.objects as ModelEntry[];
  for (const link of (pasted.links ?? []) as ModelEntry[]) {
    if (
      ![link.from, link.to].every(
        (id) => label(id) && objects.filter((object) => object.id === id).length === 1,
      )
    )
      throw new Error('粘贴关系端点不存在或不唯一');
  }
  return next;
}
