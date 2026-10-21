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
