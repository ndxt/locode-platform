const MAX_TAB_BAR_ITEMS = 3;

export interface ShellMenuPage {
  key: string;
  title: string;
  pageId: string;
}

export interface ShellMenuEntry {
  key: string;
  title: string;
  pageId?: string;
  pages: ShellMenuPage[];
}

export interface ShellTabs {
  tabs: ShellMenuEntry[];
  overflow: ShellMenuEntry[];
}

interface MenuNode {
  moduleId: string;
  moduleName: string;
  pageCode?: string;
  orderInd?: number;
  children: MenuNode[];
  sourceOrder: number;
}

export function buildShellMenu(payload: unknown): ShellTabs {
  const entries: ShellMenuEntry[] = [];
  for (const node of buildVisibleMenu(payload)) {
    const entry = toEntry(node);
    if (entry) entries.push(entry);
  }
  return splitShellTabs(entries);
}

export function splitShellTabs(entries: ShellMenuEntry[]): ShellTabs {
  if (entries.length <= MAX_TAB_BAR_ITEMS) {
    return { tabs: entries, overflow: [] };
  }
  // Reserve fixed destinations for chat and profile; overflow occupies a business slot.
  return {
    tabs: entries.slice(0, MAX_TAB_BAR_ITEMS - 1),
    overflow: entries.slice(MAX_TAB_BAR_ITEMS - 1),
  };
}

function toEntry(node: MenuNode): ShellMenuEntry | undefined {
  if (node.pageCode) {
    return { key: node.moduleId, title: node.moduleName, pageId: node.pageCode, pages: [] };
  }
  const pages = collectPages(node.children);
  if (pages.length === 0) return undefined;
  return { key: node.moduleId, title: node.moduleName, pages };
}

function collectPages(nodes: MenuNode[]): ShellMenuPage[] {
  const pages: ShellMenuPage[] = [];
  for (const node of nodes) {
    if (node.pageCode) {
      pages.push({ key: node.moduleId, title: node.moduleName, pageId: node.pageCode });
      continue;
    }
    pages.push(...collectPages(node.children));
  }
  return pages;
}

function buildVisibleMenu(payload: unknown): MenuNode[] {
  let sourceOrder = 0;

  const visit = (currentValue: unknown): MenuNode[] => {
    const visibleNodes: MenuNode[] = [];
    for (const item of extractMenuRecords(currentValue)) {
      const currentSourceOrder = sourceOrder;
      sourceOrder += 1;
      const moduleInfo = normalizeMenu(item);
      // Hidden menus suppress descendants; non-menu containers may still be flattened.
      if (item.moduleType === 'O' && !isVisibleMenu(item)) continue;
      const children = visit(item.children);
      if (!moduleInfo.moduleId || !isVisibleMenu(item)) {
        visibleNodes.push(...children);
        continue;
      }
      visibleNodes.push({ ...moduleInfo, children, sourceOrder: currentSourceOrder });
    }
    return visibleNodes.sort(compareMenuNodes);
  };

  return visit(payload);
}

function extractMenuRecords(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (!isRecord(value)) return [];
  if (value.moduleId !== undefined || value.id !== undefined) return [value];
  for (const key of ['data', 'list', 'objList', 'rows', 'records']) {
    const nested = value[key];
    if (Array.isArray(nested)) return nested.filter(isRecord);
  }
  return [];
}

function normalizeMenu(item: Record<string, unknown>): Omit<MenuNode, 'children' | 'sourceOrder'> {
  const orderInd = item.orderInd === null || item.orderInd === '' ? NaN : Number(item.orderInd);
  const pageCode = typeof item.pageCode === 'string' && item.pageCode ? item.pageCode : undefined;
  return {
    moduleId: String(item.moduleId ?? item.id ?? ''),
    moduleName: firstString(item, ['moduleName', 'name']) ?? '',
    ...(pageCode ? { pageCode } : {}),
    ...(Number.isFinite(orderInd) ? { orderInd } : {}),
  };
}

function isVisibleMenu(item: Record<string, unknown>): boolean {
  const isInToolbar = item.isInToolbar;
  return (
    (isInToolbar === true ||
      (typeof isInToolbar === 'string' && isInToolbar.trim().toUpperCase() === 'T')) &&
    item.moduleType === 'O'
  );
}

function compareMenuNodes(left: MenuNode, right: MenuNode): number {
  if (left.orderInd !== undefined && right.orderInd !== undefined) {
    return left.orderInd - right.orderInd || left.sourceOrder - right.sourceOrder;
  }
  if (left.orderInd !== undefined || right.orderInd !== undefined) {
    return left.orderInd !== undefined ? -1 : 1;
  }
  return left.sourceOrder - right.sourceOrder;
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
