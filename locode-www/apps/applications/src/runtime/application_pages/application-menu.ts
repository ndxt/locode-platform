import { applicationsText } from '../../i18n';
import { LocodeApiClient } from '../../../../locode-shell/src/locode/client';

export interface ApplicationMenuModule {
  moduleId: string;
  moduleName: string;
  moduleType: string | undefined;
  preModuleId: string | undefined;
  pageCode: string | undefined;
  moduleUrl: string | undefined;
  iconUri: string | undefined;
  orderInd: number | undefined;
}

const client = new LocodeApiClient();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function compareApplicationMenuModuleOrder(
  left: ApplicationMenuModule,
  right: ApplicationMenuModule,
): number {
  if (left.orderInd !== undefined && right.orderInd !== undefined) {
    return left.orderInd - right.orderInd;
  }
  if (left.orderInd !== undefined || right.orderInd !== undefined) {
    return left.orderInd !== undefined ? -1 : 1;
  }
  return 0;
}

interface ApplicationMenuTreeNode {
  moduleInfo: ApplicationMenuModule;
  children: ApplicationMenuTreeNode[];
  sourceOrder: number;
}

function extractApplicationMenuRecords(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter(isRecord);
  }
  if (!isRecord(value)) {
    return [];
  }
  if (value.moduleId !== undefined || value.id !== undefined) {
    return [value];
  }
  for (const key of ['data', 'list', 'objList', 'rows', 'records']) {
    const nested = value[key];
    if (Array.isArray(nested)) {
      return nested.filter(isRecord);
    }
  }
  return [];
}

function normalizeApplicationMenuModule(item: Record<string, unknown>): ApplicationMenuModule {
  const orderInd = item.orderInd === null || item.orderInd === '' ? NaN : Number(item.orderInd);
  return {
    moduleId: String(item.moduleId ?? item.id ?? ''),
    moduleName: String(item.moduleName ?? item.name ?? applicationsText('unnamedModule')),
    moduleType:
      typeof item.moduleType === 'string' && item.moduleType ? item.moduleType : undefined,
    preModuleId: undefined,
    pageCode: typeof item.pageCode === 'string' && item.pageCode ? item.pageCode : undefined,
    moduleUrl: typeof item.moduleUrl === 'string' ? item.moduleUrl : undefined,
    iconUri: typeof item.iconUri === 'string' && item.iconUri ? item.iconUri : undefined,
    orderInd: Number.isFinite(orderInd) ? orderInd : undefined,
  };
}

function isVisibleApplicationMenuRecord(item: Record<string, unknown>): boolean {
  const isInToolbar = item.isInToolbar;
  return (
    (isInToolbar === true ||
      (typeof isInToolbar === 'string' && isInToolbar.trim().toUpperCase() === 'T')) &&
    item.moduleType === 'O'
  );
}

function compareApplicationMenuTreeNodeOrder(
  left: ApplicationMenuTreeNode,
  right: ApplicationMenuTreeNode,
): number {
  return (
    compareApplicationMenuModuleOrder(left.moduleInfo, right.moduleInfo) ||
    left.sourceOrder - right.sourceOrder
  );
}

function buildApplicationMenuTree(value: unknown): ApplicationMenuTreeNode[] {
  let sourceOrder = 0;

  const visit = (currentValue: unknown): ApplicationMenuTreeNode[] => {
    const visibleNodes: ApplicationMenuTreeNode[] = [];
    for (const item of extractApplicationMenuRecords(currentValue)) {
      const currentSourceOrder = sourceOrder;
      sourceOrder += 1;
      const moduleInfo = normalizeApplicationMenuModule(item);
      // Hidden menus suppress descendants; non-menu containers may still be flattened.
      if (item.moduleType === 'O' && !isVisibleApplicationMenuRecord(item)) {
        continue;
      }
      const children = visit(item.children);

      if (!moduleInfo.moduleId || !isVisibleApplicationMenuRecord(item)) {
        visibleNodes.push(...children);
        continue;
      }

      visibleNodes.push({ moduleInfo, children, sourceOrder: currentSourceOrder });
    }
    return visibleNodes.sort(compareApplicationMenuTreeNodeOrder);
  };

  return visit(value);
}

function flattenApplicationMenuTree(
  nodes: ApplicationMenuTreeNode[],
  applicationId: string,
): ApplicationMenuModule[] {
  return nodes.flatMap((node) => {
    const moduleInfo = { ...node.moduleInfo, preModuleId: applicationId };
    return [moduleInfo, ...flattenApplicationMenuTree(node.children, moduleInfo.moduleId)];
  });
}

export async function loadApplicationMenuModules(
  applicationId: string,
): Promise<ApplicationMenuModule[]> {
  const data = await client.request<unknown>(
    `/app/runtime/${encodeURIComponent(applicationId)}/menus`,
  );
  return flattenApplicationMenuTree(buildApplicationMenuTree(data), applicationId);
}

export function getApplicationMenuModuleKey(moduleInfo: ApplicationMenuModule): string {
  return moduleInfo.pageCode ? `page-${moduleInfo.pageCode}` : `module-${moduleInfo.moduleId}`;
}

export function groupApplicationMenuModulesByParent(
  modules: ApplicationMenuModule[],
  applicationId?: string | undefined,
): Map<string, ApplicationMenuModule[]> {
  const childrenByParent = new Map<string, ApplicationMenuModule[]>();
  for (const moduleInfo of modules) {
    const parentId = moduleInfo.preModuleId || applicationId || '';
    childrenByParent.set(parentId, [...(childrenByParent.get(parentId) ?? []), moduleInfo]);
  }
  return childrenByParent;
}

export function getApplicationRootMenuModules(
  modules: ApplicationMenuModule[],
  applicationId?: string | undefined,
  childrenByParent = groupApplicationMenuModulesByParent(modules, applicationId),
): ApplicationMenuModule[] {
  return childrenByParent.get(applicationId || '') ?? modules.filter((item) => !item.preModuleId);
}

export function findFirstApplicationMenuPageId(
  modules: ApplicationMenuModule[],
  applicationId?: string | undefined,
): string | undefined {
  const childrenByParent = groupApplicationMenuModulesByParent(modules, applicationId);

  const visit = (moduleInfo: ApplicationMenuModule): string | undefined => {
    if (moduleInfo.pageCode) {
      return moduleInfo.pageCode;
    }
    for (const child of childrenByParent.get(moduleInfo.moduleId) ?? []) {
      const pageId = visit(child);
      if (pageId) {
        return pageId;
      }
    }
    return undefined;
  };

  for (const moduleInfo of getApplicationRootMenuModules(
    modules,
    applicationId,
    childrenByParent,
  )) {
    const pageId = visit(moduleInfo);
    if (pageId) {
      return pageId;
    }
  }
  return undefined;
}

export function findApplicationMenuOpenKeysByPageId(
  modules: ApplicationMenuModule[],
  pageId: string | undefined,
): string[] {
  if (!pageId) {
    return [];
  }
  const currentModule = modules.find((moduleInfo) => moduleInfo.pageCode === pageId);
  if (!currentModule) {
    return [];
  }

  const moduleById = new Map(modules.map((moduleInfo) => [moduleInfo.moduleId, moduleInfo]));
  const openKeys: string[] = [];
  let parentId = currentModule.preModuleId;

  while (parentId) {
    const parentModule = moduleById.get(parentId);
    if (!parentModule) {
      break;
    }
    openKeys.unshift(getApplicationMenuModuleKey(parentModule));
    parentId = parentModule.preModuleId;
  }

  return openKeys;
}
