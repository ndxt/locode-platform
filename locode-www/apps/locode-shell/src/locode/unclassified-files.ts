import {
  FILE_TYPE_EXTENSIONS,
  type FSNodeMetadata,
  type RemoteOrphanDraftMetadata,
} from '@shenbi/editor-core';

export const UNCLASSIFIED_ROOT_ID = '__workspace_unclassified__';
export const UNCLASSIFIED_ROOT_PATH = '/未归类';

export function isUnclassifiedNode(node: FSNodeMetadata | undefined): boolean {
  return (
    node?.id === UNCLASSIFIED_ROOT_ID ||
    (node?.type === 'file' && node.parentId === UNCLASSIFIED_ROOT_ID)
  );
}

export function projectUnclassifiedFiles(
  items: Array<RemoteOrphanDraftMetadata & { docType?: string | undefined }>,
  localNodes: FSNodeMetadata[],
): FSNodeMetadata[] {
  const localById = new Map(localNodes.map((node) => [node.id, node]));
  const paths = new Set<string>();
  const result: FSNodeMetadata[] = [
    {
      id: UNCLASSIFIED_ROOT_ID,
      name: '未归类',
      type: 'directory',
      parentId: null,
      path: UNCLASSIFIED_ROOT_PATH,
      createdAt: 0,
      updatedAt: 0,
      sortOrder: Number.MAX_SAFE_INTEGER,
      virtualKind: 'unclassified',
    },
  ];
  for (const item of [...items].sort((a, b) => a.remoteId.localeCompare(b.remoteId))) {
    const local = localById.get(item.remoteId);
    if (local && local.parentId !== UNCLASSIFIED_ROOT_ID) continue;
    let name = local?.name ?? item.name;
    let path = `${UNCLASSIFIED_ROOT_PATH}/${name}${FILE_TYPE_EXTENSIONS[item.fileType]}`;
    const originalName = name;
    let suffix = 0;
    while (paths.has(path.toLowerCase())) {
      name = `${originalName}__${item.remoteId}${suffix ? `_${suffix}` : ''}`;
      path = `${UNCLASSIFIED_ROOT_PATH}/${name}${FILE_TYPE_EXTENSIONS[item.fileType]}`;
      suffix++;
    }
    paths.add(path.toLowerCase());
    result.push({
      ...(local ?? {}),
      id: item.remoteId,
      name,
      type: 'file',
      fileType: item.fileType,
      ...(item.docType ? { docType: item.docType } : {}),
      parentId: UNCLASSIFIED_ROOT_ID,
      path,
      createdAt: local?.createdAt ?? item.createdAt ?? 0,
      updatedAt: local?.updatedAt ?? item.updatedAt ?? 0,
    });
  }
  return result;
}
