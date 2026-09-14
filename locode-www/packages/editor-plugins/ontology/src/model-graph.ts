export type ModelEntry = Record<string, unknown>;
export const record = (value: unknown): value is ModelEntry =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
export const rows = (value: unknown): ModelEntry[] =>
  Array.isArray(value) ? value.filter(record) : [];
export const label = (value: unknown): string => (typeof value === 'string' ? value : '');
export const isSemanticId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z][a-zA-Z0-9._-]*$/.test(value);
export const cardinalityNames: Record<string, string> = {
  'one-to-one': '一对一',
  'one-to-many': '一对多',
  'many-to-one': '多对一',
  'many-to-many': '多对多',
};
export const cardinalities = Object.keys(cardinalityNames);

/** Projection only: identities and business rules remain in the source document. */
export function modelGraph(value: ModelEntry) {
  const invalid = ['objects', 'links'].filter(
    (key) => value[key] !== undefined && (!Array.isArray(value[key]) || !value[key].every(record)),
  );
  if (invalid.length)
    return {
      objects: [],
      edges: [],
      issues: [`集合格式不正确：${invalid.join('、')}；请通过 JSON 修正，原文已保留。`],
    };
  const objects = rows(value.objects);
  const issues: string[] = [];
  const identities = new Map<string, number[]>();
  objects.forEach((object, index) => {
    const id = label(object.id);
    identities.set(id, [...(identities.get(id) ?? []), index]);
    if (!id || identities.get(id)!.length > 1) issues.push(`对象 ID 缺失或重复：${id || '未填写'}`);
  });
  const edges = rows(value.links).flatMap((link, index) => {
    const from = identities.get(label(link.from));
    const to = identities.get(label(link.to));
    if (!label(link.from) || !label(link.to) || from?.length !== 1 || to?.length !== 1) {
      issues.push(`关系 ${label(link.displayName) || label(link.id)} 的端点不存在或不唯一`);
      return [];
    }
    return [
      {
        id: `links:${index}`,
        source: `objects:${from[0]}`,
        target: `objects:${to[0]}`,
        label: `${label(link.displayName) || label(link.id)} · ${label(link.cardinality) || '基数待确认'}`,
      },
    ];
  });
  return { objects, edges, issues };
}

export function objectSemantics(value: ModelEntry, objectId: string) {
  return {
    actions: rows(value.actions).filter((item) => item.target === objectId),
    lifecycles: rows(value.lifecycles).filter((item) => item.object === objectId),
    policies: rows(value.policies).filter((item) => item.object === objectId),
    intents: rows(value['x-action-intents']).filter((item) => item.target === objectId),
  };
}
