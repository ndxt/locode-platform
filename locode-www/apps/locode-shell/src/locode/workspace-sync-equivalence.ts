import type {
  FileContent,
  FSNodeMetadata,
  WorkspaceConflictRecord,
  WorkspaceFileSyncState,
  WorkspaceOutboxRecord,
} from '@shenbi/editor-core';
import type { WorkspaceSyncCommitCommand } from './workspace-sync-protocol';

/** JSON object key order is insignificant; arrays and every value remain significant. */
export function equivalentJson(left: unknown, right: unknown): boolean {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, v]) => [key, canonical(v)]),
      );
    return value;
  };
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}

/** Decoding legacy API drafts duplicates these canonical fields in extProps. */
export function equivalentGatewayDocuments(left: unknown, right: unknown): boolean {
  const canonical = (value: unknown) => {
    if (!value || typeof value !== 'object') return value;
    const doc = value as Record<string, unknown>;
    if (doc.type !== 'api-gateway' || !doc.extProps || typeof doc.extProps !== 'object') return doc;
    const extProps = { ...(doc.extProps as Record<string, unknown>) };
    const meta = doc.meta as Record<string, unknown> | undefined;
    for (const key of ['name', 'type']) if (extProps[key] === doc[key]) delete extProps[key];
    if (extProps.transactionErrorPolicy === meta?.transactionErrorPolicy)
      delete extProps.transactionErrorPolicy;
    return { ...doc, extProps };
  };
  return equivalentJson(canonical(left), canonical(right));
}

export interface EquivalentCopyInput {
  local: FSNodeMetadata[];
  remote: FSNodeMetadata[];
  states: WorkspaceFileSyncState[];
  records: WorkspaceOutboxRecord[];
  conflicts: WorkspaceConflictRecord[];
  /** Only version-bound, independently read and fully compared file bodies belong here. */
  equalContents: Map<string, { local: FileContent; remote: FileContent }>;
  protectedIds?: string[];
}

/** Propose a local-only acknowledgment. Never choose between different file bodies. */
export function planEquivalentCopies(input: EquivalentCopyInput) {
  const local = new Map(input.local.map((node) => [node.id, node]));
  const remote = new Map(input.remote.map((node) => [node.id, node]));
  const states = new Map(input.states.map((state) => [state.fileId, state]));
  const aliases = new Map<string, string>();
  const eligible = new Set<string>();
  const reasons = new Map<string, string>();
  const blocked = new Set<string>(input.protectedIds);
  for (const record of input.records) {
    const operations = (record.payload as WorkspaceSyncCommitCommand)?.operations;
    if (
      record.state === 'sending' ||
      record.state === 'preparing' ||
      (record.state === 'retry' && record.attempts > 0) ||
      !Array.isArray(operations) ||
      operations.some((op) => !['upsert', 'metadata'].includes(op.kind) || op.publish)
    )
      record.aggregateIds.forEach((id) => blocked.add(id));
  }
  const legacyName = (name: string, target: string) =>
    name === target ||
    (name.startsWith(target) && /^( \(本地冲突\))+$/.test(name.slice(target.length)));
  // Explicit collision pairs, including old auto-renamed directory copies.
  for (const node of input.local.filter(
    (node) => node.type === 'directory' && !remote.has(node.id),
  )) {
    const targets = new Set(
      input.conflicts
        .filter((c) => c.id.startsWith('metadata-path:') && c.fileId === node.id && c.remoteFileId)
        .map((c) => c.remoteFileId!),
    );
    // Older clients lost the parent collision record after renaming it. Require
    // every direct child to independently identify the same remote parent.
    const children = input.local.filter((child) => child.parentId === node.id);
    if (!targets.size && children.length && children.every((child) => remote.has(child.id)))
      children.forEach((child) => {
        const parent = remote.get(child.id)!.parentId;
        if (parent) targets.add(parent);
      });
    if (targets.size !== 1) continue;
    const target = remote.get([...targets][0]!);
    if (target?.type !== 'directory' || !legacyName(node.name, target.name)) continue;
    aliases.set(node.id, target.id);
  }
  // Never collapse multiple independently editable local copies into one target.
  for (const [id, target] of [...aliases])
    if ([...aliases.values()].filter((value) => value === target).length > 1) aliases.delete(id);
  const parentMatches = (node: FSNodeMetadata, target: FSNodeMetadata) =>
    (aliases.get(node.parentId ?? '') ?? node.parentId) === target.parentId;
  for (const node of input.local) {
    const target = remote.get(aliases.get(node.id) ?? node.id);
    if (!target || blocked.has(node.id) || !parentMatches(node, target)) {
      reasons.set(
        node.id,
        !target
          ? '未找到同一远端身份'
          : blocked.has(node.id)
            ? '存在未确认请求、发布/删除任务或未保存编辑'
            : '父目录身份尚未匹配',
      );
      continue;
    }
    if (node.type !== target.type || node.fileType !== target.fileType) continue;
    // Content equality must not acknowledge an outstanding rename, reorder or role change.
    if (
      (node.sortOrder !== undefined && node.sortOrder !== target.sortOrder) ||
      node.docType !== target.docType ||
      node.apiTaskType !== target.apiTaskType
    ) {
      reasons.set(
        node.id,
        `目录属性不同：${['sortOrder', 'docType', 'apiTaskType']
          .filter((key) =>
            key === 'sortOrder'
              ? node.sortOrder !== undefined && node.sortOrder !== target.sortOrder
              : node[key as keyof FSNodeMetadata] !== target[key as keyof FSNodeMetadata],
          )
          .map(
            (key) =>
              `${key}=${JSON.stringify(node[key as keyof FSNodeMetadata])} → ${JSON.stringify(target[key as keyof FSNodeMetadata])}`,
          )
          .join('；')}`,
      );
      continue;
    }
    if (aliases.has(node.id) ? !legacyName(node.name, target.name) : node.name !== target.name)
      continue;
    if (
      node.type === 'file' &&
      (!input.equalContents.has(node.id) || (node.remoteId && node.remoteId !== target.remoteId))
    ) {
      reasons.set(node.id, '正文或后台对象身份尚未证明一致');
      continue;
    }
    eligible.add(node.id);
  }
  // Treat directory remapping and multi-file jobs as indivisible components.
  let changed = true;
  while (changed) {
    changed = false;
    const remove = (id: string) => {
      if (eligible.delete(id)) {
        changed = true;
        reasons.set(id, '内容已匹配，关联目录或同批任务尚未全部匹配');
      }
    };
    for (const [id, target] of aliases) {
      if (local.has(target) && !eligible.has(target)) remove(id);
      if (input.local.some((child) => child.parentId === id && !eligible.has(child.id))) remove(id);
    }
    for (const id of [...eligible]) {
      const parent = local.get(id)?.parentId;
      if (parent && aliases.has(parent) && !eligible.has(parent)) remove(id);
    }
    for (const record of input.records)
      if (
        record.aggregateIds.some((id) => eligible.has(id)) &&
        record.aggregateIds.some((id) => !eligible.has(id))
      )
        record.aggregateIds.forEach(remove);
  }
  for (const id of [...aliases.keys()]) if (!eligible.has(id)) aliases.delete(id);
  // Clean directories do not need an acknowledgment unless they join an alias component.
  for (const id of [...eligible]) {
    if (
      states.get(id)?.status === 'clean' &&
      !aliases.has(id) &&
      !aliases.has(local.get(id)?.parentId ?? '') &&
      ![...aliases.values()].includes(id) &&
      !input.records.some((r) => r.aggregateIds.includes(id)) &&
      !input.conflicts.some((c) => c.fileId === id)
    )
      eligible.delete(id);
  }
  return { eligible, aliases, reasons };
}
