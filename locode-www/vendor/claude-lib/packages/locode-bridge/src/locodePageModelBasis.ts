export interface LocodePageModelBasis {
  moduleId: string;
  reviewId: string;
  contentHash: string;
  draftRevisions: Record<string, number>;
  objectIds: string[];
  actionIds?: string[];
  linkIds?: string[];
  lifecycleIds?: string[];
  policyIds?: string[];
}

export type ModelBasis = LocodePageModelBasis;

type JsonObject = Record<string, unknown>;
type Field = { name: string; type: string; required: boolean; modelElementRef?: string };
const selections = {
  objectIds: 'objects',
  actionIds: 'actions',
  linkIds: 'links',
  lifecycleIds: 'lifecycles',
  policyIds: 'policies',
} as const;
const record = (value: unknown): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= 256;

function revisions(value: unknown): value is Record<string, number> {
  return (
    record(value) &&
    Object.keys(value).length > 0 &&
    Object.keys(value).length <= 100 &&
    Object.entries(value).every(
      ([key, revision]) =>
        key.length <= 256 &&
        typeof revision === 'number' &&
        Number.isSafeInteger(revision) &&
        revision >= 0,
    )
  );
}

/** Shape validation only; approval is checked against the server context by the resolver. */
export function validateLocodePageModelBasis(
  basis: unknown,
): asserts basis is LocodePageModelBasis {
  if (!record(basis)) throw new Error('modelBasis must be an object.');
  const allowed = [
    'moduleId',
    'reviewId',
    'contentHash',
    'draftRevisions',
    ...Object.keys(selections),
  ];
  if (
    Object.keys(basis).some((key) => !allowed.includes(key)) ||
    !text(basis.moduleId) ||
    !text(basis.reviewId) ||
    !text(basis.contentHash) ||
    !revisions(basis.draftRevisions)
  ) {
    throw new Error('Invalid modelBasis identity or draftRevisions.');
  }
  for (const key of Object.keys(selections)) {
    const ids = basis[key];
    if (ids === undefined && key !== 'objectIds') continue;
    if (
      !Array.isArray(ids) ||
      ids.length > 20 ||
      (key === 'objectIds' && !ids.length) ||
      !ids.every(text) ||
      new Set(ids).size !== ids.length
    ) {
      throw new Error(`Invalid modelBasis.${key}: select unique IDs (maximum 20).`);
    }
  }
}

function requireRecord(value: unknown, label: string): JsonObject {
  if (!record(value)) throw new Error(`Missing or invalid ${label}.`);
  return value;
}

function items(value: unknown, label: string): JsonObject[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(record)) throw new Error(`Invalid ${label}.`);
  return value;
}

function one(values: JsonObject[], id: string, label: string): JsonObject {
  const matches = values.filter((value) => value.id === id);
  if (matches.length !== 1) throw new Error(`Unknown or ambiguous ${label}: ${id}.`);
  return matches[0]!;
}

function sameRevisions(expected: Record<string, number>, actual: unknown): boolean {
  return (
    revisions(actual) &&
    Object.keys(expected).length === Object.keys(actual).length &&
    Object.entries(expected).every(
      ([key, value]) => Object.hasOwn(actual, key) && actual[key] === value,
    )
  );
}

/**
 * Pure projection of an authenticated generation-context response, not an authorization service.
 * The caller must fetch rawContext from the platform and recheck it before accepting artifacts.
 * No approval is manufactured, and design approval never upgrades inferred facts.
 */
export function resolveLocodePageModelBasis(
  basis: ModelBasis,
  rawContext: unknown,
  options: { applicationId: string; moduleId: string; fields: Field[] },
) {
  validateLocodePageModelBasis(basis);
  const selectedBasis = structuredClone(basis);
  const context = requireRecord(rawContext, 'generation context');
  const definition = requireRecord(context.definition, 'definition');
  const scope = requireRecord(definition.scope, 'definition.scope');
  if (context.kind !== 'reviewed-design-generation-context' || context.runnable !== false)
    throw new Error('Expected reviewed-design-generation-context with runnable=false.');
  if (
    !text(options.applicationId) ||
    !text(options.moduleId) ||
    selectedBasis.moduleId !== options.moduleId ||
    scope.moduleId !== options.moduleId ||
    scope.applicationId !== options.applicationId
  )
    throw new Error('Model scope does not match the page application/module.');
  const review = requireRecord(definition['x-design-review'], 'x-design-review');
  if (
    review.status !== 'approved' ||
    review.reviewId !== selectedBasis.reviewId ||
    review.contentHash !== selectedBasis.contentHash ||
    context.contentHash !== selectedBasis.contentHash
  )
    throw new Error(
      'Model review or contentHash is stale or unapproved. Reread the selected ontology document with mcp__locode_file__read and copy its current approved review evidence; never invent approval. For a model-based request, do not remove modelBasis or field modelElementRef to bypass this error. Report unresolved review evidence as a blocker.',
    );
  if (
    !sameRevisions(selectedBasis.draftRevisions, context.draftRevisions) ||
    !sameRevisions(selectedBasis.draftRevisions, review.draftRevisions)
  )
    throw new Error('Model draftRevisions do not match the approved context.');

  const allObjects = items(definition.objects, 'objects');
  if (!allObjects.length) throw new Error('Model objects must not be empty.');
  // IDs may themselves contain dots: index every complete reference without splitting it.
  const propertyIndex = new Map<string, Array<{ objectId: string; property: JsonObject }>>();
  for (const object of allObjects) {
    if (!text(object.id)) throw new Error('Invalid object identity.');
    for (const property of items(object.properties, `properties of ${object.id}`)) {
      if (!text(property.id)) throw new Error('Invalid property identity.');
      const ref = `${object.id}.${property.id}`;
      propertyIndex.set(ref, [
        ...(propertyIndex.get(ref) ?? []),
        { objectId: object.id, property },
      ]);
    }
  }
  const model: JsonObject = {
    ontologyId: definition.ontologyId,
    scope,
    version: definition.version,
  };
  const selectedIds: Record<string, Set<string>> = {};
  for (const [key, section] of Object.entries(selections)) {
    const ids = selectedBasis[key as keyof typeof selections] ?? [];
    selectedIds[section] = new Set(ids);
    const all = items(definition[section], section);
    model[section] = ids.map((id) => one(all, id, section));
  }
  const objects = model.objects as JsonObject[];
  if (!Array.isArray(options.fields)) throw new Error('fields must be an array.');
  const fieldMappings: Array<{ name: string; modelElementRef: string }> = [];
  for (const field of options.fields) {
    if (
      !record(field) ||
      !text(field.name) ||
      !text(field.type) ||
      typeof field.required !== 'boolean'
    )
      throw new Error('Invalid page field.');
    if (field.modelElementRef === undefined) continue;
    if (!text(field.modelElementRef)) throw new Error('Invalid modelElementRef.');
    const matches = propertyIndex.get(field.modelElementRef) ?? [];
    if (matches.length !== 1)
      throw new Error(`Unknown or ambiguous field: ${field.modelElementRef}.`);
    const { objectId, property } = matches[0]!;
    if (!selectedIds.objects!.has(objectId))
      throw new Error(`Field is outside selected objects: ${field.modelElementRef}.`);
    if (property.sensitive === 'hide' || property.sensitive === 'mask')
      throw new Error(`Hidden or masked field cannot be mapped: ${field.modelElementRef}.`);
    if (field.type !== property.type || field.required !== (property.required === true))
      throw new Error(`Field type/required conflicts with model: ${field.modelElementRef}.`);
    fieldMappings.push({ name: field.name, modelElementRef: field.modelElementRef });
  }

  const propertyRefs = new Set(fieldMappings.map((field) => field.modelElementRef));
  const enumIds = new Set<string>();
  model.objects = objects.map((object) => {
    const properties = items(object.properties, 'properties').filter((property) =>
      propertyRefs.has(`${String(object.id)}.${String(property.id)}`),
    );
    return {
      ...Object.fromEntries(
        ['id', 'displayName', 'description', 'aliases', 'policyRefs']
          .filter((key) => Object.hasOwn(object, key))
          .map((key) => [key, object[key]]),
      ),
      properties,
    };
  });
  for (const object of model.objects as JsonObject[]) {
    for (const property of items(object.properties, 'properties')) {
      const ref = `${String(object.id)}.${String(property.id)}`;
      if (propertyIndex.get(ref)?.length !== 1) throw new Error(`Ambiguous field: ${ref}.`);
      propertyRefs.add(ref);
      if (property.enumRef !== undefined) {
        if (!text(property.enumRef)) throw new Error(`Invalid enumRef: ${ref}.`);
        enumIds.add(property.enumRef);
      } else if (property.type === 'enum') throw new Error(`Missing enumRef: ${ref}.`);
    }
  }
  model.valueTypes = [...enumIds].map((id) => {
    const value = one(items(definition.valueTypes, 'valueTypes'), id, 'enum');
    const values = items(value.values, `enum values ${id}`);
    if (
      value.type !== 'enum' ||
      !values.length ||
      values.some((entry) => !text(entry.id)) ||
      new Set(values.map((entry) => entry.id)).size !== values.length
    )
      throw new Error(`Invalid enum values: ${id}.`);
    return value;
  });
  selectedIds.properties = propertyRefs;
  const provenance =
    definition.provenance === undefined ? {} : requireRecord(definition.provenance, 'provenance');
  model.provenance = Object.fromEntries(
    Object.entries(selectedIds).map(([section, ids]) => {
      const entries =
        provenance[section] === undefined
          ? {}
          : requireRecord(provenance[section], `provenance.${section}`);
      return [section, Object.fromEntries(Object.entries(entries).filter(([id]) => ids.has(id)))];
    }),
  );
  // These existing root notes are model-wide, not reliably element-addressed. Retain them
  // explicitly as global context; do not guess relevance or turn acceptance decisions into rules.
  const globalNotes = Object.fromEntries(
    ['x-open-questions', 'x-generation-scope', 'x-generation-warnings', 'x-acceptance-decisions']
      .filter((key) => Object.hasOwn(definition, key))
      .map((key) => [key, definition[key]]),
  );
  // Root evidence may contain full documents/artifacts. Carry its reference, not that payload.
  if (record(definition['x-source-evidence'])) {
    const source = definition['x-source-evidence'];
    globalNotes['x-source-evidence'] = Object.fromEntries(
      ['file', 'documentSha256']
        .filter((key) => typeof source[key] === 'string')
        .map((key) => [key, source[key]]),
    );
  }
  const result = {
    model,
    globalNotes,
    fieldMappings,
    evidence: {
      ...selectedBasis,
      applicationId: options.applicationId,
      kind: context.kind,
      runnable: false as const,
      remainingChecks: context.remainingChecks ?? [],
    },
  };
  // The parent owns the combined skill/work-order budget and must reject oversized contexts.
  return JSON.parse(JSON.stringify(result)) as typeof result;
}
