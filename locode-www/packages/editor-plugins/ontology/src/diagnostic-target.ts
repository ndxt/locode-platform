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
    ? '当前文件'
    : '模块合并草稿 · 非当前文件或高级规则';
  return `${location}${group ? ` · 分组：${name} (${group})` : ' · 未声明分组'}`;
}
