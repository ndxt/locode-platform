import { label, record, rows, type ModelEntry } from './model-graph';

export function semanticGraph(
  model: ModelEntry,
  layer: 'actions' | 'policies',
  focusObject?: string,
) {
  const objects = rows(model.objects);
  const entries = rows(model[layer]);
  const nodes = objects.map((item, index) => ({
    id: `objects:${index}`,
    position: { x: 0, y: index * 120 },
    data: { label: label(item.displayName) || label(item.id), entry: item, collection: 'objects' },
  }));
  entries.forEach((item, index) =>
    nodes.push({
      id: `${layer}:${index}`,
      position: { x: 350, y: index * 120 },
      data: { label: label(item.displayName) || label(item.id), entry: item, collection: layer },
    }),
  );
  const issues: string[] = [];
  const edges = entries.flatMap((item, index) => {
    const target = layer === 'actions' ? item.target : item.object;
    const matches = objects.flatMap((object, i) =>
      object.id === target && label(target) ? [i] : [],
    );
    if (matches.length !== 1) {
      issues.push(`${label(item.id)} 的对象引用不存在或不唯一`);
      return [];
    }
    return [
      {
        id: `${layer}:${index}:object`,
        source: `objects:${matches[0]}`,
        target: `${layer}:${index}`,
        label: layer === 'actions' ? '业务动作' : '权限策略',
      },
    ];
  });
  if (layer === 'policies') {
    rows(model.actions).forEach((action, index) => {
      const policy = record(action.security) ? action.security.policy : undefined;
      if (!label(policy)) return;
      const matches = entries.flatMap((item, i) =>
        item.id === policy && item.object === action.target ? [i] : [],
      );
      if (matches.length !== 1) {
        issues.push(`动作 ${label(action.id)} 的权限策略不存在、不唯一或对象不匹配`);
        return;
      }
      nodes.push({
        id: `actions:${index}`,
        position: { x: 700, y: index * 120 },
        data: {
          label: label(action.displayName) || label(action.id),
          entry: action,
          collection: 'actions',
        },
      });
      edges.push({
        id: `actions:${index}:policy`,
        source: `policies:${matches[0]}`,
        target: `actions:${index}`,
        label: '约束动作',
      });
    });
  }
  if (focusObject) {
    const roots = nodes.filter(
      (node) => node.data.collection === 'objects' && node.data.entry.id === focusObject,
    );
    if (roots.length === 1) {
      const visible = new Set([roots[0]!.id]);
      for (let i = 0; i < 2; i++)
        edges.forEach((edge) => {
          if (visible.has(edge.source)) visible.add(edge.target);
        });
      return {
        nodes: nodes.filter((node) => visible.has(node.id)),
        edges: edges.filter((edge) => visible.has(edge.source) && visible.has(edge.target)),
        issues,
      };
    }
  }
  return { nodes, edges, issues };
}
