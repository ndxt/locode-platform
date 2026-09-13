import { label, record, type ModelEntry } from './model-graph';

export function addModelLink(model: ModelEntry, link: ModelEntry): ModelEntry {
  if (
    !Array.isArray(model.objects) ||
    !model.objects.every(record) ||
    (model.links !== undefined && (!Array.isArray(model.links) || !model.links.every(record)))
  )
    throw new Error('对象或关系格式不正确，请先修正');
  const links = (model.links ?? []) as ModelEntry[];
  if (!/^[a-z][a-zA-Z0-9._-]*$/.test(label(link.id)) || !label(link.displayName).trim())
    throw new Error('请填写有效关系 ID 和业务名称');
  if (links.some((item) => item.id === link.id)) throw new Error('关系 ID 已存在');
  if (
    !['one-to-one', 'one-to-many', 'many-to-one', 'many-to-many'].includes(label(link.cardinality))
  )
    throw new Error('请明确关系基数');
  for (const endpoint of [link.from, link.to])
    if (!label(endpoint) || model.objects.filter((item) => item.id === endpoint).length !== 1)
      throw new Error('关系端点不存在或不唯一');
  return { ...model, links: [...links, { ...link, source: { kind: 'manual' } }] };
}
