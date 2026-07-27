import { LocodeBackendClient, LocodeBackendError } from './client.js';
import type {
  LocodeApplicationInfo,
  LocodeMenuCommitResult,
  LocodeMenuItem,
  LocodeMenuOperation,
  LocodeMenuOperationIssue,
  LocodeMenuOperationPreview,
  LocodeMenuStageResult,
  LocodeMenuTreeResult,
  LocodeMenuValidationResult,
} from './types.js';
import { createId, firstNumber, firstString, isRecord, normalizeString } from './utils.js';
import { createStageRecord, type StageRepository } from './stageRepository.js';

const MENU_PERMISSION_API_SUFFIX = 'show';
const DEFAULT_MENU_ICON = 'icon-menu';
const MAX_OPT_API_ID_LENGTH = 32;

interface LocodeMenuServiceOptions {
  applicationId: string;
  client: LocodeBackendClient;
  stageRepository: StageRepository;
  authContextHash: string;
}

interface StagedMenuOperations {
  operations: LocodeMenuOperation[];
  preview: LocodeMenuOperationPreview[];
}

type EditableMenuItem = Omit<LocodeMenuItem, 'children'>;

interface MenuPlan extends LocodeMenuStageResult {
  application: LocodeApplicationInfo;
  currentMenus: LocodeMenuItem[];
  nextMenus: LocodeMenuItem[];
}

interface MenuResourcePreview {
  pageIds: string[];
  apiIds: string[];
}

export class LocodeMenuService {
  constructor(private readonly options: LocodeMenuServiceOptions) {}

  async listMenus(): Promise<LocodeMenuTreeResult> {
    const [application, menus] = await Promise.all([this.getApplicationInfo(), this.fetchMenus()]);
    return { application, menus };
  }

  async validateOperations(operations: LocodeMenuOperation[]): Promise<LocodeMenuValidationResult> {
    const plan = await this.buildMenuPlan(operations, { includeCascade: false });
    return { ok: plan.ok, issues: plan.issues };
  }

  async stageOperations(operations: LocodeMenuOperation[]): Promise<LocodeMenuStageResult> {
    const plan = await this.buildMenuPlan(operations, { includeCascade: true });
    if (!plan.ok) {
      return { ok: false, issues: plan.issues, preview: plan.preview };
    }
    const stageId = createId('locode-menu-stage');
    await this.options.stageRepository.put(
      createStageRecord({
        id: stageId,
        kind: 'menu',
        applicationId: this.options.applicationId,
        authContextHash: this.options.authContextHash,
        payload: {
          operations: cloneOperations(operations),
          preview: plan.preview,
        },
        stepIds: ['menu-plan'],
      }),
    );
    return { ok: true, issues: [], stageId, preview: plan.preview };
  }

  async commitStage(stageId: string): Promise<LocodeMenuCommitResult> {
    return await this.options.stageRepository.withLease(stageId, async () => {
      const stage = await this.options.stageRepository.get<
        StagedMenuOperations,
        LocodeMenuCommitResult
      >(stageId);
      if (!stage || stage.kind !== 'menu' || stage.applicationId !== this.options.applicationId) {
        throw new Error(`Unknown or expired Locode menu stage: ${stageId}`);
      }
      if (stage.authContextHash !== this.options.authContextHash) {
        throw new Error(`Unknown or expired Locode menu stage: ${stageId}`);
      }
      if (stage.state === 'completed' && stage.result) {
        return { ...stage.result, replayed: true };
      }
      const staged = stage.payload;
      stage.state = 'running';
      stage.error = undefined;
      stage.updatedAt = new Date().toISOString();
      await this.options.stageRepository.update(stage);

      try {
        const plan = await this.buildMenuPlan(staged.operations, { includeCascade: true });
        if (!plan.ok) {
          throw new Error(
            `Locode menu stage is no longer valid: ${plan.issues
              .map((issue) => issue.message)
              .join('; ')}`,
          );
        }

        await this.commitMenuPlan(plan);
        const result: LocodeMenuCommitResult = {
          stageId,
          committed: plan.preview,
          status: 'completed',
          replayed: false,
          expiresAt: stage.expiresAt,
        };
        stage.steps[0] = {
          id: 'menu-plan',
          state: 'completed',
          result: plan.preview,
          completedAt: new Date().toISOString(),
        };
        stage.state = 'completed';
        stage.result = result;
        stage.updatedAt = new Date().toISOString();
        await this.options.stageRepository.update(stage);
        return result;
      } catch (error) {
        stage.state = 'failed';
        stage.error = error instanceof Error ? error.message : String(error);
        stage.updatedAt = new Date().toISOString();
        await this.options.stageRepository.update(stage);
        throw error;
      }
    });
  }

  private async buildMenuPlan(
    operations: LocodeMenuOperation[],
    options: { includeCascade: boolean },
  ): Promise<MenuPlan> {
    const issues = validateMenuOperationShapes(operations);
    const [application, currentMenus] = await Promise.all([
      this.getApplicationInfo(),
      this.fetchMenus(),
    ]);
    const initialFlat = flattenMenuTree(currentMenus);
    const applied = applyMenuOperations(
      initialFlat,
      operations,
      this.options.applicationId,
      issues,
    );
    const preview = options.includeCascade
      ? await this.enrichCascadePreview(applied.preview)
      : applied.preview;
    return {
      ok: !issues.some((issue) => issue.severity === 'error'),
      issues,
      preview,
      application,
      currentMenus,
      nextMenus: flatItemsToTree(applied.nextFlat, this.options.applicationId),
    };
  }

  private async commitMenuPlan(plan: MenuPlan): Promise<void> {
    const currentById = flatItemMap(flattenMenuTree(plan.currentMenus));
    const nextById = flatItemMap(flattenMenuTree(plan.nextMenus));

    const deletedItems = [...currentById.values()]
      .filter((item) => !nextById.has(item.moduleId))
      .sort((left, right) => depthOf(left, currentById) - depthOf(right, currentById));
    const createdItems = [...nextById.values()]
      .filter((item) => !currentById.has(item.moduleId))
      .sort((left, right) => depthOf(left, nextById) - depthOf(right, nextById));
    const changedItems = [...nextById.values()]
      .filter((item) => {
        const previous = currentById.get(item.moduleId);
        return previous ? isMenuModuleChanged(previous, item) : false;
      })
      .sort((left, right) => depthOf(left, nextById) - depthOf(right, nextById));

    if (deletedItems.length > 0) {
      for (const item of deletedItems) {
        await this.cleanupMenuPermissionRolePowers(item.moduleId, plan.application.topUnit);
      }
      await this.recycleMenuPhysicalResources(deletedItems, plan.application.topUnit);
      for (const item of deletedItems) {
        await this.recycleHiddenMenuPermissionApi(item.moduleId);
      }
      for (const item of [...deletedItems].reverse()) {
        await this.deleteBackendMenuModule(item.moduleId);
      }
    }

    for (const item of createdItems) {
      await this.writeBackendMenuModule('POST', item, plan.application);
      await this.ensureHiddenMenuPermissionApi(item, plan.application);
    }

    for (const item of changedItems) {
      await this.writeBackendMenuModule('PUT', item, plan.application);
      const previous = currentById.get(item.moduleId);
      if (
        !previous ||
        previous.moduleName !== item.moduleName ||
        previous.pageCode !== item.pageCode
      ) {
        await this.ensureHiddenMenuPermissionApi(item, plan.application);
      }
    }
  }

  private async getApplicationInfo(): Promise<LocodeApplicationInfo> {
    const payload = await this.options.client.request<unknown>(
      `/app/info/${encodeURIComponent(this.options.applicationId)}`,
    );
    const raw = isRecord(payload) ? payload : {};
    return {
      ...(firstString(raw, ['applicationId'])
        ? { applicationId: firstString(raw, ['applicationId']) }
        : {}),
      ...(firstString(raw, ['appName']) ? { appName: firstString(raw, ['appName']) } : {}),
      ...(firstString(raw, ['topUnit']) ? { topUnit: firstString(raw, ['topUnit']) } : {}),
      ...(firstString(raw, ['tenantName', 'topUnitName', 'unitName'])
        ? { tenantName: firstString(raw, ['tenantName', 'topUnitName', 'unitName']) }
        : {}),
      raw,
    };
  }

  private async fetchMenus(): Promise<LocodeMenuItem[]> {
    const payload = await this.options.client.request<unknown>(
      `/app/module/list/${encodeURIComponent(this.options.applicationId)}`,
      { query: { onlyMenu: true } },
    );
    return moduleInfosToMenuTree(payload, this.options.applicationId);
  }

  private async enrichCascadePreview(
    preview: LocodeMenuOperationPreview[],
  ): Promise<LocodeMenuOperationPreview[]> {
    const enriched: LocodeMenuOperationPreview[] = [];
    for (const item of preview) {
      if (item.action !== 'delete' || !item.cascade?.menuIds.length) {
        enriched.push(item);
        continue;
      }
      const resources = await this.previewMenuResources(item.cascade.menuIds);
      enriched.push({
        ...item,
        cascade: {
          menuIds: item.cascade.menuIds,
          pageIds: resources.pageIds,
          apiIds: resources.apiIds,
          hiddenApiIds: item.cascade.hiddenApiIds,
        },
      });
    }
    return enriched;
  }

  private async previewMenuResources(moduleIds: string[]): Promise<MenuResourcePreview> {
    const hiddenApiIds = new Set(moduleIds.map((moduleId) => getMenuPermissionApiId(moduleId)));
    const pageIds = new Set<string>();
    const apiIds = new Set<string>();
    for (const moduleId of moduleIds) {
      for (const pageId of await this.loadPageDraftIdsByModule(moduleId)) pageIds.add(pageId);
      for (const optApiId of await this.loadApiDraftIdsByModule(moduleId)) {
        if (!hiddenApiIds.has(optApiId)) apiIds.add(optApiId);
      }
    }
    return { pageIds: [...pageIds], apiIds: [...apiIds] };
  }

  private async writeBackendMenuModule(
    method: 'POST' | 'PUT',
    item: EditableMenuItem,
    application: LocodeApplicationInfo,
  ): Promise<void> {
    await this.options.client.request('/app/module', {
      method,
      body: buildBackendModuleBody(item, this.options.applicationId, application),
    });
  }

  private async deleteBackendMenuModule(moduleId: string): Promise<void> {
    await this.options.client.request(`/app/module/${encodeURIComponent(moduleId)}`, {
      method: 'DELETE',
    });
  }

  private async ensureHiddenMenuPermissionApi(
    item: EditableMenuItem,
    application: LocodeApplicationInfo,
  ): Promise<void> {
    const optApiId = getMenuPermissionApiId(item.moduleId);
    const existingDraft = await this.findHiddenMenuPermissionApiDraft(item.moduleId).catch(
      (error) => {
        if (isMissingResourceError(error)) return undefined;
        throw error;
      },
    );
    const method = existingDraft ? 'PUT' : 'POST';
    if (!existingDraft && !normalizeString(application.topUnit)) {
      throw new Error('当前环境缺少租户 topUnit，无法创建菜单隐藏权限接口。');
    }
    const body = buildHiddenMenuPermissionApiBody(
      item,
      this.options.applicationId,
      application,
      existingDraft,
    );
    try {
      await this.options.client.request('/dde/info/draft', { method, body });
    } catch (error) {
      if (!existingDraft && isDuplicateResourceError(error)) {
        await this.options.client.request('/dde/info/draft', { method: 'PUT', body });
      } else {
        throw error;
      }
    }
    await this.options.client.request(`/dde/info/publish/${encodeURIComponent(optApiId)}`, {
      method: 'POST',
    });
  }

  private async findHiddenMenuPermissionApiDraft(moduleId: string): Promise<unknown | undefined> {
    const payload = await this.options.client.request<unknown>(
      `/dde/info/draft/module/${encodeURIComponent(moduleId)}`,
    );
    const optApiId = getMenuPermissionApiId(moduleId);
    return extractBackendList(payload).find(
      (item) => isRecord(item) && firstString(item, ['optApiId', 'id']) === optApiId,
    );
  }

  private async hasHiddenMenuPermissionApiDraft(moduleId: string): Promise<boolean> {
    try {
      return Boolean(await this.findHiddenMenuPermissionApiDraft(moduleId));
    } catch (error) {
      if (isMissingResourceError(error)) return false;
      throw error;
    }
  }

  private async cleanupMenuPermissionRolePowers(
    moduleId: string,
    topUnit: string | undefined,
  ): Promise<void> {
    if (!(await this.hasHiddenMenuPermissionApiDraft(moduleId))) return;
    await this.cleanupRolePowersForApi(getMenuPermissionApiId(moduleId), topUnit);
  }

  private async cleanupRolePowersForApi(
    optApiId: string,
    topUnit: string | undefined,
  ): Promise<void> {
    for (const power of await this.loadRolePowersByApiId(optApiId)) {
      await this.options.client.request(
        `/sys/power/rolePower/${encodeURIComponent(power.roleCode)}/${encodeURIComponent(optApiId)}`,
        {
          method: 'DELETE',
          query: topUnit || power.topUnit ? { topUnit: topUnit ?? power.topUnit } : undefined,
        },
      );
    }
  }

  private async loadRolePowersByApiId(
    optApiId: string,
  ): Promise<Array<{ roleCode: string; topUnit?: string }>> {
    try {
      const payload = await this.options.client.request<unknown>(
        `/sys/power/rolePower/api/${encodeURIComponent(optApiId)}`,
      );
      return extractBackendList(payload).flatMap((item) => {
        if (!isRecord(item)) return [];
        const roleCode = firstString(item, ['roleCode', 'code', 'id']);
        if (!roleCode) return [];
        const topUnit = firstString(item, ['topUnit']);
        return [{ roleCode, ...(topUnit ? { topUnit } : {}) }];
      });
    } catch (error) {
      if (isMissingResourceError(error)) return [];
      throw error;
    }
  }

  private async recycleMenuPhysicalResources(
    items: EditableMenuItem[],
    topUnit: string | undefined,
  ): Promise<void> {
    const moduleIds = items.map((item) => item.moduleId);
    const resources = await this.previewMenuResources(moduleIds);
    for (const optApiId of resources.apiIds) {
      await this.cleanupRolePowersForApi(optApiId, topUnit);
      await this.recycleApiDraft(optApiId);
    }
    for (const pageId of resources.pageIds) {
      await this.recyclePageDraft(pageId);
    }
  }

  private async recycleHiddenMenuPermissionApi(moduleId: string): Promise<void> {
    if (!(await this.hasHiddenMenuPermissionApiDraft(moduleId))) return;
    await this.recycleApiDraft(getMenuPermissionApiId(moduleId));
  }

  private async recycleApiDraft(optApiId: string): Promise<void> {
    try {
      await this.options.client.request(`/dde/info/recycle/${encodeURIComponent(optApiId)}`, {
        method: 'POST',
      });
    } catch (error) {
      if (!isMissingResourceError(error)) throw error;
    }
  }

  private async recyclePageDraft(pageId: string): Promise<void> {
    try {
      await this.options.client.request(`/page/info/recycle/${encodeURIComponent(pageId)}`, {
        method: 'POST',
      });
    } catch (error) {
      if (!isMissingResourceError(error)) throw error;
    }
  }

  private async loadPageDraftIdsByModule(moduleId: string): Promise<string[]> {
    try {
      return normalizeDraftIds(
        await this.fetchAllRows(`/page/info/draft/module/${encodeURIComponent(moduleId)}`),
        ['pageId', 'id'],
      );
    } catch (error) {
      if (isMissingResourceError(error)) return [];
      throw error;
    }
  }

  private async loadApiDraftIdsByModule(moduleId: string): Promise<string[]> {
    try {
      return normalizeDraftIds(
        await this.fetchAllRows(`/dde/info/draft/module/${encodeURIComponent(moduleId)}`),
        ['optApiId', 'id'],
      );
    } catch (error) {
      if (isMissingResourceError(error)) return [];
      throw error;
    }
  }

  private async fetchAllRows(path: string): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = [];
    for (let pageNo = 1; pageNo <= 20; pageNo += 1) {
      const payload = await this.options.client.request<unknown>(path, {
        query: { pageNo, pageSize: 500 },
      });
      const pageRows = extractBackendList(payload).filter(isRecord);
      rows.push(...pageRows);
      const totalRows = extractTotalRows(payload);
      if (
        (totalRows !== undefined && rows.length >= totalRows) ||
        (totalRows === undefined && pageRows.length < 500)
      ) {
        break;
      }
    }
    return rows;
  }
}

function validateMenuOperationShapes(
  operations: LocodeMenuOperation[],
): LocodeMenuOperationIssue[] {
  const issues: LocodeMenuOperationIssue[] = [];
  operations.forEach((operation, operationIndex) => {
    if (!['create', 'update', 'delete', 'move', 'sort'].includes(operation.action)) {
      issues.push({
        operationIndex,
        severity: 'error',
        message: 'action must be create, update, delete, move, or sort.',
      });
      return;
    }
    if (operation.action !== 'sort' && !normalizeString(operation.moduleId)) {
      issues.push({ operationIndex, severity: 'error', message: 'moduleId is required.' });
    }
    if (operation.action === 'create' && !normalizeString(operation.moduleName)) {
      issues.push({
        operationIndex,
        severity: 'error',
        message: 'moduleName is required for create.',
      });
    }
    if (
      operation.action === 'move' &&
      !Object.prototype.hasOwnProperty.call(operation, 'parentId')
    ) {
      issues.push({
        operationIndex,
        severity: 'error',
        message: 'parentId is required for move; use null for root.',
      });
    }
    if (operation.action === 'sort' && !Array.isArray(operation.orderedModuleIds)) {
      issues.push({
        operationIndex,
        severity: 'error',
        message: 'orderedModuleIds is required for sort.',
      });
    }
    if (
      (operation.action === 'create' || operation.action === 'update') &&
      normalizeString(operation.moduleId) &&
      getMenuPermissionApiId(normalizeString(operation.moduleId) ?? '').length >
        MAX_OPT_API_ID_LENGTH
    ) {
      issues.push({
        operationIndex,
        severity: 'error',
        message: `moduleId + '${MENU_PERMISSION_API_SUFFIX}' must be ${MAX_OPT_API_ID_LENGTH} characters or shorter.`,
      });
    }
  });
  if (operations.length === 0) {
    issues.push({
      operationIndex: 0,
      severity: 'error',
      message: 'operations must contain at least one menu operation.',
    });
  }
  return issues;
}

function applyMenuOperations(
  initialFlat: EditableMenuItem[],
  operations: LocodeMenuOperation[],
  applicationId: string,
  issues: LocodeMenuOperationIssue[],
): { nextFlat: EditableMenuItem[]; preview: LocodeMenuOperationPreview[] } {
  const map = flatItemMap(initialFlat);
  const preview: LocodeMenuOperationPreview[] = [];

  operations.forEach((operation, operationIndex) => {
    if (
      issues.some((issue) => issue.operationIndex === operationIndex && issue.severity === 'error')
    ) {
      return;
    }
    const moduleId = normalizeString(operation.moduleId);
    if (operation.action === 'create') {
      if (!moduleId) return;
      if (map.has(moduleId)) {
        issues.push({
          operationIndex,
          severity: 'error',
          message: `moduleId already exists: ${moduleId}.`,
        });
        return;
      }
      const parentId = normalizeOperationParentId(operation.parentId);
      if (parentId && !map.has(parentId)) {
        issues.push({
          operationIndex,
          severity: 'error',
          message: `parentId does not exist: ${parentId}.`,
        });
        return;
      }
      const moduleName = normalizeString(operation.moduleName) ?? moduleId;
      const item: EditableMenuItem = {
        moduleId,
        applicationId,
        moduleName,
        parentId,
        ...(normalizeString(operation.pageCode)
          ? { pageCode: normalizeString(operation.pageCode) }
          : {}),
        iconUri: normalizeString(operation.iconUri) ?? DEFAULT_MENU_ICON,
        orderInd: 1,
        visible: operation.visible ?? true,
        raw: {},
      };
      map.set(moduleId, item);
      insertSiblingAt(
        map,
        moduleId,
        parentId,
        orderIndToIndex(operation.orderInd, siblingsOf(map, parentId).length - 1),
      );
      preview.push(menuPreview(operationIndex, 'create', map.get(moduleId)));
      return;
    }

    if (operation.action === 'sort') {
      const parentId = normalizeOperationParentId(operation.parentId);
      const orderedModuleIds = operation.orderedModuleIds ?? [];
      const siblings = siblingsOf(map, parentId).map((item) => item.moduleId);
      const diff = diffSiblingOrder(siblings, orderedModuleIds);
      if (diff) {
        issues.push({ operationIndex, severity: 'error', message: diff });
        return;
      }
      orderedModuleIds.forEach((id, index) => {
        const item = map.get(id);
        if (item) item.orderInd = index + 1;
      });
      preview.push({
        operationIndex,
        action: 'sort',
        parentId,
        cascade: { menuIds: orderedModuleIds, pageIds: [], apiIds: [], hiddenApiIds: [] },
      });
      return;
    }

    if (!moduleId) return;
    const existing = map.get(moduleId);
    if (!existing) {
      issues.push({
        operationIndex,
        severity: 'error',
        message: `moduleId does not exist: ${moduleId}.`,
      });
      return;
    }

    if (operation.action === 'delete') {
      const removedIds = collectDescendantIds(moduleId, map);
      for (const id of removedIds) map.delete(id);
      normalizeAllSiblingOrders(map);
      preview.push({
        operationIndex,
        action: 'delete',
        moduleId,
        moduleName: existing.moduleName,
        parentId: existing.parentId,
        orderInd: existing.orderInd,
        pageCode: existing.pageCode,
        cascade: {
          menuIds: removedIds,
          pageIds: [],
          apiIds: [],
          hiddenApiIds: removedIds.map(getMenuPermissionApiId),
        },
      });
      return;
    }

    const parentId =
      operation.action === 'move' || Object.prototype.hasOwnProperty.call(operation, 'parentId')
        ? normalizeOperationParentId(operation.parentId)
        : existing.parentId;
    if (parentId && !map.has(parentId)) {
      issues.push({
        operationIndex,
        severity: 'error',
        message: `parentId does not exist: ${parentId}.`,
      });
      return;
    }
    if (parentId && collectDescendantIds(moduleId, map).includes(parentId)) {
      issues.push({
        operationIndex,
        severity: 'error',
        message: 'A menu cannot be moved under itself or its descendants.',
      });
      return;
    }

    if (operation.action === 'update') {
      const moduleName = normalizeString(operation.moduleName);
      if (moduleName) existing.moduleName = moduleName;
      if (Object.prototype.hasOwnProperty.call(operation, 'pageCode')) {
        const pageCode = normalizeString(operation.pageCode);
        if (pageCode) existing.pageCode = pageCode;
        else delete existing.pageCode;
      }
      if (Object.prototype.hasOwnProperty.call(operation, 'iconUri')) {
        existing.iconUri = normalizeString(operation.iconUri) ?? DEFAULT_MENU_ICON;
      }
      if (typeof operation.visible === 'boolean') existing.visible = operation.visible;
    }

    const currentParentId = existing.parentId;
    existing.parentId = parentId;
    const siblingCount = siblingsOf(map, parentId).filter(
      (item) => item.moduleId !== moduleId,
    ).length;
    if (operation.action === 'move') {
      insertSiblingAt(map, moduleId, parentId, clampIndex(operation.index, siblingCount));
    } else if (operation.orderInd !== undefined || currentParentId !== parentId) {
      insertSiblingAt(map, moduleId, parentId, orderIndToIndex(operation.orderInd, siblingCount));
    } else {
      normalizeAllSiblingOrders(map);
    }
    preview.push(menuPreview(operationIndex, operation.action, map.get(moduleId)));
  });

  normalizeAllSiblingOrders(map);
  return { nextFlat: [...map.values()], preview };
}

function moduleInfosToMenuTree(value: unknown, applicationId: string): LocodeMenuItem[] {
  const records = collectBackendModuleRecords(value);
  const items = records
    .map(({ record, fallbackParentId }, index) =>
      normalizeBackendModuleRecord(record, index, applicationId, fallbackParentId),
    )
    .filter((item): item is EditableMenuItem => Boolean(item));
  return flatItemsToTree(items, applicationId);
}

function collectBackendModuleRecords(
  value: unknown,
  fallbackParentId: string | null = null,
): Array<{ record: Record<string, unknown>; fallbackParentId: string | null }> {
  return extractBackendList(value).flatMap((item) => {
    if (!isRecord(item)) return [];
    const moduleId = firstString(item, ['moduleId', 'id']);
    const children = collectBackendModuleRecords(item.children, moduleId ?? fallbackParentId);
    return [{ record: item, fallbackParentId }, ...children];
  });
}

function normalizeBackendModuleRecord(
  record: Record<string, unknown>,
  index: number,
  applicationId: string,
  fallbackParentId: string | null,
): EditableMenuItem | null {
  const moduleId = firstString(record, ['moduleId', 'id']);
  const moduleName = firstString(record, ['moduleName', 'name']);
  if (!moduleId || !moduleName) return null;
  const rawParentId =
    firstString(record, ['preModuleId', 'parentId']) ?? fallbackParentId ?? undefined;
  const parentId = rawParentId && rawParentId !== applicationId ? rawParentId : null;
  const pageCode = firstString(record, ['pageCode', 'component']);
  return {
    moduleId,
    applicationId,
    moduleName,
    parentId,
    ...(pageCode ? { pageCode } : {}),
    iconUri: firstString(record, ['iconUri', 'icon']) ?? DEFAULT_MENU_ICON,
    orderInd: firstNumber(record, ['orderInd', 'order']) ?? index + 1,
    visible: readToolbarVisible(record),
    raw: record,
  };
}

function flatItemsToTree(items: EditableMenuItem[], applicationId: string): LocodeMenuItem[] {
  const itemById = new Map<string, LocodeMenuItem>();
  for (const item of items) {
    itemById.set(item.moduleId, { ...item, children: [] });
  }
  const roots: LocodeMenuItem[] = [];
  for (const item of itemById.values()) {
    if (item.parentId && itemById.has(item.parentId)) {
      itemById.get(item.parentId)?.children?.push(item);
    } else {
      item.parentId = null;
      if (item.raw.preModuleId === applicationId) item.parentId = null;
      roots.push(item);
    }
  }
  return sortMenuTree(roots);
}

function sortMenuTree(items: LocodeMenuItem[]): LocodeMenuItem[] {
  return [...items]
    .sort((left, right) => {
      if (left.orderInd !== right.orderInd) return left.orderInd - right.orderInd;
      return left.moduleName.localeCompare(right.moduleName);
    })
    .map((item) => {
      const children = sortMenuTree(item.children ?? []);
      return {
        ...item,
        ...(children.length ? { children } : {}),
      };
    });
}

function flattenMenuTree(items: LocodeMenuItem[]): EditableMenuItem[] {
  return items.flatMap((item) => {
    const { children, ...rest } = item;
    return [rest, ...flattenMenuTree(children ?? [])];
  });
}

function flatItemMap(items: EditableMenuItem[]): Map<string, EditableMenuItem> {
  return new Map(items.map((item) => [item.moduleId, { ...item }]));
}

function siblingsOf(
  map: Map<string, EditableMenuItem>,
  parentId: string | null,
): EditableMenuItem[] {
  return [...map.values()]
    .filter((item) => item.parentId === parentId)
    .sort((left, right) => {
      if (left.orderInd !== right.orderInd) return left.orderInd - right.orderInd;
      return left.moduleName.localeCompare(right.moduleName);
    });
}

function insertSiblingAt(
  map: Map<string, EditableMenuItem>,
  moduleId: string,
  parentId: string | null,
  index: number,
): void {
  const item = map.get(moduleId);
  if (!item) return;
  item.parentId = parentId;
  const siblings = siblingsOf(map, parentId).filter((sibling) => sibling.moduleId !== moduleId);
  const nextIndex = clampIndex(index, siblings.length);
  siblings.splice(nextIndex, 0, item);
  siblings.forEach((sibling, siblingIndex) => {
    sibling.orderInd = siblingIndex + 1;
  });
}

function normalizeAllSiblingOrders(map: Map<string, EditableMenuItem>): void {
  const parentIds = new Set([...map.values()].map((item) => item.parentId));
  for (const parentId of parentIds) {
    siblingsOf(map, parentId).forEach((item, index) => {
      item.orderInd = index + 1;
    });
  }
}

function collectDescendantIds(moduleId: string, map: Map<string, EditableMenuItem>): string[] {
  const ids = [moduleId];
  for (const item of siblingsOf(map, moduleId)) {
    ids.push(...collectDescendantIds(item.moduleId, map));
  }
  return ids;
}

function depthOf(item: EditableMenuItem, map: Map<string, EditableMenuItem>): number {
  let depth = 0;
  const seen = new Set<string>();
  let parentId = item.parentId;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = map.get(parentId);
    if (!parent) break;
    depth += 1;
    parentId = parent.parentId;
  }
  return depth;
}

function isMenuModuleChanged(previous: EditableMenuItem, next: EditableMenuItem): boolean {
  return (
    previous.parentId !== next.parentId ||
    previous.orderInd !== next.orderInd ||
    previous.moduleName !== next.moduleName ||
    previous.pageCode !== next.pageCode ||
    previous.iconUri !== next.iconUri ||
    previous.visible !== next.visible
  );
}

function menuPreview(
  operationIndex: number,
  action: LocodeMenuOperationPreview['action'],
  item: EditableMenuItem | undefined,
): LocodeMenuOperationPreview {
  return {
    operationIndex,
    action,
    ...(item
      ? {
          moduleId: item.moduleId,
          moduleName: item.moduleName,
          parentId: item.parentId,
          orderInd: item.orderInd,
          ...(item.pageCode ? { pageCode: item.pageCode } : {}),
        }
      : {}),
  };
}

function buildBackendModuleBody(
  item: EditableMenuItem,
  applicationId: string,
  application: LocodeApplicationInfo,
): Record<string, unknown> {
  const pageCode = normalizeString(item.pageCode);
  return {
    moduleId: item.moduleId,
    applicationId,
    preModuleId: item.parentId ?? applicationId,
    moduleName: item.moduleName,
    moduleType: 'O',
    orderInd: item.orderInd,
    iconUri: item.iconUri ?? DEFAULT_MENU_ICON,
    isInToolbar: item.visible ? 'T' : 'F',
    ...(pageCode ? { pageCode } : {}),
    ...(application.topUnit ? { topUnit: application.topUnit } : {}),
  };
}

function buildHiddenMenuPermissionApiBody(
  item: EditableMenuItem,
  applicationId: string,
  application: LocodeApplicationInfo,
  existingDraft?: unknown,
): Record<string, unknown> {
  const existingRecord = isRecord(existingDraft) ? existingDraft : {};
  const now = new Date().toISOString();
  return {
    ...existingRecord,
    optApiId: getMenuPermissionApiId(item.moduleId),
    optName: `${item.moduleName}菜单权限`,
    applicationId,
    moduleId: item.moduleId,
    routeUrl: buildHiddenMenuPermissionRouteUrl(item.moduleId, item.pageCode ?? ''),
    taskType: 'G',
    logLevel: 3,
    asyncRun: false,
    apiTag: 'menu-permission',
    optDesc: '菜单可见范围权限占位接口',
    dataOptDescJson: {
      kind: 'menu-permission',
      moduleId: item.moduleId,
      menuName: item.moduleName,
    },
    schemaProps: {
      menuPermission: true,
      moduleId: item.moduleId,
    },
    extProps: {
      hidden: true,
      source: 'permission-menu',
      moduleId: item.moduleId,
      params: [],
    },
    ...(application.topUnit ? { topUnit: application.topUnit } : {}),
    createTime: firstString(existingRecord, ['createTime']) ?? now,
    lastUpdateTime: now,
  };
}

function getMenuPermissionApiId(moduleId: string): string {
  return `${moduleId}${MENU_PERMISSION_API_SUFFIX}`;
}

function buildHiddenMenuPermissionRouteUrl(moduleId: string, pageCode: string): string {
  const normalizedPageCode = pageCode.trim();
  const routeTarget = encodeURIComponent(normalizedPageCode || moduleId);
  return normalizedPageCode
    ? `/__menu_permission/page/${routeTarget}`
    : `/__menu_permission/menu/${routeTarget}`;
}

function extractBackendList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return [];
  for (const key of ['data', 'list', 'objList', 'rows', 'records']) {
    const nested = value[key];
    if (Array.isArray(nested)) return nested;
  }
  return [];
}

function normalizeDraftIds(rows: Record<string, unknown>[], keys: string[]): string[] {
  return [
    ...new Set(
      rows.map((row) => firstString(row, keys)).filter((value): value is string => Boolean(value)),
    ),
  ];
}

function extractTotalRows(payload: unknown): number | undefined {
  if (!isRecord(payload)) return undefined;
  const pageDesc = isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
  return (
    firstNumber(payload, ['totalRows', 'total', 'count']) ??
    firstNumber(pageDesc, ['totalRows', 'total', 'count'])
  );
}

function readToolbarVisible(record: Record<string, unknown>, fallback = true): boolean {
  const value = record.isInToolbar ?? record.visible;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string' && value.trim()) {
    const normalized = value.trim().toLowerCase();
    if (['t', 'true', 'y', 'yes', '1', 'enabled', 'active'].includes(normalized)) return true;
    if (['f', 'false', 'n', 'no', '0', 'disabled', 'hidden', 'inactive'].includes(normalized)) {
      return false;
    }
  }
  return fallback;
}

function normalizeOperationParentId(value: unknown): string | null {
  return normalizeString(value) ?? null;
}

function orderIndToIndex(orderInd: number | undefined, siblingCount: number): number {
  return orderInd === undefined ? siblingCount : clampIndex(orderInd - 1, siblingCount);
}

function clampIndex(value: unknown, siblingCount: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return siblingCount;
  return Math.max(0, Math.min(Math.trunc(value), siblingCount));
}

function diffSiblingOrder(currentIds: string[], orderedIds: string[]): string | undefined {
  if (currentIds.length !== orderedIds.length) {
    return 'orderedModuleIds must contain every direct sibling exactly once.';
  }
  const currentSet = new Set(currentIds);
  const orderedSet = new Set(orderedIds);
  if (orderedSet.size !== orderedIds.length)
    return 'orderedModuleIds contains duplicate moduleId values.';
  for (const id of currentIds) {
    if (!orderedSet.has(id)) return `orderedModuleIds is missing sibling: ${id}.`;
  }
  for (const id of orderedIds) {
    if (!currentSet.has(id)) return `orderedModuleIds contains non-sibling menu: ${id}.`;
  }
  return undefined;
}

function isMissingResourceError(error: unknown): boolean {
  if (error instanceof LocodeBackendError && error.status === 404) return true;
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes('404') ||
    message.includes('not found') ||
    message.includes('不存在') ||
    message.includes('object_not_found') ||
    message.includes('gettopunit') ||
    message.includes('nullpointer')
  );
}

function isDuplicateResourceError(error: unknown): boolean {
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return message.includes('duplicate') || message.includes('already') || message.includes('已存在');
}

function cloneOperations(operations: LocodeMenuOperation[]): LocodeMenuOperation[] {
  return operations.map((operation) => ({
    ...operation,
    ...(operation.orderedModuleIds ? { orderedModuleIds: [...operation.orderedModuleIds] } : {}),
  }));
}
