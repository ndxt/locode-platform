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
    return [local];
  }
  const indexed = flattenModelFiles(await filesystem.listTree());
  const native = indexed.find((node) => node.id === fileId)?.remoteModuleId;
  const moduleId = typeof native === 'string' ? native : undefined;
  if (moduleId === undefined) return [local];
  const before = modelScopeFiles(indexed, moduleId).filter((node) => node.id !== fileId);
  const sources = await Promise.all(
    before
      .filter((node) => node.type === 'file' && node.fileType === 'ontology')
      .map(async (node) => {
        const definition = parse(await filesystem.readFile(node.id));
        if (typeof node.remoteModuleId !== 'string')
          throw new OntologyUiError('modelsources.nativeScopeUnavailable');
        return {
          fileId: node.id,
          name: node.name,
          group: label(definition['x-ontology-group']),
          definition,
          moduleId: node.remoteModuleId,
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
