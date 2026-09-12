import { DEBUG_DATA_LIMITS } from '@shenbi/engine';

type BudgetItem = { bytes: number; timestamp: number; remove: () => void };
const sources = new Set<() => BudgetItem[]>();
let balancing = false;
export function registerDebugBudgetSource(source: () => BudgetItem[]): void {
  sources.add(source);
}
export function enforceDebugBudget(): void {
  if (balancing) return;
  balancing = true;
  try {
    const items = [...sources]
      .flatMap((source) => source())
      .sort((a, b) => a.timestamp - b.timestamp);
    let total = items.reduce((sum, item) => sum + item.bytes, 0);
    for (const item of items) {
      if (total <= DEBUG_DATA_LIMITS.totalBytes) break;
      item.remove();
      total -= item.bytes;
    }
  } finally {
    balancing = false;
  }
}

let workspace: object = {};
let openFiles: ReadonlySet<string> | undefined;
const generations = new Map<string, object>();
export function debugWorkspaceIdentity(): object {
  return workspace;
}
export function setDebugWorkspaceIdentity(identity: object): boolean {
  if (workspace === identity) return false;
  workspace = identity;
  generations.clear();
  openFiles = undefined;
  return true;
}
export function setDebugOpenFiles(files: ReadonlySet<string> | undefined): void {
  openFiles = files;
  for (const key of generations.keys()) if (files && !files.has(key)) generations.delete(key);
}
export function getDebugFileGeneration(fileId: string): object {
  let token = generations.get(fileId);
  if (!token) {
    token = {};
    generations.set(fileId, token);
  }
  return token;
}
export function invalidateDebugFile(fileId: string): void {
  generations.delete(fileId);
}
export function isDebugGenerationCurrent(fileId: string, token?: unknown): boolean {
  return (
    (!openFiles || openFiles.has(fileId)) &&
    (token === undefined || token === generations.get(fileId))
  );
}
export function trimDebugEntries<T extends { estimatedBytes?: number }>(
  entries: T[],
  count: number,
  bytes: number,
): T[] {
  let size = entries.reduce((sum, entry) => sum + (entry.estimatedBytes ?? 0), 0);
  let start = 0;
  while (start < entries.length && (entries.length - start > count || size > bytes)) {
    size -= entries[start++]!.estimatedBytes ?? 0;
  }
  return start ? entries.slice(start) : entries;
}
