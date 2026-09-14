import { isSemanticId, label, record, rows, type ModelEntry } from './model-graph';

export function selectedDefinitions(
  model: ModelEntry,
  targets: string[],
  includeInternalLinks = true,
) {
  targets = [...new Set(targets)];
  if (includeInternalLinks) {
    const ids = new Set(
      targets
        .filter((target) => target.startsWith('objects:'))
        .map((target) => rows(model.objects)[Number(target.split(':')[1])]?.id),
    );
    rows(model.links).forEach((link, index) => {
      if (ids.has(link.from) && ids.has(link.to) && !targets.includes(`links:${index}`))
        targets.push(`links:${index}`);
    });
  }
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

export interface ReferenceHit {
  path: string;
  value: string;
  id: string;
  kind: 'reference' | 'text';
  target?: string;
}

/** Exact references are distinguished from uncertain extension/expression text. Both require review. */
export function definitionReferences(model: ModelEntry, targets: string[]): ReferenceHit[] {
  const selected = selectedDefinitions(model, targets, false);
  const ids = [...rows(selected.objects), ...rows(selected.links)].map((entry) => label(entry.id));
  const hits: ReferenceHit[] = [];
  const walk = (value: unknown, path: string, target?: string, key?: string) => {
    if (typeof value === 'string') {
      ids.forEach((id) => {
        if (id && value.includes(id))
          hits.push({
            path,
            value,
            id,
            kind:
              value === id &&
              ['from', 'to', 'target', 'object', 'action', 'link'].includes(key ?? '')
                ? 'reference'
                : 'text',
            ...(target ? { target } : {}),
          });
      });
    } else if (Array.isArray(value))
      value.forEach((item, index) => walk(item, `${path}[${index}]`, target, key));
    else if (record(value))
      Object.entries(value).forEach(([field, item]) =>
        walk(item, `${path}.${field}`, target, field),
      );
  };
  Object.entries(model).forEach(([collection, value]) => {
    if (Array.isArray(value))
      value.forEach((entry, index) => {
        const target = `${collection}:${index}`;
        if (!targets.includes(target)) walk(entry, `$.${collection}[${index}]`, target);
      });
    else walk(value, `$.${collection}`);
  });
  return hits;
}

/** Never cascade deletion into relationships, actions, policies or unknown extensions. */
export function deleteDefinitions(model: ModelEntry, targets: string[]) {
  selectedDefinitions(model, targets, false);
  const hits = definitionReferences(model, targets);
  if (hits.length)
    throw new Error(
      `仍可能存在引用：${hits.map((hit) => `${hit.path}（${hit.kind === 'reference' ? '明确引用' : '文本命中，需核对'}：${hit.id}）`).join('；')}；未删除任何内容`,
    );
  const next = { ...model };
  for (const collection of ['objects', 'links']) {
    const entries = model[collection];
    if (entries !== undefined) {
      if (!Array.isArray(entries) || !entries.every(record)) throw new Error('集合格式不正确');
      next[collection] = entries.filter((_, index) => !targets.includes(`${collection}:${index}`));
    }
  }
  return next;
}

/** Only declared relationship endpoints are remapped; extension contents stay verbatim. */
export function remapDefinitions(fragment: ModelEntry, objects: ModelEntry[], links: ModelEntry[]) {
  const originals = rows(fragment.objects);
  const ids = new Map(originals.map((entry, index) => [entry.id, objects[index]?.id]));
  return {
    objects,
    links: links.map((link) => ({
      ...link,
      from: ids.get(link.from) ?? link.from,
      to: ids.get(link.to) ?? link.to,
    })),
  };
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
      if (!isSemanticId(entry.id) || ids.has(entry.id))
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

export function propertyReferences(
  model: ModelEntry,
  objectIndex: number,
  propertyIndex: number,
): ReferenceHit[] {
  const property = rows(rows(model.objects)[objectIndex]?.properties)[propertyIndex];
  const id = label(property?.id);
  if (!id)
    return [
      {
        path: `$.objects[${objectIndex}].properties[${propertyIndex}].id`,
        value: '字段 ID 缺失，请先修正原文',
        id: '',
        kind: 'text',
        target: 'json',
      },
    ];
  const ignored = `$.objects[${objectIndex}].properties[${propertyIndex}]`;
  const hits: ReferenceHit[] = [];
  const walk = (value: unknown, path: string) => {
    if (path === ignored) return;
    if (typeof value === 'string' && value.includes(id)) {
      // Another declaration is not a reference to this field.
      if (/^\$\.objects\[\d+\](\.properties\[\d+\])?\.id$/.test(path)) return;
      const exact =
        value === id && /\.(property|stateProperty)$|\.key\.properties\[\d+\]$/.test(path);
      const match = /^\$\.(objects|links|actions|policies)\[(\d+)\](?:\.properties\[(\d+)\])?/.exec(
        path,
      );
      const target = match
        ? `${match[1]}:${match[2]}${match[3] ? `:properties:${match[3]}` : ''}`
        : 'json';
      hits.push({ path, value, id, kind: exact ? 'reference' : 'text', target });
    } else if (Array.isArray(value))
      value.forEach((entry, index) => walk(entry, `${path}[${index}]`));
    else if (record(value))
      Object.entries(value).forEach(([key, entry]) => walk(entry, `${path}.${key}`));
  };
  walk(model, '$');
  return hits;
}
export function deleteProperty(model: ModelEntry, objectIndex: number, propertyIndex: number) {
  const hits = propertyReferences(model, objectIndex, propertyIndex);
  if (hits.length) throw new Error(`请先处理字段引用：${hits.map((hit) => hit.path).join('；')}`);
  const objects = rows(model.objects);
  const object = objects[objectIndex];
  if (!object || !Array.isArray(object.properties) || !object.properties.every(record))
    throw new Error('属性集合格式不正确');
  const properties = object.properties;
  return {
    ...model,
    objects: objects.map((entry, index) =>
      index === objectIndex
        ? { ...entry, properties: properties.filter((_, i) => i !== propertyIndex) }
        : entry,
    ),
  };
}
