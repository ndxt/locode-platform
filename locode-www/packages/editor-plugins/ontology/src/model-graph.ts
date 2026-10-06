import { ontologyText } from './i18n';
export type ModelEntry = Record<string, unknown>;
export const record = (value: unknown): value is ModelEntry =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
export const rows = (value: unknown): ModelEntry[] =>
  Array.isArray(value) ? value.filter(record) : [];
export const label = (value: unknown): string => (typeof value === 'string' ? value : '');
export const isSemanticId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z][a-zA-Z0-9._-]*$/.test(value);
export const cardinalityNames: Record<string, string> = {
  get 'one-to-one'() {
    return ontologyText('modelgraph.cardinalityNames.one-to-one.oneToOne');
  },
  get 'one-to-many'() {
    return ontologyText('modelgraph.cardinalityNames.one-to-many.oneToMany');
  },
  get 'many-to-one'() {
    return ontologyText('modelgraph.cardinalityNames.many-to-one.manyToOne');
  },
  get 'many-to-many'() {
    return ontologyText('modelgraph.cardinalityNames.many-to-many.manyToMany');
  },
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
      issues: [ontologyText('modelGraph.invalidCollections', { collections: invalid.join('、') })],
    };
  const objects = rows(value.objects);
  const issues: string[] = [];
  const identities = new Map<string, number[]>();
  objects.forEach((object, index) => {
    const id = label(object.id);
    identities.set(id, [...(identities.get(id) ?? []), index]);
    if (!id || identities.get(id)!.length > 1)
      issues.push(
        ontologyText('modelGraph.objectIdentityInvalid', {
          id: id || ontologyText('modelGraph.missingId'),
        }),
      );
  });
  const edges = rows(value.links).flatMap((link, index) => {
    const from = identities.get(label(link.from));
    const to = identities.get(label(link.to));
    if (!label(link.from) || !label(link.to) || from?.length !== 1 || to?.length !== 1) {
      issues.push(
        ontologyText('modelGraph.invalidRelationEndpoints', {
          name: label(link.displayName) || label(link.id),
        }),
      );
      return [];
    }
    return [
      {
        id: `links:${index}`,
        source: `objects:${from[0]}`,
        target: `objects:${to[0]}`,
        label: ontologyText('modelGraph.edgeLabel', {
          name: label(link.displayName) || label(link.id),
          cardinality: label(link.cardinality) || ontologyText('modelGraph.pendingCardinality'),
        }),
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
