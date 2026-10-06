import { ontologyText, OntologyUiError } from './i18n';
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
  if (!collection) throw new OntologyUiError('modeledit.patchEntry.selectAModelElement');
  const entries = model[collection];
  const index = Number(rawIndex);
  if (!Array.isArray(entries) || !entries.every(record) || !record(entries[index]))
    throw new OntologyUiError('modeledit.patchEntry.invalidCollectionFormatCorrectItInJson');
  let next = { ...entries[index], ...patch };
  if (child === 'properties') {
    const properties = entries[index].properties;
    const childIndex = Number(rawChildIndex);
    if (!Array.isArray(properties) || !properties.every(record) || !record(properties[childIndex]))
      throw new OntologyUiError('modeledit.patchEntry.invalidPropertyCollectionFormat');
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
  if (!owner) throw new OntologyUiError('modeledit.addDefinition.selectAnObject');
  const entries = owner[collection] ?? [];
  if (!Array.isArray(entries) || !entries.every(record))
    throw new OntologyUiError('modeledit.addDefinition.invalidCollectionFormatCorrectItInJson');
  if (!isSemanticId(entry.id) || !label(entry.displayName).trim())
    throw new OntologyUiError('modeledit.addDefinition.enterAValidIdAndNameTheId');
  if (entries.some((item) => item.id === entry.id))
    throw new OntologyUiError('modeledit.addDefinition.theIdAlreadyExists');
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
      ...(matches(object)
        ? [
            {
              target: `objects:${index}`,
              label: name,
              get kind() {
                return ontologyText('modeledit.objects.kind.object');
              },
            },
          ]
        : []),
      ...rows(object.properties).flatMap((property, pi) =>
        matches(property)
          ? [
              {
                target: `objects:${index}:properties:${pi}`,
                label: `${name} / ${label(property.displayName) || label(property.id)}`,
                get kind() {
                  return ontologyText('modeledit.objects.kind.field');
                },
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
                  collection === 'actions'
                    ? ontologyText('modeledit.searchModel.kind.action')
                    : collection === 'policies'
                      ? ontologyText('modeledit.searchModel.kind.permission')
                      : ontologyText('modeledit.searchModel.kind.relation'),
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
    return ontologyText(
      'modeledit.propertyPrecisionError.theDecimalPrecisionDoesNotMatchTheCurrent',
    );
  return '';
}

// ONT-SEC-502 paths like `$.objects[0].properties[3].source.tableId` point at a
// broken data-source binding; clearing the whole `source` object returns the
// element to a purely semantic definition (source is optional by schema).
const BROKEN_SOURCE_PATH = /^(.*)\.source\.(tableId|relationId)$/;
export function brokenSourceContainerPath(path: string): string | undefined {
  return BROKEN_SOURCE_PATH.exec(path)?.[1];
}
export function clearBrokenSources(
  model: ModelEntry,
  containerPaths: string[],
): { model: ModelEntry; removed: number } {
  const next = JSON.parse(JSON.stringify(model)) as ModelEntry;
  let removed = 0;
  for (const containerPath of containerPaths) {
    const tokens = containerPath.replace(/^\$\./, '').match(/[^.[\]]+|\[\d+\]/g) ?? [];
    let node: unknown = next;
    for (const token of tokens) {
      if (token.startsWith('[')) {
        const index = Number(token.slice(1, -1));
        node = Array.isArray(node) ? node[index] : undefined;
      } else {
        node = record(node) ? node[token] : undefined;
      }
      if (node === undefined || node === null) break;
    }
    if (record(node) && 'source' in node) {
      delete node.source;
      removed++;
    }
  }
  return { model: next, removed };
}

// Lifecycle transition diagnostics come in two path shapes: ONT-REF-202 dangles
// point at the transition id (`lifecycles.X.transitions.Y.action`) while
// ONT-SEM-107 mismatches use the array index (`...transitions[1].action`).
// Both mean the transition cannot stay as written.
export interface LifecycleTransitionSelector {
  lifecycleId: string;
  transitionId?: string | undefined;
  transitionIndex?: number | undefined;
}
const TRANSITION_ID_PATH = /^lifecycles\.([^.]+)\.transitions\.(.+)\.action$/;
const TRANSITION_INDEX_PATH = /^lifecycles\.([^.]+)\.transitions\[(\d+)\]\.action$/;
export function transitionSelectorFromPath(path: string): LifecycleTransitionSelector | undefined {
  const byId = TRANSITION_ID_PATH.exec(path);
  if (byId) return { lifecycleId: byId[1]!, transitionId: byId[2]! };
  const byIndex = TRANSITION_INDEX_PATH.exec(path);
  if (byIndex) return { lifecycleId: byIndex[1]!, transitionIndex: Number(byIndex[2]) };
  return undefined;
}
export function removeLifecycleTransitions(
  model: ModelEntry,
  selectors: LifecycleTransitionSelector[],
): { model: ModelEntry; removed: number } {
  const next = JSON.parse(JSON.stringify(model)) as ModelEntry;
  const lifecycles = rows(next.lifecycles);
  let removed = 0;
  for (const selector of selectors) {
    // Duplicate lifecycle ids across files/groups would make id lookup a guess.
    const owners = lifecycles.filter((entry) => label(entry.id) === selector.lifecycleId);
    if (owners.length !== 1) continue;
    const transitions = owners[0]!.transitions;
    if (!Array.isArray(transitions) || !transitions.every(record)) continue;
    const index = transitionIndexOf(transitions, selector);
    if (index === undefined) continue;
    // splice (not delete) keeps the array dense for later index selectors.
    transitions.splice(index, 1);
    removed++;
  }
  return { model: next, removed };
}
// Resolve a selector against a concrete transitions array; index selectors
// trust the diagnostic, id selectors require a unique match.
function transitionIndexOf(
  transitions: ModelEntry[],
  selector: LifecycleTransitionSelector,
): number | undefined {
  if (selector.transitionIndex !== undefined)
    return record(transitions[selector.transitionIndex]) ? selector.transitionIndex : undefined;
  const id = selector.transitionId;
  if (!id) return undefined;
  const matches = transitions
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => label(entry.id) === id);
  return matches.length === 1 ? matches[0]!.index : undefined;
}

// Ownership probes for batch actions: a repair can only run in the file that
// actually contains the element, so diagnostics are split own/external first.
export function hasLifecycleTransition(
  model: ModelEntry,
  selector: LifecycleTransitionSelector,
): boolean {
  const owners = rows(model.lifecycles).filter((entry) => label(entry.id) === selector.lifecycleId);
  if (owners.length !== 1) return false;
  const transitions = owners[0]!.transitions;
  if (!Array.isArray(transitions) || !transitions.every(record)) return false;
  return transitionIndexOf(transitions, selector) !== undefined;
}

// ONT-SEM-103 paths are exactly `category.elementId`; ONT-SCH-101 reports
// invalid status values as root-qualified `$.provenance.{category}.{id}.status`.
// Both shapes resolve to the same element key. `properties` entries use the
// compound key `objectId.propertyId` (property ids are not globally unique),
// so the id segment may itself contain a dot.
export interface InferredElementKey {
  category: string;
  id: string;
}
const INFERRED_PATH = /^(objects|properties|links|actions|lifecycles)\.(.+)$/;
const PROVENANCE_STATUS_PATH =
  /^(?:\$\.)?provenance\.(objects|properties|links|actions|lifecycles)\.(.+?)(?:\.status)?$/;
export function inferredKeyFromPath(path: string): InferredElementKey | undefined {
  const match = INFERRED_PATH.exec(path) ?? PROVENANCE_STATUS_PATH.exec(path);
  return match ? { category: match[1]!, id: match[2]! } : undefined;
}
export function hasProvenanceEntry(model: ModelEntry, key: InferredElementKey): boolean {
  const provenance = model.provenance;
  if (!record(provenance)) return false;
  const category = provenance[key.category];
  return record(category) && record(category[key.id]);
}
export function confirmInferredElements(
  model: ModelEntry,
  keys: InferredElementKey[],
): { model: ModelEntry; confirmed: number } {
  const next = JSON.parse(JSON.stringify(model)) as ModelEntry;
  const provenance: ModelEntry = record(next.provenance) ? next.provenance : {};
  let confirmed = 0;
  for (const key of keys) {
    const rawCategory: unknown = provenance[key.category];
    const category: ModelEntry = record(rawCategory) ? rawCategory : {};
    const entry = record(category[key.id]) ? category[key.id] : undefined;
    if (!entry) continue;
    category[key.id] = {
      ...entry,
      // `verified` is the backend schema enum for "acknowledged by a human";
      // it also repairs older drafts that carry the invalid value
      // `user-confirmed` (ONT-SCH-101).
      status: 'verified',
      verifiedAt: new Date().toISOString(),
    };
    provenance[key.category] = category;
    confirmed++;
  }
  // Only attach provenance when something changed; an empty section would
  // itself show up as a model diff.
  if (confirmed > 0) next.provenance = provenance;
  return { model: next, confirmed };
}
