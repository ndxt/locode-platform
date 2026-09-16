import { isSemanticId, label, record, rows, type ModelEntry } from './model-graph';

export const propertyTypes = [
  'string',
  'text',
  'integer',
  'number',
  'boolean',
  'date',
  'datetime',
  'enum',
  'money',
  'objectKey',
  'json',
];
export function patchEntry(model: ModelEntry, target: string, patch: ModelEntry): ModelEntry {
  const [collection, rawIndex, child, rawChildIndex] = target.split(':');
  if (!collection) throw new Error('请选择模型元素');
  const entries = model[collection];
  const index = Number(rawIndex);
  if (!Array.isArray(entries) || !entries.every(record) || !record(entries[index]))
    throw new Error('集合格式不正确，请通过 JSON 修正');
  let next = { ...entries[index], ...patch };
  if (child === 'properties') {
    const properties = entries[index].properties;
    const childIndex = Number(rawChildIndex);
    if (!Array.isArray(properties) || !properties.every(record) || !record(properties[childIndex]))
      throw new Error('属性集合格式不正确');
    next = {
      ...entries[index],
      properties: properties.map((entry, i) => (i === childIndex ? { ...entry, ...patch } : entry)),
    };
  }
  return { ...model, [collection]: entries.map((entry, i) => (i === index ? next : entry)) };
}
export function addDefinition(
  model: ModelEntry,
  collection: 'objects' | 'properties',
  entry: ModelEntry,
  objectIndex?: number,
) {
  const owner = collection === 'objects' ? model : rows(model.objects)[objectIndex ?? -1];
  if (!owner) throw new Error('请选择对象');
  const entries = owner[collection] ?? [];
  if (!Array.isArray(entries) || !entries.every(record))
    throw new Error('集合格式不正确，请通过 JSON 修正');
  if (!isSemanticId(entry.id) || !label(entry.displayName).trim())
    throw new Error('请填写有效 ID 和名称（ID 以小写字母开头）');
  if (entries.some((item) => item.id === entry.id)) throw new Error('ID 已存在');
  const next = [
    ...entries,
    collection === 'objects'
      ? { ...entry, key: { properties: [] }, properties: [] }
      : { type: 'string', ...entry },
  ];
  return collection === 'objects'
    ? { ...model, objects: next }
    : patchEntry(model, `objects:${objectIndex}`, { properties: next });
}
export function searchModel(model: ModelEntry, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [];
  const objects = rows(model.objects).flatMap((object, index) => {
    const name = label(object.displayName) || label(object.id);
    const matches = (entry: ModelEntry) =>
      `${label(entry.id)} ${label(entry.displayName)}`.toLocaleLowerCase().includes(needle);
    return [
      ...(matches(object) ? [{ target: `objects:${index}`, label: name, kind: '对象' }] : []),
      ...rows(object.properties).flatMap((property, pi) =>
        matches(property)
          ? [
              {
                target: `objects:${index}:properties:${pi}`,
                label: `${name} / ${label(property.displayName) || label(property.id)}`,
                kind: '字段',
              },
            ]
          : [],
      ),
    ];
  });
  return [
    ...objects,
    ...(['actions', 'policies', 'links'] as const).flatMap((collection) =>
      rows(model[collection]).flatMap((entry, index) =>
        `${label(entry.id)} ${label(entry.displayName)}`.toLocaleLowerCase().includes(needle)
          ? [
              {
                target: `${collection}:${index}`,
                label: label(entry.displayName) || label(entry.id),
                kind:
                  collection === 'actions' ? '动作' : collection === 'policies' ? '权限' : '关系',
              },
            ]
          : [],
      ),
    ),
  ];
}

export function propertyPrecisionError(property: ModelEntry) {
  if (property.scale === undefined) return '';
  if (
    !['integer', 'number', 'money'].includes(label(property.type)) ||
    !Number.isInteger(property.scale) ||
    Number(property.scale) < 0 ||
    Number(property.scale) > 18 ||
    (property.type === 'integer' && property.scale !== 0)
  )
    return '小数位数与当前类型不一致，请在字段配置中修正；原规则未自动删除。';
  return '';
}
