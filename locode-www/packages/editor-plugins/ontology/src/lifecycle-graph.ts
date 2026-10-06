import { label, rows, type ModelEntry } from './model-graph';
import { ontologyText } from './i18n';

/** State identifiers are scoped to one lifecycle. No implied transitions or terminal states. */
export function lifecycleGraph(model: ModelEntry, lifecycle: ModelEntry) {
  const transitions = rows(lifecycle.transitions);
  const ids = new Set<string>();
  const add = (value: unknown) => {
    if (label(value)) ids.add(label(value));
  };
  add(lifecycle.initial);
  if (Array.isArray(lifecycle.states)) lifecycle.states.forEach(add);
  transitions.forEach((transition) => {
    if (Array.isArray(transition.from)) transition.from.forEach(add);
    add(transition.to);
  });
  const object = rows(model.objects).find((item) => item.id === lifecycle.object);
  const property = rows(object?.properties).find((item) => item.id === lifecycle.stateProperty);
  const values = rows(rows(model.valueTypes).find((item) => item.id === property?.enumRef)?.values);
  const stateIds = [...ids];
  const nodes = stateIds.map((id, index) => ({
    id: `state:${index}`,
    position: { x: (index % 2) * 230, y: Math.floor(index / 2) * 150 },
    data: {
      label:
        id === lifecycle.initial
          ? ontologyText('lifecycle.initialState', {
              name: label(values.find((value) => value.id === id)?.label) || id,
            })
          : label(values.find((value) => value.id === id)?.label) || id,
    },
  }));
  const edges = transitions.flatMap((transition, index) => {
    const actions = rows(model.actions).filter(
      (action) => action.id === transition.action && action.target === lifecycle.object,
    );
    const action = actions.length === 1 ? actions[0] : undefined;
    return Array.isArray(transition.from)
      ? transition.from
          .filter((from) => label(from) && label(transition.to))
          .map((from, fromIndex) => ({
            id: `transition:${index}:${fromIndex}`,
            source: `state:${stateIds.indexOf(label(from))}`,
            target: `state:${stateIds.indexOf(label(transition.to))}`,
            label:
              label(transition.label) ||
              label(action?.displayName) ||
              ontologyText('lifecycle.unresolvedAction', { action: label(transition.action) }),
            data: { transition, action },
          }))
      : [];
  });
  return { nodes, edges };
}
