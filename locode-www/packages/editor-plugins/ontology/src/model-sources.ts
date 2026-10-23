import { ontologyText, OntologyUiError } from './i18n';
import type { PluginContext, PluginFSTreeNode } from '@shenbi/editor-plugin-api';
import { getPluginStorageAccess } from '@shenbi/editor-plugin-api';
import { label, record, type ModelEntry } from './model-graph';

export interface ModelSource {
  fileId: string;
  name: string;
  group: string;
  definition: ModelEntry;
}

export function flattenModelFiles(tree: PluginFSTreeNode[]): PluginFSTreeNode[] {
  return tree.flatMap((node) => [node, ...flattenModelFiles(node.children ?? [])]);
}

/** Existing VFS revisions establish the read, without reloading the remote manifest. */
export function modelFileStamp(nodes: PluginFSTreeNode[], type?: string): string {
  return JSON.stringify(
    nodes
      .filter((node) => node.type === 'file' && (!type || node.fileType === type))
      .map((node) => {
        const savedRemote = ['clean', 'metadata-only'].includes(node.syncStatus ?? '');
        return [
          node.id,
          node.remoteId,
          node.remoteModuleId,
          node.path,
          node.fileType,
          node.remoteContentRevision,
          savedRemote ? 'saved' : node.syncStatus,
          savedRemote ? undefined : (node.localRevision ?? node.updatedAt),
        ];
      })
      .sort(([left], [right]) => String(left).localeCompare(String(right))),
  );
}

export function modelScopeFiles(nodes: PluginFSTreeNode[], moduleId: string | undefined) {
  return nodes.filter(
    (node) =>
      moduleId === undefined ||
      typeof node.remoteModuleId !== 'string' ||
      node.remoteModuleId === moduleId,
  );
}

const parse = (value: unknown) => {
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  if (!record(parsed)) throw new OntologyUiError('modelsources.parse.theModelBodyIsNotAJsonObject');
  return parsed;
};

/** The current editor body overlays saved VFS sources; no file is written or reloaded. */
export async function loadModelSources(
  context: PluginContext | undefined,
  fileId: string,
  current: ModelEntry,
  onReadStamp?: (stamp: string, moduleId: string | undefined) => void,
): Promise<ModelSource[]> {
  const scope = record(current.scope) ? current.scope : undefined;
  const backend = context?.backend;
  if (
    backend &&
    scope &&
    ((backend.applicationId &&
      typeof scope.applicationId === 'string' &&
      scope.applicationId !== backend.applicationId) ||
      (backend.topUnit && typeof scope.topUnit === 'string' && scope.topUnit !== backend.topUnit))
  )
    throw new OntologyUiError(
      'modelsources.loadModelSources.theModelScopeDiffersFromTheBackendModule',
    );
  const filesystem = context ? getPluginStorageAccess(context).filesystem : undefined;
  const local = {
    fileId,
    get name() {
      return ontologyText('modelsources.local.name.currentFile');
    },
    group: label(current['x-ontology-group']),
    definition: current,
  };
  if (!filesystem?.listTree) {
    if (label(scope?.moduleId) || label(current['x-ontology-group']))
      throw new OntologyUiError(
        'modelsources.loadModelSources.theCompleteModuleFilesCannotBeReadRestore',
      );
    return [local];
  }
  const indexed = flattenModelFiles(await filesystem.listTree());
  const native = indexed.find((node) => node.id === fileId)?.remoteModuleId;
  if (
    typeof native === 'string' &&
    typeof scope?.moduleId === 'string' &&
    native !== scope.moduleId
  )
    throw new OntologyUiError('modelsources.nativeScopeMismatch');
  const moduleId =
    typeof native === 'string'
      ? native
      : typeof scope?.moduleId === 'string'
        ? scope.moduleId
        : scope
          ? ''
          : undefined;
  if (moduleId === undefined && label(current['x-ontology-group']))
    throw new OntologyUiError('modelsources.nativeScopeUnavailable');
  const before = modelScopeFiles(indexed, moduleId).filter((node) => node.id !== fileId);
  const sources = await Promise.all(
    before
      .filter((node) => node.type === 'file' && node.fileType === 'ontology')
      .map(async (node) => {
        const definition = parse(await filesystem.readFile(node.id));
        const sourceScope = record(definition.scope) ? definition.scope : undefined;
        if (typeof node.remoteModuleId !== 'string' && !sourceScope)
          throw new OntologyUiError('modelsources.nativeScopeUnavailable');
        if (
          sourceScope &&
          ((backend?.applicationId &&
            typeof sourceScope.applicationId === 'string' &&
            sourceScope.applicationId !== backend.applicationId) ||
            (backend?.topUnit &&
              typeof sourceScope.topUnit === 'string' &&
              sourceScope.topUnit !== backend.topUnit))
        )
          throw new OntologyUiError('modelsources.nativeScopeMismatch');
        if (
          typeof node.remoteModuleId === 'string' &&
          typeof sourceScope?.moduleId === 'string' &&
          node.remoteModuleId !== sourceScope.moduleId
        )
          throw new OntologyUiError('modelsources.nativeScopeMismatch');
        const sourceModuleId =
          typeof node.remoteModuleId === 'string'
            ? node.remoteModuleId
            : label(sourceScope?.moduleId);
        return {
          fileId: node.id,
          name: node.name,
          group: label(definition['x-ontology-group']),
          definition,
          moduleId: sourceModuleId,
        };
      }),
  );
  const after = modelScopeFiles(flattenModelFiles(await filesystem.listTree()), moduleId).filter(
    (node) => node.id !== fileId,
  );
  if (modelFileStamp(before, 'ontology') !== modelFileStamp(after, 'ontology'))
    throw new OntologyUiError(
      'modelsources.loadModelSources.moduleFilesChangedWhileLoadingReviewAgain',
    );
  onReadStamp?.(modelFileStamp(after, 'ontology'), moduleId);
  return [
    ...sources
      .filter((source) => moduleId === undefined || source.moduleId === moduleId)
      .map((source) => ({
        fileId: source.fileId,
        name: source.name,
        group: source.group,
        definition: source.definition,
      })),
    local,
  ];
}
