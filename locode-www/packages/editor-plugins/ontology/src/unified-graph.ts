import { ontologyText } from './i18n';
import { modelGraph, rows, type ModelEntry } from './model-graph';
import { semanticGraph } from './semantic-graph';

/** Graph edges are projections of declared references, not execution flow. */
export function unifiedGraph(model: ModelEntry) {
  const base = modelGraph(model);
  const actions = semanticGraph(model, 'actions');
  const policies = semanticGraph(model, 'policies');
  const nodes = new Map([...actions.nodes, ...policies.nodes].map((node) => [node.id, node]));
  const edges = [...base.edges, ...actions.edges, ...policies.edges];
  rows(model.objects).forEach((object, index) => {
    if (!Array.isArray(object.policyRefs)) return;
    object.policyRefs.forEach((ref) => {
      const matches = rows(model.policies).flatMap((policy, i) => (policy.id === ref ? [i] : []));
      if (matches.length === 1)
        edges.push({
          id: `objects:${index}:policy:${matches[0]}`,
          source: `policies:${matches[0]}`,
          target: `objects:${index}`,
          get label() {
            return ontologyText('unifiedgraph.unifiedGraph.label.applyToObject');
          },
        });
    });
  });
  return {
    objects: base.objects,
    nodes: [...nodes.values()],
    edges,
    issues: [...new Set([...base.issues, ...actions.issues, ...policies.issues])],
  };
}
