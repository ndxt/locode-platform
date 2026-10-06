import { ontologyText } from './i18n';
type Entry = Record<string, unknown>;
const entries = (value: unknown): Entry[] =>
  Array.isArray(value) &&
  value.every((item) => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    ? value
    : [];
const starts = (path: string, prefix: string) =>
  path === prefix || path.startsWith(`${prefix}.`) || path.startsWith(`${prefix}[`);

/** Resolve merged indexes/semantic paths to local form indexes; never guess across groups or duplicate IDs. */
export function diagnosticTarget(path: string, merged: Entry, local: Entry): string | undefined {
  // Source/Schema validators emit root-qualified JSON paths.
  if (path.startsWith('$.')) path = path.slice(2);
  // Provenance diagnostics (ONT-SEM-103 / ONT-SCH-101) address elements by
  // semantic id inside `provenance.{category}.{id}`; resolve to the element
  // itself so reveal jumps to its definition instead of the provenance map.
  // `properties` entries use the compound key `objectId.propertyId`.
  const propertyTarget = (objectId: unknown, propertyId: string): string | undefined => {
    if (typeof objectId !== 'string' || !objectId) return undefined;
    if (entries(merged.objects).filter((entry) => entry.id === objectId).length !== 1)
      return undefined;
    const owner = entries(merged.objects).find((entry) => entry.id === objectId)!;
    if (entries(owner.properties).filter((property) => property.id === propertyId).length !== 1)
      return undefined;
    const localObjects = entries(local.objects);
    const localOwnerIndex = localObjects.findIndex((entry) => entry.id === objectId);
    if (localOwnerIndex < 0) return undefined;
    const localPropertyIndex = entries(localObjects[localOwnerIndex]!.properties).findIndex(
      (property) => property.id === propertyId,
    );
    return localPropertyIndex >= 0
      ? `objects:${localOwnerIndex}:properties:${localPropertyIndex}`
      : undefined;
  };
  const provenancePath = /^provenance\.(objects|properties|links|actions|lifecycles)\.(.+)$/.exec(
    path,
  );
  if (provenancePath) {
    const category = provenancePath[1]!;
    const id = provenancePath[2]!.replace(/\.status$/, '');
    if (category === 'lifecycles') return diagnosticTarget(`lifecycles.${id}`, merged, local);
    if (category === 'properties') {
      const parts = id.split('.');
      return parts.length === 2 ? propertyTarget(parts[0], parts[1]!) : undefined;
    }
    const all = entries(merged[category]);
    if (all.filter((entry) => entry.id === id).length !== 1) return undefined;
    const localMatches = entries(local[category])
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.id === id);
    return localMatches.length === 1 ? `${category}:${localMatches[0]!.index}` : undefined;
  }
  // Bare ONT-SEM-103 property paths (`properties.{objectId}.{propertyId}`) also
  // land on the owning object's field.
  const propertyPath = /^properties\.([^.]+)\.([^.]+)$/.exec(path);
  if (propertyPath) return propertyTarget(propertyPath[1], propertyPath[2]!);
  // Lifecycles (ONT-REF-202 / ONT-SEM-107 / ONT-SEM-104…) have no graph node of
  // their own: reveal jumps to the owning object, whose inspector lists its
  // state machines, and falls back to `lifecycles:{index}` for the advanced
  // JSON view when even the owner is unresolvable.
  const lifecyclePath = /^lifecycles(?:\.([^.]+)|\[(\d+)\])/.exec(path);
  if (lifecyclePath) {
    const all = entries(merged.lifecycles);
    const candidates = all
      .map((item, index) => ({ item, index }))
      .filter(({ item, index }) =>
        lifecyclePath[1] !== undefined
          ? item.id === lifecyclePath[1]
          : index === Number(lifecyclePath[2]),
      );
    if (candidates.length !== 1) return undefined;
    const { item } = candidates[0]!;
    if (all.filter((entry) => entry.id === item.id).length !== 1) return undefined;
    const localLifecycles = entries(local.lifecycles);
    const localMatches = localLifecycles
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.id === item.id);
    if (localMatches.length !== 1) return undefined;
    const ownerId = item.object;
    if (typeof ownerId === 'string' && ownerId) {
      const ownerUniquelyLocal =
        entries(local.objects).filter((entry) => entry.id === ownerId).length === 1;
      const ownerUniquelyMerged =
        entries(merged.objects).filter((entry) => entry.id === ownerId).length === 1;
      if (ownerUniquelyLocal && ownerUniquelyMerged) {
        const ownerIndex = entries(local.objects).findIndex((entry) => entry.id === ownerId);
        return `objects:${ownerIndex}`;
      }
    }
    return `lifecycles:${localMatches[0]!.index}`;
  }
  for (const collection of ['objects', 'links', 'actions', 'policies']) {
    const all = entries(merged[collection]);
    const localItems = entries(local[collection]);
    const matches = all.flatMap((item, index) => {
      if (typeof item.id !== 'string') return [];
      const prefix = [`${collection}[${index}]`, `${collection}.${item.id}`].find((prefix) =>
        starts(path, prefix),
      );
      return prefix ? [{ item, prefix }] : [];
    });
    if (matches.length !== 1) continue;
    const { item, prefix } = matches[0]!;
    const localMatches = localItems
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.id === item.id);
    if (all.filter((entry) => entry.id === item.id).length !== 1 || localMatches.length !== 1)
      return undefined;
    const localMatch = localMatches[0]!;
    const target = `${collection}:${localMatch.index}`;
    if (collection !== 'objects' || !starts(path, `${prefix}.properties`)) return target;
    const properties = entries(item.properties);
    const selected = properties.filter((property, index) =>
      [`${prefix}.properties[${index}]`, `${prefix}.properties.${property.id}`].some((prefix) =>
        starts(path, prefix),
      ),
    );
    if (
      selected.length !== 1 ||
      properties.filter((property) => property.id === selected[0]!.id).length !== 1
    )
      return undefined;
    const localProperties = entries(localMatch.entry.properties)
      .map((property, index) => ({ property, index }))
      .filter(({ property }) => property.id === selected[0]!.id);
    return localProperties.length === 1
      ? `${target}:properties:${localProperties[0]!.index}`
      : undefined;
  }
  return undefined;
}

/** Group is a declared schema field; never infer ownership from a diagnostic's array index. */
export function diagnosticAttribution(path: string, merged: Entry, local: Entry): string {
  const target = diagnosticTarget(path, merged, merged);
  const [collection, index] = (target ?? '').split(':');
  const entry = collection ? entries(merged[collection])[Number(index)] : undefined;
  const group = typeof entry?.group === 'string' ? entry.group : undefined;
  const definition = group ? entries(merged.groups).find((item) => item.id === group) : undefined;
  const name = typeof definition?.displayName === 'string' ? definition.displayName : group;
  const location = diagnosticTarget(path, merged, local)
    ? ontologyText('diagnostictarget.location.currentFile')
    : ontologyText('diagnostictarget.location.mergedModuleDraftOtherFileOrAdvancedRule');
  return group
    ? ontologyText('diagnosticAttribution.group', { location, name, group })
    : ontologyText('diagnosticAttribution.ungrouped', { location });
}

const isRecord = (value: unknown): value is Entry =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
// JSON key order is not a document change; arrays (including model element order) remain ordered.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isRecord(value))
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
function elementAtTarget(body: Entry, target: string): unknown {
  const [collection, index, propertyCollection, propertyIndex] = target.split(':');
  if (!collection || index === undefined) return undefined;
  const entry = entries(body[collection])[Number(index)];
  if (!entry) return undefined;
  if (propertyCollection === undefined) return entry;
  if (propertyIndex === undefined || propertyCollection !== 'properties') return undefined;
  return entries(entry.properties)[Number(propertyIndex)];
}

/** How a checked diagnostic relates to the locally edited body. */
export type DiagnosticEditState = 'changed' | 'removed' | 'external' | 'same';

/**
 * Compare the element a diagnostic addresses between the local body at check
 * time (`baseline`) and the current local body (`current`). Path resolution
 * runs against the validated merged draft (`merged`) exactly like the reveal
 * button, so entries living in other group files report 'external' and stay
 * unannotated. Provenance diagnostics compare their own provenance entry —
 * confirming an inferred element rewrites provenance, not the element body.
 */
export function diagnosticEditState(
  path: string,
  merged: Entry,
  baseline: Entry,
  current: Entry,
): DiagnosticEditState {
  if (path.startsWith('$.')) path = path.slice(2);
  const provenancePath = /^provenance\.(objects|properties|links|actions|lifecycles)\.(.+)$/.exec(
    path,
  );
  if (provenancePath) {
    const category = provenancePath[1]!;
    const id = provenancePath[2]!.replace(/\.status$/, '');
    const entryOf = (body: Entry): unknown => {
      const map = isRecord(body.provenance) ? body.provenance[category] : undefined;
      return isRecord(map) && id in map ? map[id] : undefined;
    };
    const before = entryOf(baseline);
    const after = entryOf(current);
    if (before === undefined) return 'external';
    if (after === undefined) return 'removed';
    return canonical(before) === canonical(after) ? 'same' : 'changed';
  }
  const before = diagnosticTarget(path, merged, baseline);
  if (!before) return 'external';
  const after = diagnosticTarget(path, merged, current);
  if (!after) return 'removed';
  const beforeElement = elementAtTarget(baseline, before);
  const afterElement = elementAtTarget(current, after);
  if (beforeElement === undefined || afterElement === undefined) return 'external';
  return canonical(beforeElement) === canonical(afterElement) ? 'same' : 'changed';
}
