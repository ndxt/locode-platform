export interface LocodePageModelBasis {
  moduleId: string;
  contentHash: string;
  draftRevisions: Record<string, number>;
  objectIds?: string[];
  actionIds?: string[];
  linkIds?: string[];
  lifecycleIds?: string[];
  policyIds?: string[];
}

export type ModelBasis = LocodePageModelBasis;

type JsonObject = Record<string, unknown>;
type Field = { name: string; type: string; required: boolean; modelElementRef?: string };
const selections = ['objectIds', 'actionIds', 'linkIds', 'lifecycleIds', 'policyIds'];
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

/** Validate the frozen input envelope, without reviewing the model's business contents. */
export function validateLocodePageModelBasis(
  basis: unknown,
): asserts basis is LocodePageModelBasis {
  if (!record(basis)) throw new Error('modelBasis must be an object.');
  const allowed = ['moduleId', 'contentHash', 'draftRevisions', ...selections];
  if (
    Object.keys(basis).some((key) => !allowed.includes(key)) ||
    !text(basis.moduleId) ||
    !text(basis.contentHash) ||
    !revisions(basis.draftRevisions)
  ) {
    throw new Error('Invalid modelBasis identity or draftRevisions.');
  }
  for (const key of selections) {
    const ids = basis[key];
    if (ids === undefined) continue;
    if (
      !Array.isArray(ids) ||
      ids.length > 20 ||
      !ids.every(text) ||
      new Set(ids).size !== ids.length
    ) {
      throw new Error('Invalid modelBasis.' + key + ': use unique optional IDs (maximum 20).');
    }
  }
}

function requireRecord(value: unknown, label: string): JsonObject {
  if (!record(value)) throw new Error('Missing or invalid ' + label + '.');
  return value;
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
 * Freeze authenticated source input for the existing page writer.
 * Model contents and review notes are auxiliary; native context scope and source CAS remain strict.
 */
export function resolveLocodePageModelBasis(
  basis: ModelBasis,
  rawContext: unknown,
  options: { applicationId: string; moduleId: string; fields: Field[] },
) {
  validateLocodePageModelBasis(basis);
  const selectedBasis = structuredClone(basis);
  const context = requireRecord(rawContext, 'generation context');
  const scope = requireRecord(context.scope, 'native generation scope');
  if (context.kind !== 'ontology-design-generation-context' || context.runnable !== false)
    throw new Error('Expected ontology-design-generation-context with runnable=false.');
  if (
    !text(options.applicationId) ||
    !text(options.moduleId) ||
    selectedBasis.moduleId !== options.moduleId ||
    scope.moduleId !== options.moduleId ||
    scope.applicationId !== options.applicationId
  )
    throw new Error('Model source does not belong to the page application/module.');
  if (
    context.contentHash !== selectedBasis.contentHash ||
    !sameRevisions(selectedBasis.draftRevisions, context.draftRevisions)
  )
    throw new Error(
      'Model source contentHash or draftRevisions changed. Reread the selected source.',
    );
  const model = requireRecord(context.definition, 'definition');
  const sourceDocuments = requireRecord(context.sourceDocuments, 'sourceDocuments');
  if (!Array.isArray(options.fields)) throw new Error('fields must be an array.');
  const fieldMappings = options.fields
    .filter((field) => record(field) && typeof field.modelElementRef === 'string')
    .map((field) => ({ name: field.name, modelElementRef: field.modelElementRef }));
  const result = {
    model,
    sourceDocuments,
    scope,
    fieldMappings,
    evidence: {
      ...selectedBasis,
      applicationId: options.applicationId,
      kind: context.kind,
      runnable: false as const,
      remainingChecks: context.remainingChecks ?? [],
    },
  };
  // Preserve complete JSON input, including unknown fields, incomplete elements and review notes.
  return JSON.parse(JSON.stringify(result)) as typeof result;
}
