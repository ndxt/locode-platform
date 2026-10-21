import { OntologyUiError } from './i18n';
import { isSemanticId, label, record, rows, type ModelEntry } from './model-graph';
import { patchEntry } from './model-edit';

export type CreationKind = 'object' | 'field' | 'relation' | 'related-object' | 'action' | 'policy';
export interface CreationRequest {
  kind: CreationKind;
  object?: number | undefined;
  to?: string;
  position?: { x: number; y: number };
}
const collections = {
  object: 'objects',
  field: 'properties',
  relation: 'links',
  action: 'actions',
  policy: 'policies',
} as const;
function collection(owner: ModelEntry, key: string): ModelEntry[] {
  const value = owner[key] ?? [];
  if (!Array.isArray(value) || !value.every(record))
    throw new OntologyUiError('modelCreation.invalidCollection', { collection: key });
  return value;
}
export function uniqueDraftId(kind: string, entries: ModelEntry[]) {
  const prefix = `${kind}_${crypto.randomUUID().slice(0, 8)}`;
  let id = prefix;
  for (let n = 2; entries.some((entry) => entry.id === id); n++) id = `${prefix}_${n}`;
  return id;
}
/** A creation is one source-document transaction. Missing business choices stay missing. */
export function createModelDraft(
  model: ModelEntry,
  request: CreationRequest,
): { model: ModelEntry; target: string; added: string[] } {
  if (request.kind === 'related-object') {
    const object = createModelDraft(model, { kind: 'object' });
    const id = rows(object.model.objects).at(-1)!.id as string;
    const relation = createModelDraft(object.model, {
      kind: 'relation',
      object: request.object,
      to: id,
    });
    return {
      model: relation.model,
      target: object.target,
      added: [...object.added, ...relation.added],
    };
  }
  const key = collections[request.kind];
  const objects = collection(model, 'objects');
  const object = request.object === undefined ? undefined : objects[request.object];
  if (
    request.kind !== 'object' &&
    (!object ||
      !isSemanticId(object.id) ||
      objects.filter((item) => item.id === object.id).length !== 1)
  )
    throw new OntologyUiError('modelcreation.createModelDraft.selectAnOwnerObjectWithAValidId');
  const owner = request.kind === 'field' ? object! : model;
  const entries = collection(owner, key);
  const id = uniqueDraftId(request.kind, entries);
  let entry: ModelEntry = { id };
  if (request.kind === 'object') entry = { id, properties: [] };
  if (request.kind === 'field') entry.type = 'string';
  if (request.kind === 'action') entry.target = object!.id;
  if (request.kind === 'policy') entry.object = object!.id;
  if (request.kind === 'relation') {
    if (rows(model.objects).filter((item) => item.id === request.to).length !== 1)
      throw new OntologyUiError('modelcreation.createModelDraft.selectAUniqueTargetObject');
    entry.from = object!.id;
    entry.to = request.to;
  }
  const target =
    request.kind === 'field'
      ? `objects:${request.object}:properties:${entries.length}`
      : `${key}:${entries.length}`;
  return {
    model:
      request.kind === 'field'
        ? patchEntry(model, `objects:${request.object}`, { properties: [...entries, entry] })
        : { ...model, [key]: [...entries, entry] },
    target,
    added: [target],
  };
}

export function positionKey(model: ModelEntry, target: string) {
  const [collection, index] = target.split(':');
  return `${collection}:${label(rows(model[collection!])[Number(index)]?.id)}`;
}
export function vacantPosition(
  start: { x: number; y: number },
  occupied: { x: number; y: number }[],
) {
  let position = start;
  for (
    let i = 0;
    occupied.some((p) => Math.abs(p.x - position.x) < 310 && Math.abs(p.y - position.y) < 180) &&
    i < 100;
    i++
  )
    position = { x: start.x + (i % 3) * 340, y: start.y + Math.floor(i / 3 + 1) * 220 };
  return position;
}
