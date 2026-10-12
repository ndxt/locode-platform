import { LocodeBackendClient, LocodeBackendError } from './client.js';
import type {
  LocodeApplicationInfo,
  LocodeMenuCommitResult,
  LocodeMenuItem,
  LocodeMenuOperation,
  LocodeMenuOperationIssue,
  LocodeMenuOperationPreview,
  LocodeMenuStageResult,
  LocodeMenuSnapshot,
  LocodeMenuTreeResult,
  LocodeMenuValidationResult,
} from './types.js';
import { createId, firstString, isRecord, normalizeString } from './utils.js';
import { readExactInteger } from './exactInteger.js';
import { createStageRecord, type StageRepository } from './stageRepository.js';
import { type ProjectGenerationSession } from './projectGeneration.js';

const DEFAULT_MENU_ICON = 'icon-menu';
const MAX_MODULE_ID_LENGTH = 32;

interface LocodeMenuServiceOptions {
  applicationId: string;
  client: LocodeBackendClient;
  stageRepository: StageRepository;
  authContextHash: string;
  projectGeneration: ProjectGenerationSession;
}

interface StagedMenuOperations {
  expectedGeneration: string;
  before: LocodeMenuSnapshot;
  after: Record<string, unknown>[];
  request: MenuBatchRequest;
  operations: LocodeMenuOperation[];
  preview: LocodeMenuOperationPreview[];
}

interface MenuBatchRequest extends Record<string, unknown> {
  expectedFingerprint: string;
  creates: Record<string, unknown>[];
  updates: Record<string, unknown>[];
  deleteModuleIds: string[];
}

type EditableMenuItem = Omit<LocodeMenuItem, 'children'>;

interface MenuPlan extends LocodeMenuStageResult {
  before: LocodeMenuSnapshot;
  currentMenus: LocodeMenuItem[];
  nextMenus: LocodeMenuItem[];
}

export class LocodeMenuService {
  constructor(private readonly options: LocodeMenuServiceOptions) {}

  async listMenus(): Promise<LocodeMenuTreeResult> {
    const application = await this.getApplicationInfo();
    const snapshot = await this.readSnapshot();
    await this.getApplicationInfo();
    return {
      application,
      fingerprint: snapshot.fingerprint,
      menus: moduleInfosToMenuTree(snapshot.modules, this.options.applicationId),
    };
  }

  async validateOperations(operations: LocodeMenuOperation[]): Promise<LocodeMenuValidationResult> {
    const plan = await this.buildMenuPlan(operations);
    return { ok: plan.ok, issues: plan.issues };
  }

  async stageOperations(operations: LocodeMenuOperation[]): Promise<LocodeMenuStageResult> {
    const plan = await this.buildMenuPlan(operations);
    if (!plan.ok) {
      return { ok: false, issues: plan.issues, preview: plan.preview };
    }
    const stageId = createId('locode-menu-stage');
    const { after, request } = prepareMenuBatch(plan, this.options.applicationId);
    if (request.creates.length + request.updates.length + request.deleteModuleIds.length > 100)
      throw new Error('Menu batch exceeds 100 mutations; review a smaller batch.');
    await this.options.stageRepository.put(
      createStageRecord({
        id: stageId,
        kind: 'menu',
        applicationId: this.options.applicationId,
        authContextHash: this.options.authContextHash,
        payload: {
          expectedGeneration: this.options.projectGeneration.require(),
          before: plan.before,
          after,
          request,
          operations: cloneOperations(operations),
          preview: plan.preview,
        },
        stepIds: ['menu-plan'],
      }),
    );
    return {
      ok: true,
      issues: [],
      stageId,
      expectedFingerprint: plan.before.fingerprint,
      preview: plan.preview,
    };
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
      if (stage.state === 'completed' && stage.result?.status === 'completed') {
        return { ...stage.result, replayed: true };
      }
      const staged = stage.payload;
      assertStagedMenuPlan(staged, this.options.applicationId);
      const uncertain = (): LocodeMenuCommitResult => ({
        stageId,
        status: 'uncertain',
        committed: [],
        readbackOnly: true,
        expiresAt: stage.expiresAt,
        recovery: { kind: 'read-before-retry', applicationId: this.options.applicationId },
      });
      const finishReadback = async (): Promise<LocodeMenuCommitResult> => {
        let snapshot: LocodeMenuSnapshot;
        try {
          this.options.projectGeneration.frozen(staged.expectedGeneration);
          await this.getApplicationInfo();
          snapshot = await this.readSnapshot();
          await this.getApplicationInfo();
          this.options.projectGeneration.frozen(staged.expectedGeneration);
          if (!equalMenuModules(snapshot.modules, staged.after)) return uncertain();
        } catch {
          return uncertain();
        }
        const result: LocodeMenuCommitResult = {
          stageId,
          committed: staged.preview,
          status: 'completed',
          snapshot,
          replayed: false,
          expiresAt: stage.expiresAt,
        };
        stage.steps[0] = {
          id: 'menu-plan',
          state: 'completed',
          result: staged.preview,
          completedAt: new Date().toISOString(),
        };
        stage.state = 'completed';
        stage.result = result;
        stage.menuWritePending = undefined;
        stage.updatedAt = new Date().toISOString();
        await this.options.stageRepository.update(stage);
        return result;
      };
      // This flag survives process restart and expiry; only independent reads are then allowed.
      if (stage.menuWritePending === true) {
        if (
          stage.state !== 'running' ||
          !stage.preparedRequest ||
          JSON.stringify(stableValue(stage.preparedRequest)) !==
            JSON.stringify(stableValue(staged.request))
        )
          throw new Error('Menu stage has no exact original pending request.');
        return finishReadback();
      }
      if (stage.state !== 'pending') throw new Error('Menu stage requires a new reviewed plan.');
      if (
        !Number.isFinite(Date.parse(stage.expiresAt)) ||
        Date.parse(stage.expiresAt) <= Date.now()
      )
        throw new Error('Menu stage expired; reread and review a new plan.');
      try {
        this.options.projectGeneration.frozen(staged.expectedGeneration);
        await this.getApplicationInfo();
        const current = await this.readSnapshot();
        await this.getApplicationInfo();
        if (
          current.fingerprint !== staged.before.fingerprint ||
          !equalMenuModules(current.modules, staged.before.modules)
        )
          throw new Error('Menu fingerprint changed; reread and review a new plan.');
        if (equalMenuModules(current.modules, staged.after)) {
          stage.state = 'running';
          stage.menuWritePending = true;
          stage.preparedRequest = structuredClone(staged.request);
          await this.options.stageRepository.update(stage);
          return finishReadback();
        }
      } catch (error) {
        stage.state = 'failed';
        stage.error = error instanceof Error ? error.message : String(error);
        stage.updatedAt = new Date().toISOString();
        await this.options.stageRepository.update(stage);
        throw error;
      }
      stage.state = 'running';
      stage.menuWritePending = true;
      stage.preparedRequest = structuredClone(staged.request);
      stage.updatedAt = new Date().toISOString();
      await this.options.stageRepository.update(stage);
      try {
        await this.options.client.request(this.snapshotPath(), {
          method: 'PUT',
          expectedGeneration: staged.expectedGeneration,
          body: stage.preparedRequest,
        });
      } catch (error) {
        stage.error = error instanceof Error ? error.message : String(error);
        stage.updatedAt = new Date().toISOString();
        if (
          error instanceof LocodeBackendError &&
          (error.failureKind === 'business' || (error.httpStatus >= 400 && error.httpStatus < 500))
        ) {
          stage.state = 'failed';
          stage.menuWritePending = undefined;
          await this.options.stageRepository.update(stage);
          throw error;
        }
        await this.options.stageRepository.update(stage);
      }
      return finishReadback();
    });
  }

  private async buildMenuPlan(operations: LocodeMenuOperation[]): Promise<MenuPlan> {
    const issues = validateMenuOperationShapes(operations);
    await this.getApplicationInfo();
    const before = await this.readSnapshot();
    await this.getApplicationInfo();
    const currentMenus = moduleInfosToMenuTree(before.modules, this.options.applicationId);
    const initialFlat = flattenMenuTree(currentMenus);
    const applied = applyMenuOperations(
      initialFlat,
      operations,
      this.options.applicationId,
      issues,
    );
    return {
      ok: !issues.some((issue) => issue.severity === 'error'),
      issues,
      preview: applied.preview,
      before,
      currentMenus,
      nextMenus: flatItemsToTree(applied.nextFlat),
    };
  }

  private async getApplicationInfo(): Promise<LocodeApplicationInfo> {
    const payload = await this.options.client.request<unknown>(
      `/app/info/${encodeURIComponent(this.options.applicationId)}`,
    );
    if (!isRecord(payload) || payload.applicationId !== this.options.applicationId)
      throw new Error('Menu application identity is missing or mismatched.');
    const raw = payload;
    this.options.projectGeneration.observe(raw.generation);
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

  private snapshotPath(): string {
    return `/app/module/menu/${encodeURIComponent(this.options.applicationId)}`;
  }

  private async readSnapshot(): Promise<LocodeMenuSnapshot> {
    return requireMenuSnapshot(
      await this.options.client.request<unknown>(this.snapshotPath()),
      this.options.applicationId,
    );
  }
}

function validateMenuOperationShapes(
  operations: LocodeMenuOperation[],
): LocodeMenuOperationIssue[] {
  const issues: LocodeMenuOperationIssue[] = [];
  if (operations.length > 100)
    issues.push({
      operationIndex: 0,
      severity: 'error',
      message: 'Supply at most 100 operations.',
    });
  operations.forEach((operation, operationIndex) => {
    const identities = [
      operation.moduleId,
      operation.parentId,
      ...(operation.orderedModuleIds ?? []),
    ];
    if (
      identities.some(
        (value) =>
          value != null &&
          (typeof value !== 'string' ||
            !value ||
            value !== value.trim() ||
            value.length > MAX_MODULE_ID_LENGTH),
      )
    )
      issues.push({
        operationIndex,
        severity: 'error',
        message: 'Menu identities must be exact nonempty strings of at most 32 characters.',
      });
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
      (operation.orderInd !== undefined &&
        (!Number.isSafeInteger(operation.orderInd) || operation.orderInd < 1)) ||
      (operation.index !== undefined &&
        (!Number.isSafeInteger(operation.index) || operation.index < 0))
    )
      issues.push({
        operationIndex,
        severity: 'error',
        message:
          'orderInd must be a positive safe integer; index must be a nonnegative safe integer.',
      });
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
      (normalizeString(operation.moduleId) ?? '').length > MAX_MODULE_ID_LENGTH
    ) {
      issues.push({
        operationIndex,
        severity: 'error',
        message: `moduleId must be ${MAX_MODULE_ID_LENGTH} characters or shorter.`,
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
      if (parentId && !map.has(parentId)) {
        issues.push({
          operationIndex,
          severity: 'error',
          message: `parentId does not exist: ${parentId}.`,
        });
        return;
      }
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
        cascade: { menuIds: orderedModuleIds, pageIds: [], apiIds: [] },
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
      normalizeSiblingOrders(map, existing.parentId);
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
        },
      });
      return;
    }

    const parentId =
      operation.action === 'move' || Object.prototype.hasOwnProperty.call(operation, 'parentId')
        ? normalizeOperationParentId(operation.parentId)
        : existing.parentId;
    if (
      parentId &&
      !map.has(parentId) &&
      (operation.action === 'move' || Object.hasOwn(operation, 'parentId'))
    ) {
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
        existing.pageCode = normalizeString(operation.pageCode) ?? null;
      }
      if (Object.prototype.hasOwnProperty.call(operation, 'iconUri')) {
        existing.iconUri = normalizeString(operation.iconUri) ?? null;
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
    }
    if (currentParentId !== parentId) normalizeSiblingOrders(map, currentParentId);
    preview.push(menuPreview(operationIndex, operation.action, map.get(moduleId)));
  });

  return { nextFlat: [...map.values()], preview };
}

function moduleInfosToMenuTree(
  modules: Record<string, unknown>[],
  applicationId: string,
): LocodeMenuItem[] {
  return flatItemsToTree(modules.map((record) => moduleInfoToItem(record, applicationId)));
}

function moduleInfoToItem(
  record: Record<string, unknown>,
  applicationId: string,
): EditableMenuItem {
  const rawParentId = record.preModuleId as string | null | undefined;
  return {
    moduleId: record.moduleId as string,
    applicationId,
    moduleName: record.moduleName as string,
    parentId: rawParentId && rawParentId !== applicationId ? rawParentId : null,
    pageCode: normalizeString(record.pageCode) ?? null,
    iconUri: (record.iconUri as string | null | undefined) ?? null,
    orderInd: (record.orderInd as string | number | null | undefined) ?? null,
    visible: record.isInToolbar === 'T',
    raw: record,
  };
}

function flatItemsToTree(items: EditableMenuItem[]): LocodeMenuItem[] {
  const itemById = new Map<string, LocodeMenuItem>();
  for (const item of items) {
    itemById.set(item.moduleId, { ...item, children: [] });
  }
  const roots: LocodeMenuItem[] = [];
  for (const item of itemById.values()) {
    if (item.parentId && itemById.has(item.parentId)) {
      itemById.get(item.parentId)?.children?.push(item);
    } else {
      roots.push(item);
    }
  }
  return sortMenuTree(roots);
}

function sortMenuTree(items: LocodeMenuItem[]): LocodeMenuItem[] {
  return [...items]
    .sort((left, right) => {
      const order = compareOrder(left.orderInd, right.orderInd);
      if (order) return order;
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
      const order = compareOrder(left.orderInd, right.orderInd);
      if (order) return order;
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

function normalizeSiblingOrders(map: Map<string, EditableMenuItem>, parentId: string | null): void {
  siblingsOf(map, parentId).forEach((item, index) => {
    item.orderInd = index + 1;
  });
}

function collectDescendantIds(moduleId: string, map: Map<string, EditableMenuItem>): string[] {
  const ids = [moduleId];
  for (const item of siblingsOf(map, moduleId)) {
    ids.push(...collectDescendantIds(item.moduleId, map));
  }
  return ids;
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
          pageCode: item.pageCode ?? null,
        }
      : {}),
  };
}

function buildBackendModuleBody(
  item: EditableMenuItem,
  applicationId: string,
  previous?: EditableMenuItem,
): Record<string, unknown> {
  if (previous) {
    // Keep the entire native row; updates dispatch only the corresponding presence patch below.
    return {
      ...structuredClone(previous.raw),
      ...buildModulePatch(previous, item, applicationId),
    };
  }
  return {
    moduleId: item.moduleId,
    applicationId,
    preModuleId: item.parentId ?? applicationId,
    moduleName: item.moduleName,
    moduleType: 'O',
    orderInd: item.orderInd,
    iconUri: item.iconUri ?? DEFAULT_MENU_ICON,
    isInToolbar: item.visible ? 'T' : 'F',
    pageCode: item.pageCode ?? null,
  };
}

function buildModulePatch(
  before: EditableMenuItem,
  after: EditableMenuItem,
  applicationId: string,
): Record<string, unknown> {
  return {
    moduleId: after.moduleId,
    ...(before.parentId !== after.parentId ? { preModuleId: after.parentId ?? applicationId } : {}),
    ...(before.moduleName !== after.moduleName ? { moduleName: after.moduleName } : {}),
    ...(before.pageCode !== after.pageCode ? { pageCode: after.pageCode ?? null } : {}),
    ...(before.iconUri !== after.iconUri ? { iconUri: after.iconUri ?? null } : {}),
    ...(before.visible !== after.visible ? { isInToolbar: after.visible ? 'T' : 'F' } : {}),
    ...(compareOrder(before.orderInd, after.orderInd) ? { orderInd: after.orderInd } : {}),
  };
}

function prepareMenuBatch(plan: MenuPlan, applicationId: string) {
  const before = flatItemMap(flattenMenuTree(plan.currentMenus));
  const next = flattenMenuTree(plan.nextMenus);
  const nextIds = new Set(next.map((item) => item.moduleId));
  const request: MenuBatchRequest = {
    expectedFingerprint: plan.before.fingerprint,
    creates: [],
    updates: [],
    deleteModuleIds: [...before.keys()].filter((id) => !nextIds.has(id)),
  };
  const after = next.map((item) => {
    const previous = before.get(item.moduleId);
    const row = buildBackendModuleBody(item, applicationId, previous);
    if (!previous) request.creates.push(row);
    else {
      const patch = buildModulePatch(previous, item, applicationId);
      if (Object.keys(patch).length > 1) request.updates.push(patch);
    }
    return row;
  });
  return { after, request };
}

function requireMenuSnapshot(value: unknown, applicationId: string): LocodeMenuSnapshot {
  if (
    !isRecord(value) ||
    value.applicationId !== applicationId ||
    typeof value.fingerprint !== 'string' ||
    !value.fingerprint ||
    value.fingerprint !== value.fingerprint.trim() ||
    !Array.isArray(value.modules)
  )
    throw new Error('Menu snapshot identity or completeness is invalid.');
  const ids = new Set<string>();
  const modules = value.modules.map((row) => {
    if (
      !isRecord(row) ||
      typeof row.moduleId !== 'string' ||
      !row.moduleId ||
      row.moduleId !== row.moduleId.trim() ||
      row.moduleId.length > MAX_MODULE_ID_LENGTH ||
      ids.has(row.moduleId) ||
      row.applicationId !== applicationId ||
      row.moduleType !== 'O' ||
      typeof row.moduleName !== 'string' ||
      !row.moduleName.trim()
    )
      throw new Error(
        'Menu snapshot contains an invalid, foreign, duplicate, or noneditable module.',
      );
    ids.add(row.moduleId);
    for (const field of ['preModuleId', 'pageCode', 'iconUri']) {
      if (row[field] != null && typeof row[field] !== 'string')
        throw new Error(`Menu snapshot ${field} is invalid.`);
    }
    if (row.isInToolbar != null && !['T', 'F'].includes(String(row.isInToolbar)))
      throw new Error('Menu snapshot toolbar value is invalid.');
    if (row.orderInd != null) readExactInteger(row.orderInd, 'long', 'Menu orderInd');
    return structuredClone(row);
  });
  const parentById = new Map(modules.map((row) => [row.moduleId, row.preModuleId]));
  for (const id of ids) {
    const seen = new Set<string>([id]);
    let parent = parentById.get(id);
    while (typeof parent === 'string' && parent !== applicationId && parentById.has(parent)) {
      if (seen.has(parent)) throw new Error('Menu snapshot contains a cycle.');
      seen.add(parent);
      parent = parentById.get(parent);
    }
  }
  return { applicationId, fingerprint: value.fingerprint, modules };
}

function assertStagedMenuPlan(value: StagedMenuOperations, applicationId: string): void {
  if (!isRecord(value) || !isRecord(value.request) || !Array.isArray(value.after))
    throw new Error('Menu stage has no frozen batch; reread and review a new plan.');
  const before = requireMenuSnapshot(value.before, applicationId);
  requireMenuSnapshot(
    { applicationId, fingerprint: before.fingerprint, modules: value.after },
    applicationId,
  );
  if (
    value.request.expectedFingerprint !== before.fingerprint ||
    !Array.isArray(value.request.creates) ||
    !Array.isArray(value.request.updates) ||
    !Array.isArray(value.request.deleteModuleIds) ||
    !Array.isArray(value.operations) ||
    !Array.isArray(value.preview)
  )
    throw new Error('Menu stage frozen batch is invalid.');
}

function compareOrder(
  left: EditableMenuItem['orderInd'],
  right: EditableMenuItem['orderInd'],
): number {
  if (left === right) return 0;
  if (left == null) return -1;
  if (right == null) return 1;
  const a = BigInt(left);
  const b = BigInt(right);
  return a < b ? -1 : a > b ? 1 : 0;
}

const MENU_AUDIT_FIELDS = new Set(['createTime', 'creator', 'lastUpdator', 'lastUpdateTime']);

function equalMenuModules(
  left: Record<string, unknown>[],
  right: Record<string, unknown>[],
): boolean {
  const normalize = (rows: Record<string, unknown>[]) =>
    rows
      .map((row) =>
        stableValue(
          Object.fromEntries(
            Object.entries(row)
              .filter(([key, value]) => !MENU_AUDIT_FIELDS.has(key) && value != null)
              .map(([key, value]) => [key, key === 'orderInd' ? String(value) : value]),
          ),
        ),
      )
      .sort((a, b) =>
        String((a as Record<string, unknown>).moduleId).localeCompare(
          String((b as Record<string, unknown>).moduleId),
        ),
      );
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stableValue(value[key])]),
  );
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

function cloneOperations(operations: LocodeMenuOperation[]): LocodeMenuOperation[] {
  return operations.map((operation) => ({
    ...operation,
    ...(operation.orderedModuleIds ? { orderedModuleIds: [...operation.orderedModuleIds] } : {}),
  }));
}
