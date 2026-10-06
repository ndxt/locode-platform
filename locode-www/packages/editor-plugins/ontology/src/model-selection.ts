import { ontologyText, OntologyUiError } from './i18n';
import { isSemanticId, label, record, rows, type ModelEntry } from './model-graph';

export function selectedDefinitions(
  model: ModelEntry,
  targets: string[],
  includeInternalLinks = true,
) {
  targets = [...new Set(targets)];
  if (includeInternalLinks) {
    const ids = new Set(
      targets
        .filter((target) => target.startsWith('objects:'))
        .map((target) => rows(model.objects)[Number(target.split(':')[1])]?.id),
    );
    rows(model.links).forEach((link, index) => {
      if (ids.has(link.from) && ids.has(link.to) && !targets.includes(`links:${index}`))
        targets.push(`links:${index}`);
    });
  }
  const result: ModelEntry = { objects: [], links: [] };
  for (const target of targets) {
    const [collection, index] = target.split(':');
    if (!collection || !['objects', 'links', 'actions', 'policies'].includes(collection))
      throw new OntologyUiError(
        'modelselection.selectedDefinitions.selectAnObjectRelationActionOrPermission',
      );
    result[collection] ??= [];
    const entries = model[collection];
    if (!Array.isArray(entries) || !entries.every(record) || !record(entries[Number(index)]))
      throw new OntologyUiError(
        'modelselection.selectedDefinitions.invalidCollectionFormatCorrectItInJson',
      );
    (result[collection] as ModelEntry[]).push(entries[Number(index)]!);
  }
  return result;
}

export interface ReferenceHit {
  path: string;
  value: string;
  id: string;
  kind: 'reference' | 'text';
  target?: string;
  fileId?: string;
  fileName?: string;
}

/** Exact references are distinguished from uncertain extension/expression text. Both require review. */
export function definitionReferences(model: ModelEntry, targets: string[]): ReferenceHit[] {
  const selected = selectedDefinitions(model, targets, false);
  const ids = Object.entries(selected).flatMap(([collection, entries]) =>
    rows(entries).map((entry) => ({ collection, id: label(entry.id) })),
  );
  const hits: ReferenceHit[] = [];
  const walk = (value: unknown, path: string, target?: string, key?: string) => {
    if (typeof value === 'string') {
      if (
        /^\$\.(objects|links|actions|policies|lifecycles|functions|projections)\[\d+\](\.properties\[\d+\])?\.id$/.test(
          path,
        )
      )
        return;
      ids.forEach(({ id, collection }) => {
        if (id && value.includes(id))
          hits.push({
            path,
            value,
            id,
            kind: value === id && referenceCollection(path) === collection ? 'reference' : 'text',
            ...(target ? { target } : {}),
          });
      });
    } else if (Array.isArray(value))
      value.forEach((item, index) => walk(item, `${path}[${index}]`, target, key));
    else if (record(value))
      Object.entries(value).forEach(([field, item]) =>
        walk(item, `${path}.${field}`, target, field),
      );
  };
  Object.entries(model).forEach(([collection, value]) => {
    if (Array.isArray(value))
      value.forEach((entry, index) => {
        const target = `${collection}:${index}`;
        if (!targets.includes(target)) walk(entry, `$.${collection}[${index}]`, target);
      });
    else walk(value, `$.${collection}`);
  });
  return hits;
}

/** Never cascade deletion into relationships, actions, policies or unknown extensions. */
export function deleteDefinitions(model: ModelEntry, targets: string[]) {
  selectedDefinitions(model, targets, false);
  const hits = definitionReferences(model, targets);
  if (hits.length)
    throw new OntologyUiError('modelSelection.referencesRemain', {
      references: hits
        .map((hit) =>
          ontologyText('modelSelection.referenceHit', {
            path: hit.path,
            kind: ontologyText(
              hit.kind === 'reference'
                ? 'modelSelection.explicitReference'
                : 'modelSelection.textMatch',
            ),
            id: hit.id,
          }),
        )
        .join('; '),
    });
  const next = { ...model };
  for (const collection of ['objects', 'links', 'actions', 'policies']) {
    const entries = model[collection];
    if (entries !== undefined) {
      if (!Array.isArray(entries) || !entries.every(record))
        throw new OntologyUiError('modelselection.deleteDefinitions.invalidCollectionFormat');
      next[collection] = entries.filter((_, index) => !targets.includes(`${collection}:${index}`));
    }
  }
  return next;
}

/** Only declared relationship endpoints are remapped; extension contents stay verbatim. */
export function remapDefinitions(
  fragment: ModelEntry,
  objects: ModelEntry[],
  links: ModelEntry[],
  actions = rows(fragment.actions),
  policies = rows(fragment.policies),
) {
  const replacements: ModelEntry = { objects, links, actions, policies };
  const maps = Object.fromEntries(
    Object.keys(replacements).map((collection) => [
      collection,
      new Map(
        rows(fragment[collection]).map((entry, i) => [
          entry.id,
          rows(replacements[collection])[i]?.id,
        ]),
      ),
    ]),
  );
  const walk = (value: unknown, path: string, key?: string): unknown => {
    if (typeof value === 'string') return maps[referenceCollection(path)]?.get(value) ?? value;
    if (Array.isArray(value)) return value.map((entry, i) => walk(entry, `${path}[${i}]`, key));
    if (record(value))
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, walk(v, `${path}.${k}`, k)]),
      );
    return value;
  };
  const result = walk(replacements, '$') as ModelEntry;
  // Keep the old fragment shape when no semantic definitions were selected.
  if (!fragment.actions && !actions.length) delete result.actions;
  if (!fragment.policies && !policies.length) delete result.policies;
  return result;
}

/** Paths must be declared references; similarly named keys inside x-* remain untouched. */
export function referenceCollection(path: string): string {
  if (/\.x-[^.[]+/.test(path)) return '';
  if (
    /^\$\.links\[\d+\]\.(from|to)$/.test(path) ||
    /^\$\.actions\[\d+\]\.target$/.test(path) ||
    /^\$\.(policies|lifecycles|projections)\[\d+\]\.object$/.test(path)
  )
    return 'objects';
  if (
    /^\$\.actions\[\d+\]\.security\.policy$/.test(path) ||
    /^\$\.objects\[\d+\]\.policyRefs\[\d+\]$/.test(path)
  )
    return 'policies';
  if (
    /^\$\.lifecycles\[\d+\]\.transitions\[\d+\]\.action$/.test(path) ||
    /^\$\.projections\[\d+\]\.(action|actions\[\d+\])$/.test(path)
  )
    return 'actions';
  if (/^\$\.actions\[\d+\]\.effects\[\d+\]\.link$/.test(path)) return 'links';
  return '';
}

/** Renaming updates explicit local references once; uncertain text is never guessed. */
export function renameDefinition(model: ModelEntry, target: string, id: string) {
  const [collection, index] = target.split(':');
  if (!collection || !['objects', 'links', 'actions', 'policies'].includes(collection))
    throw new OntologyUiError(
      'modelselection.renameDefinition.changingThisElementSIdIsNotSupported',
    );
  const old = rows(model[collection])[Number(index)];
  if (!old || !isSemanticId(id))
    throw new OntologyUiError('modelselection.renameDefinition.enterAValidSemanticId');
  if (rows(model[collection]).some((entry, i) => i !== Number(index) && entry.id === id))
    throw new OntologyUiError('modelselection.renameDefinition.theIdAlreadyExists');
  if (id === old.id) return model;
  if (definitionReferences(model, [target]).some((hit) => hit.kind === 'text'))
    throw new OntologyUiError(
      'modelselection.renameDefinition.textMatchesRequireManualReviewResolveThemBefore',
    );
  const walk = (value: unknown, path: string, key?: string): unknown => {
    if (value === old.id && referenceCollection(path) === collection) return id;
    if (Array.isArray(value)) return value.map((entry, i) => walk(entry, `${path}[${i}]`, key));
    if (record(value))
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, walk(v, `${path}.${k}`, k)]),
      );
    return value;
  };
  const next = walk(model, '$') as ModelEntry;
  next[collection] = rows(next[collection]).map((entry, i) =>
    i === Number(index) ? { ...entry, id } : entry,
  );
  // Provenance is keyed by the declared semantic identity, not arbitrary text.
  if (record(next.provenance) && record(next.provenance[collection]) && old.id !== undefined) {
    const provenance = { ...next.provenance[collection] };
    if (Object.hasOwn(provenance, label(old.id))) {
      provenance[id] = provenance[label(old.id)];
      delete provenance[label(old.id)];
    }
    next.provenance = { ...next.provenance, [collection]: provenance };
  }
  return next;
}

export function externalReferences(model: ModelEntry, targets: string[], source: ModelEntry) {
  const definitions = selectedDefinitions(model, targets, false);
  const combined = { ...source };
  const synthetic: string[] = [];
  for (const key of ['objects', 'links', 'actions', 'policies']) {
    const old = rows(source[key]);
    const selected = rows(definitions[key]);
    if (!selected.length) continue;
    combined[key] = [...old, ...selected];
    synthetic.push(...selected.map((_, i) => `${key}:${old.length + i}`));
  }
  return definitionReferences(combined, synthetic);
}

/** Pasted definitions are reviewed explicitly and must use new semantic identities. */
export function pasteDefinitions(model: ModelEntry, source: string) {
  const pasted: unknown = JSON.parse(source);
  if (
    !record(pasted) ||
    Object.keys(pasted).some((key) => !['objects', 'links', 'actions', 'policies'].includes(key))
  )
    throw new OntologyUiError(
      'modelselection.pasteDefinitions.provideADefinitionFragmentForObjectsRelationsActions',
    );
  const next = { ...model };
  for (const collection of ['objects', 'links', 'actions', 'policies']) {
    const incoming = pasted[collection] ?? [];
    const existing = model[collection] ?? [];
    if (
      !Array.isArray(incoming) ||
      !incoming.every(record) ||
      !Array.isArray(existing) ||
      !existing.every(record)
    )
      throw new OntologyUiError(
        'modelselection.pasteDefinitions.invalidObjectOrRelationCollectionFormat',
      );
    const ids = new Set(existing.map((entry) => entry.id));
    for (const entry of incoming) {
      if (!isSemanticId(entry.id) || ids.has(entry.id))
        throw new OntologyUiError(
          'modelselection.pasteDefinitions.enterNewUniqueSemanticIdsForPastedElements',
        );
      ids.add(entry.id);
    }
    next[collection] = [...existing, ...incoming];
  }
  const objects = next.objects as ModelEntry[];
  for (const link of (pasted.links ?? []) as ModelEntry[]) {
    if (
      ![link.from, link.to].every(
        (id) => label(id) && objects.filter((object) => object.id === id).length === 1,
      )
    )
      throw new OntologyUiError(
        'modelselection.pasteDefinitions.aPastedRelationEndpointIsMissingOrAmbiguous',
      );
  }
  return next;
}

export function propertyReferences(
  model: ModelEntry,
  objectIndex: number,
  propertyIndex: number,
): ReferenceHit[] {
  const property = rows(rows(model.objects)[objectIndex]?.properties)[propertyIndex];
  const id = label(property?.id);
  if (!id)
    return [
      {
        path: `$.objects[${objectIndex}].properties[${propertyIndex}].id`,
        get value() {
          return ontologyText(
            'modelselection.propertyReferences.value.theFieldIdIsMissingCorrectTheSource',
          );
        },
        id: '',
        kind: 'text',
        target: 'json',
      },
    ];
  const ignored = `$.objects[${objectIndex}].properties[${propertyIndex}]`;
  const hits: ReferenceHit[] = [];
  const walk = (value: unknown, path: string) => {
    if (path === ignored) return;
    if (typeof value === 'string' && value.includes(id)) {
      // Another declaration is not a reference to this field.
      if (/^\$\.objects\[\d+\](\.properties\[\d+\])?\.id$/.test(path)) return;
      const exact =
        value === id && /\.(property|stateProperty)$|\.key\.properties\[\d+\]$/.test(path);
      const match = /^\$\.(objects|links|actions|policies)\[(\d+)\](?:\.properties\[(\d+)\])?/.exec(
        path,
      );
      const target = match
        ? `${match[1]}:${match[2]}${match[3] ? `:properties:${match[3]}` : ''}`
        : 'json';
      hits.push({ path, value, id, kind: exact ? 'reference' : 'text', target });
    } else if (Array.isArray(value))
      value.forEach((entry, index) => walk(entry, `${path}[${index}]`));
    else if (record(value))
      Object.entries(value).forEach(([key, entry]) => walk(entry, `${path}.${key}`));
  };
  walk(model, '$');
  return hits;
}
export function deleteProperty(model: ModelEntry, objectIndex: number, propertyIndex: number) {
  const hits = propertyReferences(model, objectIndex, propertyIndex);
  if (hits.length)
    throw new OntologyUiError('modelSelection.fieldReferences', {
      paths: hits.map((hit) => hit.path).join('；'),
    });
  const objects = rows(model.objects);
  const object = objects[objectIndex];
  if (!object || !Array.isArray(object.properties) || !object.properties.every(record))
    throw new OntologyUiError('modelselection.deleteProperty.invalidPropertyCollectionFormat');
  const properties = object.properties;
  return {
    ...model,
    objects: objects.map((entry, index) =>
      index === objectIndex
        ? { ...entry, properties: properties.filter((_, i) => i !== propertyIndex) }
        : entry,
    ),
  };
}
