import {
  getPluginCommandAccess,
  getPluginStorageAccess,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import type { FSTreeNode, FileType } from '@shenbi/editor-core';
import type {
  TestCaseDraft,
  TestCaseStats,
  TestRunResult,
  TestTargetFile,
  TestTargetFileType,
} from './types';

const TEST_FILE_TYPES = new Set<TestTargetFileType>(['page', 'mobile', 'api']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function inferFileType(name: string, fileType?: unknown): TestTargetFileType | undefined {
  if (fileType === 'page' || fileType === 'mobile' || fileType === 'api') return fileType;
  if (name.endsWith('.page.json')) return 'page';
  if (name.endsWith('.mobile.json')) return 'mobile';
  if (name.endsWith('.api.json')) return 'api';
  return undefined;
}

function normalizeOneFileNode(node: unknown): TestTargetFile | undefined {
  if (!isRecord(node)) return undefined;
  const id = typeof node.id === 'string' ? node.id : undefined;
  const name =
    typeof node.name === 'string'
      ? node.name
      : typeof node.fileName === 'string'
        ? node.fileName
        : undefined;
  if (!id || !name) return undefined;
  if (node.type && node.type !== 'file') return undefined;
  const fileType = inferFileType(name, node.fileType);
  if (!fileType || !TEST_FILE_TYPES.has(fileType)) return undefined;

  const target: TestTargetFile = { id, name, fileType };
  if (typeof node.path === 'string') target.path = node.path;
  if (typeof node.filePath === 'string' && !target.path) target.path = node.filePath;
  if (typeof node.parentId === 'string') target.parentId = node.parentId;
  if (node.parentId === null) target.parentId = null;
  if (
    typeof node.updatedAt === 'string' ||
    typeof node.updatedAt === 'number' ||
    node.updatedAt instanceof Date
  ) {
    target.updatedAt = node.updatedAt;
  }
  return target;
}

function normalizeUpdatedAt(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : undefined;
  }
  if (value instanceof Date) return value.getTime();
  return undefined;
}

function isRecycleLikeNode(id: string, name: string, path?: string | undefined): boolean {
  const normalizedPath = path?.replace(/\\/g, '/').toLowerCase() ?? '';
  return (
    id === '__locode_recycle_bin__' ||
    id.startsWith('__locode_recycle_bin__:') ||
    name === '回收站' ||
    normalizedPath === '/__recycle_bin__' ||
    normalizedPath.startsWith('/__recycle_bin__/')
  );
}

function normalizeTreeNode(node: unknown): FSTreeNode | undefined {
  if (!isRecord(node)) return undefined;
  const id = typeof node.id === 'string' ? node.id : undefined;
  const name =
    typeof node.name === 'string'
      ? node.name
      : typeof node.fileName === 'string'
        ? node.fileName
        : undefined;
  if (!id || !name) return undefined;
  const path =
    typeof node.path === 'string'
      ? node.path
      : typeof node.filePath === 'string'
        ? node.filePath
        : id;
  if (isRecycleLikeNode(id, name, path)) return undefined;

  const type = node.type === 'directory' ? 'directory' : node.type === 'file' ? 'file' : undefined;
  if (type === 'directory') {
    const children = Array.isArray(node.children)
      ? node.children.map(normalizeTreeNode).filter((item): item is FSTreeNode => Boolean(item))
      : [];
    if (children.length === 0) return undefined;
    const directory: FSTreeNode = {
      id,
      name,
      type: 'directory',
      path,
      children,
    };
    const updatedAt = normalizeUpdatedAt(node.updatedAt);
    if (updatedAt !== undefined) directory.updatedAt = updatedAt;
    return directory;
  }

  if (type && type !== 'file') return undefined;
  const fileType = inferFileType(name, node.fileType);
  if (!fileType || !TEST_FILE_TYPES.has(fileType)) return undefined;
  const file: FSTreeNode = {
    id,
    name,
    type: 'file',
    fileType: fileType as FileType,
    path,
  };
  const updatedAt = normalizeUpdatedAt(node.updatedAt);
  if (updatedAt !== undefined) file.updatedAt = updatedAt;
  return file;
}

export function normalizeTestTargetFiles(nodes: unknown): TestTargetFile[] {
  if (!Array.isArray(nodes)) return [];
  const deduped = new Map<string, TestTargetFile>();
  for (const node of nodes) {
    const target = normalizeOneFileNode(node);
    if (target) deduped.set(target.id, target);
  }
  return [...deduped.values()].sort((left, right) =>
    (left.path ?? left.name).localeCompare(right.path ?? right.name, 'zh-Hans-CN'),
  );
}

export function normalizeTestTargetTree(nodes: unknown): FSTreeNode[] {
  if (!Array.isArray(nodes)) return [];
  return nodes.map(normalizeTreeNode).filter((item): item is FSTreeNode => Boolean(item));
}

export interface TestTargetTreeLoadResult {
  tree: FSTreeNode[];
  targets: TestTargetFile[];
}

export function flattenTestTargetTree(tree: FSTreeNode[]): TestTargetFile[] {
  const nodes: FSTreeNode[] = [];
  const walk = (items: FSTreeNode[]) => {
    for (const item of items) {
      if (item.type === 'directory') {
        if (item.children) walk(item.children);
      } else {
        nodes.push(item);
      }
    }
  };
  walk(tree);
  return normalizeTestTargetFiles(nodes);
}

export async function loadTestTargetTree(
  context: PluginContext,
): Promise<TestTargetTreeLoadResult> {
  const storage = getPluginStorageAccess(context);
  if (storage.filesystem?.listTree) {
    try {
      const rawTree = await storage.filesystem.listTree();
      const tree = normalizeTestTargetTree(rawTree);
      return { tree, targets: flattenTestTargetTree(tree) };
    } catch {
      // Fall through to command and flat-option fallbacks.
    }
  }

  const commands = getPluginCommandAccess(context);
  if (commands.canExecute()) {
    try {
      const rawTree = await commands.execute('fs.listTree');
      const tree = normalizeTestTargetTree(rawTree);
      const targets = flattenTestTargetTree(tree);
      if (targets.length) return { tree, targets };
    } catch {
      // Fall through to legacy flat options.
    }
  }

  const queryFileOptions = storage.filesystem?.queryFileOptions;
  if (!queryFileOptions) return { tree: [], targets: [] };
  const files = (['page', 'api'] as const).flatMap((fileType) =>
    queryFileOptions(fileType).map((option) => ({
      id: option.rawValue,
      name: option.fileName ?? option.label,
      path: option.filePath ?? option.path,
      fileType,
    })),
  );
  const targets = normalizeTestTargetFiles(files);
  const tree = targets.map((target) => ({
    id: target.id,
    name: target.name,
    type: 'file' as const,
    fileType: target.fileType as FileType,
    path: target.path ?? target.id,
  }));
  return { tree, targets };
}

export async function loadTestTargetFiles(context: PluginContext): Promise<TestTargetFile[]> {
  return (await loadTestTargetTree(context)).targets;
}

function createEmptyCaseStats(): TestCaseStats {
  return {
    total: 0,
    enabled: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    notRun: 0,
  };
}

export function buildCaseStats(
  cases: TestCaseDraft[],
  resultsByCaseId: Record<string, TestRunResult> = {},
): Record<string, TestCaseStats> {
  const stats: Record<string, TestCaseStats> = {};
  for (const testCase of cases) {
    const existing = stats[testCase.targetFileId] ?? createEmptyCaseStats();
    const result = resultsByCaseId[testCase.caseId] ?? testCase.lastRun;
    existing.targetFileType = testCase.targetFileType;
    existing.total += 1;
    if (testCase.enabled) existing.enabled += 1;
    if (result?.status === 'passed') existing.passed += 1;
    if (result?.status === 'failed') existing.failed += 1;
    if (result?.status === 'skipped') existing.skipped += 1;
    if (!result) existing.notRun += 1;
    if (result?.status) existing.lastStatus = result.status;
    stats[testCase.targetFileId] = existing;
  }
  return stats;
}

export function matchesTargetFilter(
  target: TestTargetFile,
  filters: { keyword?: string; fileType?: TestTargetFileType | 'all' },
) {
  if (filters.fileType && filters.fileType !== 'all' && target.fileType !== filters.fileType) {
    return false;
  }
  const keyword = filters.keyword?.trim().toLowerCase();
  if (!keyword) return true;
  const haystack = `${target.name} ${target.path ?? ''}`.toLowerCase();
  return haystack.includes(keyword);
}
