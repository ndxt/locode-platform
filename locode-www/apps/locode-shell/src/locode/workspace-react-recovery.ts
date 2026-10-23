import { shellText, shellError } from './i18n';
import type { FileContent, FSNodeMetadata, WorkspaceSyncRecoveryBackup } from '@shenbi/editor-core';

export interface ReactPageRecoveryProject {
  source: string;
  entry: string;
  modules: Record<string, string>;
}

export interface ReactPageRecoveryPlan {
  upserts: Array<{ node: FSNodeMetadata; content?: string }>;
  removeFileIds: string[];
  affectedFileIds: string[];
}

const filePrefix = 'react-page-module:';
const directoryPrefix = 'react-page-module-dir:';
const normalizePath = (path: string) => '/' + path.replace(/\\/g, '/').replace(/^\/+/, '');
const directoryPath = (path: string) =>
  normalizePath(path).slice(0, normalizePath(path).lastIndexOf('/'));
const basename = (path: string) => normalizePath(path).split('/').at(-1)!;
const rootName = (owner: FSNodeMetadata) =>
  basename(owner.path).replace(/\.page\.tsx$/i, '') + '.modules';
const rootPath = (owner: FSNodeMetadata) => directoryPath(owner.path) + '/' + rootName(owner);

function moduleKey(value: string): string {
  const normalized = value.trim().replace(/\\/g, '/');
  const parts = normalized.split('/').filter((part) => part && part !== '.');
  if (
    !parts.length ||
    parts.some(
      (part) =>
        part === '..' ||
        part.includes(':') ||
        [...part].some((character) => character.charCodeAt(0) < 32),
    )
  ) {
    throw shellError(() => shellText('messages.invalidReactModulePath') + value);
  }
  return './' + parts.join('/');
}

function idModuleKey(owner: FSNodeMetadata, node: FSNodeMetadata): string | undefined {
  const prefix = `${filePrefix}${owner.id}:`;
  if (!node.id.startsWith(prefix)) return undefined;
  try {
    return moduleKey(decodeURIComponent(node.id.slice(prefix.length)));
  } catch {
    throw shellError(() => shellText('messages.invalidReactModuleIdentity') + node.id);
  }
}

function ownedModuleKey(owner: FSNodeMetadata, node: FSNodeMetadata): string | undefined {
  if (node.type !== 'file' || node.fileType !== 'react-page-module') return undefined;
  // An explicit identity from another page always wins over a coincident path.
  if (node.id.startsWith(filePrefix)) return idModuleKey(owner, node);
  const root = rootPath(owner) + '/';
  return normalizePath(node.path).startsWith(root)
    ? moduleKey(normalizePath(node.path).slice(root.length))
    : undefined;
}

/** The bundle boundary never includes neighboring pages' sidecar modules. */
export function getReactPageRecoveryNodes(
  nodes: FSNodeMetadata[],
  owner: FSNodeMetadata,
): FSNodeMetadata[] {
  const root = rootPath(owner);
  return [
    owner,
    ...nodes.filter(
      (node) =>
        node.id !== owner.id &&
        (ownedModuleKey(owner, node) !== undefined ||
          (node.type === 'directory' &&
            (node.id.startsWith(directoryPrefix)
              ? node.id.startsWith(`${directoryPrefix}${owner.id}:`)
              : normalizePath(node.path) === root ||
                normalizePath(node.path).startsWith(root + '/')))),
    ),
  ];
}

/** Callers supply the latest editor buffers overlaid on persisted contents. */
export function collectReactPageRecoveryProject(options: {
  nodes: FSNodeMetadata[];
  owner: FSNodeMetadata;
  contents: Record<string, FileContent>;
}): ReactPageRecoveryProject {
  const source = options.contents[options.owner.id];
  if (typeof source !== 'string')
    throw shellError(
      () => shellText('messages.localReactPageSourceIsMissing') + options.owner.name,
    );
  const modules: Record<string, string> = {};
  for (const node of getReactPageRecoveryNodes(options.nodes, options.owner)) {
    const key = ownedModuleKey(options.owner, node);
    if (!key) continue;
    const content = options.contents[node.id];
    if (typeof content !== 'string')
      throw shellError(() => shellText('messages.localReactModuleSourceIsMissing') + node.name);
    if (Object.hasOwn(modules, key))
      throw shellError(() => shellText('messages.reactModuleIdentityIsNotUnique') + key);
    modules[key] = content;
  }
  return { source, entry: basename(options.owner.path), modules };
}

export type WorkspaceRecoveryBackupVersion = 'local' | 'working' | 'remote' | 'base';

function recoveryProject(value: unknown): ReactPageRecoveryProject | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const project = value as Record<string, unknown>;
  if (
    typeof project.source !== 'string' ||
    typeof project.entry !== 'string' ||
    !project.modules ||
    typeof project.modules !== 'object' ||
    Array.isArray(project.modules)
  )
    return undefined;
  const modules: Record<string, string> = {};
  for (const [path, source] of Object.entries(project.modules)) {
    if (typeof source !== 'string') return undefined;
    const key = moduleKey(path);
    if (Object.hasOwn(modules, key))
      throw shellError(() => shellText('messages.reactModuleIdentityIsNotUnique') + key);
    modules[key] = source;
  }
  return { source: project.source, entry: project.entry, modules };
}

/** Resolve a backup selection to one complete version; sidecars always restore with their owner. */
export function readWorkspaceRecoveryBackupVersion(
  backup: WorkspaceSyncRecoveryBackup,
  fileId: string,
  version: WorkspaceRecoveryBackupVersion,
): { file: WorkspaceSyncRecoveryBackup['files'][number]; content: FileContent } | undefined {
  const selected = backup.files.find((file) => file.fileId === fileId);
  if (!selected) return undefined;
  const nodes = backup.files.flatMap((file) => (file.node ? [file.node] : []));
  const owners =
    selected.node?.fileType === 'react-page'
      ? [selected]
      : backup.files.filter(
          (file) =>
            file.node?.fileType === 'react-page' &&
            (selected.fileId.startsWith(`${filePrefix}${file.fileId}:`) ||
              getReactPageRecoveryNodes(nodes, file.node).some(
                (node) => node.id === selected.fileId,
              )),
        );
  if (owners.length > 1)
    throw shellError(() => shellText('messages.reactModuleIdentityIsNotUnique') + selected.fileId);
  const ownerFile = owners[0];
  if (!ownerFile?.node) {
    if (selected.node?.fileType === 'react-page-module' || selected.fileId.startsWith(filePrefix))
      return undefined;
    const content = selected[version];
    return content === undefined ? undefined : { file: selected, content };
  }
  if (version === 'remote' || version === 'base') {
    const project = recoveryProject(ownerFile[version]);
    return project ? { file: ownerFile, content: project as unknown as FileContent } : undefined;
  }
  const incompleteModule = backup.files.find(
    (file) =>
      file.fileId.startsWith(`${filePrefix}${ownerFile.fileId}:`) &&
      (file.node?.type !== 'file' || file.node.fileType !== 'react-page-module'),
  );
  if (incompleteModule)
    throw shellError(
      () => shellText('messages.invalidReactModuleIdentity') + incompleteModule.fileId,
    );
  const bundle = getReactPageRecoveryNodes(nodes, ownerFile.node);
  const byId = new Map(backup.files.map((file) => [file.fileId, file]));
  if (!bundle.some((node) => byId.get(node.id)?.[version] !== undefined)) return undefined;
  const ownerValue =
    version === 'working' ? (ownerFile.working ?? ownerFile.local) : ownerFile.local;
  const project =
    recoveryProject(ownerValue) ??
    (version === 'working' ? recoveryProject(ownerFile.local) : undefined);
  const contents: Record<string, FileContent> = {};
  const ownerSource = typeof ownerValue === 'string' ? ownerValue : project?.source;
  if (ownerSource !== undefined) contents[ownerFile.fileId] = ownerSource;
  for (const node of bundle) {
    const key = ownedModuleKey(ownerFile.node, node);
    if (!key) continue;
    const file = byId.get(node.id);
    const content = version === 'working' ? (file?.working ?? file?.local) : file?.local;
    const source = content === undefined ? project?.modules[key] : content;
    if (source !== undefined) contents[node.id] = source;
  }
  const collected = collectReactPageRecoveryProject({ nodes, owner: ownerFile.node, contents });
  return {
    file: ownerFile,
    content: {
      ...collected,
      ...(project
        ? { entry: project.entry, modules: { ...project.modules, ...collected.modules } }
        : {}),
    } as unknown as FileContent,
  };
}

/** Produce a complete bundle mutation for the caller's single CAS/backup transaction. */
export function buildReactPageRecoveryPlan(options: {
  nodes: FSNodeMetadata[];
  owner: FSNodeMetadata;
  previousOwner?: FSNodeMetadata;
  project: ReactPageRecoveryProject;
  now?: number;
  generateId?: (kind: 'file' | 'directory', relativePath: string, suggestedId: string) => string;
}): ReactPageRecoveryPlan {
  const { nodes, owner, project } = options;
  if (
    owner.type !== 'file' ||
    owner.fileType !== 'react-page' ||
    typeof project.source !== 'string'
  ) {
    throw shellError(() => shellText('messages.reactPageRecoveryRequiresAValidPageAndSource'));
  }
  const previousOwner = options.previousOwner ?? owner;
  const preserveIdentity = owner.id === previousOwner.id;
  const owned = getReactPageRecoveryNodes(nodes, previousOwner);
  const ownedIds = new Set(owned.map((node) => node.id));
  if (
    nodes.some(
      (node) =>
        !ownedIds.has(node.id) &&
        node.id !== owner.id &&
        normalizePath(node.path).toLocaleLowerCase() ===
          normalizePath(owner.path).toLocaleLowerCase(),
    )
  ) {
    throw shellError(() => shellText('messages.reactRecoveryPagePathConflict') + owner.path);
  }
  const existingByKey = new Map<string, FSNodeMetadata>();
  for (const node of owned) {
    const key = ownedModuleKey(previousOwner, node);
    if (!key) continue;
    if (existingByKey.has(key))
      throw shellError(() => shellText('messages.reactModuleIdentityIsNotUnique') + key);
    existingByKey.set(key, node);
  }
  const now = options.now ?? Date.now();
  const upserts: ReactPageRecoveryPlan['upserts'] = [
    {
      node: { ...owner, updatedAt: now, size: project.source.length, contentCached: true },
      content: project.source,
    },
  ];
  const nextIds = new Set([owner.id]);
  const nextPaths = new Set([normalizePath(owner.path).toLocaleLowerCase()]);
  const directoryByRelativePath = new Map<string, FSNodeMetadata>();
  const existingById = new Map(nodes.map((node) => [node.id, node]));
  const newId = (kind: 'file' | 'directory', path: string, suggested: string) => {
    const id = options.generateId?.(kind, path, suggested) ?? suggested;
    if (!id || nextIds.has(id) || existingById.has(id)) {
      throw shellError(() => shellText('messages.reactRecoveryNodeIdentityConflict') + id);
    }
    return id;
  };
  const add = (node: FSNodeMetadata, content?: string) => {
    const pathKey = normalizePath(node.path).toLocaleLowerCase();
    if (
      nextIds.has(node.id) ||
      nextPaths.has(pathKey) ||
      nodes.some(
        (existing) =>
          !ownedIds.has(existing.id) &&
          normalizePath(existing.path).toLocaleLowerCase() === pathKey,
      )
    )
      throw shellError(
        () => shellText('messages.reactRecoveryFolderOrModulePathConflict') + node.path,
      );
    nextIds.add(node.id);
    nextPaths.add(pathKey);
    upserts.push({ node, ...(content !== undefined ? { content } : {}) });
  };
  const ensureDirectory = (relative: string): FSNodeMetadata => {
    const cached = directoryByRelativePath.get(relative);
    if (cached) return cached;
    const split = relative.lastIndexOf('/');
    const parent = relative
      ? ensureDirectory(split < 0 ? '' : relative.slice(0, split))
      : undefined;
    const path = rootPath(owner) + (relative ? '/' + relative : '');
    const oldPath = rootPath(previousOwner) + (relative ? '/' + relative : '');
    const suggestedId = `${directoryPrefix}${owner.id}:${relative ? encodeURIComponent(relative === 'root' ? './root' : relative) : 'root'}`;
    const existing = preserveIdentity
      ? owned.find(
          (node) =>
            node.type === 'directory' &&
            (node.id === suggestedId || normalizePath(node.path) === oldPath),
        )
      : undefined;
    if (
      existing &&
      normalizePath(existing.path) !== path &&
      nodes.some(
        (node) =>
          !ownedIds.has(node.id) &&
          normalizePath(node.path).startsWith(normalizePath(existing.path) + '/'),
      )
    ) {
      throw shellError(
        () =>
          shellText('messages.theReactModuleFolderContainsOtherFilesAndCannotMoveWithThe') +
          existing.path,
      );
    }
    const node: FSNodeMetadata = {
      ...existing,
      id: existing?.id ?? newId('directory', relative, suggestedId),
      type: 'directory',
      name: relative ? relative.slice(split + 1) : rootName(owner),
      parentId: parent?.id ?? owner.parentId,
      path,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    directoryByRelativePath.set(relative, node);
    add(node);
    return node;
  };
  const keys = new Set<string>();
  for (const [rawKey, content] of Object.entries(project.modules).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const key = moduleKey(rawKey);
    if (keys.has(key) || typeof content !== 'string')
      throw shellError(() => shellText('messages.reactModuleContentOrPathIsNotUnique') + rawKey);
    keys.add(key);
    const segments = key.slice(2).split('/');
    const name = segments.pop()!.replace(/\.[cm]?[jt]sx?$/i, '');
    if (!name) throw shellError(() => shellText('messages.invalidReactModuleName') + rawKey);
    const parent = ensureDirectory(segments.join('/'));
    const existing = preserveIdentity ? existingByKey.get(key) : undefined;
    const node: FSNodeMetadata = {
      ...existing,
      id: existing?.id ?? newId('file', key, `${filePrefix}${owner.id}:${encodeURIComponent(key)}`),
      name,
      type: 'file',
      fileType: 'react-page-module',
      parentId: parent.id,
      path: parent.path + '/' + name + '.tsx',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      size: content.length,
      contentCached: true,
    };
    add(node, content);
  }
  const removeIds = new Set(owned.filter((node) => !nextIds.has(node.id)).map((node) => node.id));
  // Keep directories containing unrelated nodes, even if no bundle module remains.
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of owned) {
      if (
        node.type === 'directory' &&
        removeIds.has(node.id) &&
        nodes.some(
          (child) =>
            child.parentId === node.id && !removeIds.has(child.id) && !nextIds.has(child.id),
        )
      ) {
        removeIds.delete(node.id);
        changed = true;
      }
    }
  }
  return {
    upserts,
    removeFileIds: [...removeIds],
    affectedFileIds: [...new Set([...ownedIds, ...nextIds])],
  };
}
