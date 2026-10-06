import { ontologyText, OntologyUiError } from './i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { getPluginStorageAccess } from '@shenbi/editor-plugin-api';
import { label, record, rows, type ModelEntry } from './model-graph';

export interface ModelSource {
  fileId: string;
  name: string;
  group: string;
  definition: ModelEntry;
}
const parse = (value: unknown) => {
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  if (!record(parsed)) throw new OntologyUiError('modelsources.parse.theModelBodyIsNotAJsonObject');
  return parsed;
};
const canonical = (value: unknown): string =>
  record(value)
    ? JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
    : JSON.stringify(value);

/** Source ownership comes from document metadata, never from a policy's nonexistent group field. */
export async function loadModelSources(
  context: PluginContext | undefined,
  fileId: string,
  current: ModelEntry,
): Promise<ModelSource[]> {
  const backend = context?.backend;
  const scope = record(current.scope) ? current.scope : {};
  const filesystem = context ? getPluginStorageAccess(context).filesystem : undefined;
  const local = {
    fileId,
    get name() {
      return ontologyText('modelsources.local.name.currentFile');
    },
    group: label(current['x-ontology-group']),
    definition: current,
  };
  if (backend && label(scope.moduleId)) {
    if (scope.applicationId !== backend.applicationId || scope.topUnit !== backend.topUnit)
      throw new OntologyUiError(
        'modelsources.loadModelSources.theModelScopeDiffersFromTheBackendModule',
      );
    const suffix = `${encodeURIComponent(backend.applicationId!)}/${encodeURIComponent(label(scope.moduleId))}`;
    const before = await backend.request(`/app/ontology/draft/revisions/${suffix}`);
    const workspace = await backend.request<unknown>(
      `/app/workspace/${encodeURIComponent(backend.applicationId!)}/snapshot`,
    );
    if (
      !record(workspace) ||
      !record(workspace.fileTree) ||
      !Array.isArray(workspace.fileTree.nodes) ||
      typeof workspace.revision !== 'string'
    )
      throw new OntologyUiError(
        'modelsources.loadModelSources.theFileIndexIsIncompleteCrossFileReferences',
      );
    const nodes = rows(workspace.fileTree.nodes).filter(
      (node) => node.fileType === 'ontology' && !node.deletedAt,
    );
    const sources = await Promise.all(
      nodes.map(async (node): Promise<ModelSource | undefined> => {
        if (!label(node.remoteId) || !label(node.id))
          throw new OntologyUiError('modelsources.sources.theModelFileHasNoBackendIdThe');
        const definition = parse(
          await backend.request(`/app/document/${encodeURIComponent(label(node.remoteId))}`),
        );
        if (
          !record(definition.scope) ||
          definition.scope.applicationId !== scope.applicationId ||
          definition.scope.moduleId !== scope.moduleId
        )
          return undefined;
        return {
          fileId: label(node.id),
          name: label(node.name) || label(node.fileName) || label(node.id),
          group: label(definition['x-ontology-group']),
          definition,
        };
      }),
    );
    const result = sources.filter((source): source is ModelSource => Boolean(source));
    const after = await backend.request(`/app/ontology/draft/revisions/${suffix}`);
    const workspaceAfter = await backend.request<unknown>(
      `/app/workspace/${encodeURIComponent(backend.applicationId!)}/snapshot`,
    );
    if (
      !record(before) ||
      canonical(before) !== canonical(after) ||
      !record(workspaceAfter) ||
      workspaceAfter.revision !== workspace.revision
    )
      throw new OntologyUiError(
        'modelsources.loadModelSources.moduleFilesChangedWhileLoadingReviewAgain',
      );
    const groups = result.map((source) => source.group);
    if (
      groups.length !== new Set(groups).size ||
      Object.keys(before).some((group) => !groups.includes(group))
    )
      throw new OntologyUiError(
        'modelsources.loadModelSources.notAllGroupFilesWereLoadedRenamingAnd',
      );
    return [...result.filter((source) => source.fileId !== fileId), local];
  }
  if (!filesystem?.listTree) {
    if (label(scope.moduleId))
      throw new OntologyUiError(
        'modelsources.loadModelSources.theCompleteModuleFilesCannotBeReadRestore',
      );
    return [local];
  }
  const tree = await filesystem.listTree();
  const ids: { id: string; name: string }[] = [];
  const walk = (nodes: typeof tree) =>
    nodes.forEach((node) => {
      if (node.fileType === 'ontology') ids.push(node);
      if (node.children) walk(node.children);
    });
  walk(tree);
  const sources = await Promise.all(
    ids
      .filter((node) => node.id !== fileId)
      .map(async (node) => {
        const definition = parse(await filesystem.readFile(node.id));
        return {
          fileId: node.id,
          name: node.name,
          group: label(definition['x-ontology-group']),
          definition,
        };
      }),
  );
  return [
    ...sources.filter(
      (source) =>
        !label(scope.moduleId) ||
        (record(source.definition.scope) &&
          source.definition.scope.moduleId === scope.moduleId &&
          source.definition.scope.applicationId === scope.applicationId),
    ),
    local,
  ];
}

export function diagnosticSource(path: string, merged: ModelEntry, sources: ModelSource[]) {
  // Provenance diagnostics (ONT-SEM-103 / ONT-SCH-101) address the element by
  // semantic id (`properties` uses the compound `objectId.propertyId` key);
  // ownership follows the element, not the provenance section.
  const provenance =
    /^(?:\$\.)?provenance\.(objects|properties|links|actions|lifecycles)\.(.+)$/.exec(path);
  if (provenance) {
    const category = provenance[1]!;
    const id = provenance[2]!.replace(/\.status$/, '');
    if (category === 'properties') {
      const objectId = id.split('.')[0];
      return diagnosticSource(`objects.${objectId}`, merged, sources);
    }
    return diagnosticSource(`${category}.${id}`, merged, sources);
  }
  const match =
    /^(?:\$\.)?(objects|links|actions|policies|lifecycles)(?:\[(\d+)\]|\.(.+?)(?=\.(?:properties|security|target|object|operations|id|displayName|kind|condition|transitions|stateProperty|states|initial)|$))/.exec(
      path,
    );
  if (!match) return undefined;
  const collection = match[1]!;
  if (match[2] !== undefined) {
    const ordered = [...sources].sort((a, b) =>
      a.group === '' ? -1 : b.group === '' ? 1 : a.group < b.group ? -1 : a.group > b.group ? 1 : 0,
    );
    const indexed = ordered.flatMap((source) =>
      rows(source.definition[collection]).map((entry, index) => ({ source, entry, index })),
    );
    const hit = indexed[Number(match[2])];
    const expected = rows(merged[collection])[Number(match[2])];
    if (hit && expected && JSON.stringify(hit.entry) === JSON.stringify(expected))
      return { ...hit, target: `${collection}:${hit.index}` };
    return undefined;
  }
  const found = sources.flatMap((source) =>
    rows(source.definition[collection]).flatMap((entry, index) =>
      entry.id === match[3] ? [{ source, entry, index, target: `${collection}:${index}` }] : [],
    ),
  );
  return found.length === 1 ? found[0] : undefined;
}
