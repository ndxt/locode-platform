import { createDisplayError } from '@shenbi/i18n/core';
import { permissionText } from '../../i18n';
/**
 * 数据范围定义（F_OPT_DATA_SCOPE）的后台直连访问：REST 契约对齐
 * document/dde/process/data-scope-power/08-data-scope-config-spec.md 第 2 节。
 * 走 getPluginBackendAccess 直连（与菜单管理视图同一模式），不经过宿主命令。
 */
import {
  getPluginBackendAccess,
  projectWriteHeaders,
  type PluginBackendRequestOptions,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import type { PermissionDataScopeRecord } from '../../types';

async function requestBackend<T>(
  context: PluginContext,
  path: string,
  options?: PluginBackendRequestOptions,
): Promise<T> {
  const backend = getPluginBackendAccess(context);
  const result = backend.request<T>(
    path,
    options?.method && options.method !== 'GET'
      ? {
          ...options,
          headers: {
            ...options.headers,
            ...projectWriteHeaders(backend.captureProjectGeneration()),
          },
        }
      : options,
  );
  if (!result) {
    throw createDisplayError(() =>
      permissionText('backendRequestsAreUnavailableInThisEnvironment'),
    );
  }
  return await result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function unwrapPayload(value: unknown): unknown {
  if (isRecord(value) && Object.prototype.hasOwnProperty.call(value, 'code')) {
    return value.data;
  }
  return value;
}

function extractRows(value: unknown): Record<string, unknown>[] {
  const payload = unwrapPayload(value);
  if (Array.isArray(payload)) {
    return payload.filter(isRecord);
  }
  if (!isRecord(payload)) {
    return [];
  }
  for (const key of ['rows', 'objList', 'list', 'records', 'data']) {
    const rows = payload[key];
    if (Array.isArray(rows)) {
      return rows.filter(isRecord);
    }
  }
  return [];
}

function pickString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number') {
      return String(value);
    }
  }
  return '';
}

function pickNumber(record: Record<string, unknown>, keys: string[], fallback: number): number {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return fallback;
}

/** 后台行数据 → 前端记录（optScopeCode 为空视为无效行丢弃） */
export function normalizeDataScopeRows(value: unknown): PermissionDataScopeRecord[] {
  return extractRows(value)
    .map((row): PermissionDataScopeRecord | undefined => {
      const optScopeCode = pickString(row, ['optScopeCode', 'scopeCode']);
      if (!optScopeCode) {
        return undefined;
      }
      return {
        optScopeCode,
        scopeName: pickString(row, ['scopeName', 'name']) || optScopeCode,
        moduleId: pickString(row, ['moduleId']),
        filterCondition: pickString(row, ['filterCondition']),
        scopeMemo: pickString(row, ['scopeMemo', 'memo']),
      };
    })
    .filter((row): row is PermissionDataScopeRecord => Boolean(row));
}

/** 左侧模块树的简化节点 */
export interface DataScopeModuleNode {
  moduleId: string;
  moduleName: string;
  parentId: string | null;
  order: number;
}

/** 加载应用全部模块（不筛菜单），用于左侧模块树 */
export async function listApplicationModules(
  context: PluginContext,
  applicationId: string,
): Promise<DataScopeModuleNode[]> {
  const value = await requestBackend<unknown>(
    context,
    `/app/module/list/${encodeURIComponent(applicationId)}`,
  );
  return extractRows(value)
    .map((row): DataScopeModuleNode | undefined => {
      const moduleId = pickString(row, ['moduleId', 'id']);
      if (!moduleId) {
        return undefined;
      }
      const rawParentId = pickString(row, ['preModuleId', 'parentId']);
      return {
        moduleId,
        moduleName: pickString(row, ['moduleName', 'name']) || moduleId,
        parentId: rawParentId && rawParentId !== applicationId ? rawParentId : null,
        order: pickNumber(row, ['orderInd', 'order'], 0),
      };
    })
    .filter((node): node is DataScopeModuleNode => Boolean(node))
    .sort((a, b) => a.order - b.order || a.moduleName.localeCompare(b.moduleName));
}

/** 按模块列出数据范围定义 */
export async function listDataScopesByModule(
  context: PluginContext,
  moduleId: string,
): Promise<PermissionDataScopeRecord[]> {
  const value = await requestBackend<unknown>(
    context,
    `/dde/optScope/module/${encodeURIComponent(moduleId)}`,
  );
  return normalizeDataScopeRows(value);
}

/** 新增数据范围定义（后台保存时自动校验 FILTER_CONDITION，失败会抛出中文错误消息） */
export async function createDataScope(
  context: PluginContext,
  record: PermissionDataScopeRecord,
): Promise<PermissionDataScopeRecord> {
  const created = await requestBackend<unknown>(context, '/dde/optScope', {
    method: 'POST',
    body: {
      moduleId: record.moduleId,
      scopeName: record.scopeName,
      filterCondition: record.filterCondition,
      scopeMemo: record.scopeMemo,
    },
  });
  const rows = normalizeDataScopeRows(created);
  return rows[0] ?? record;
}

/** 修改数据范围定义 */
export async function updateDataScope(
  context: PluginContext,
  record: PermissionDataScopeRecord,
): Promise<PermissionDataScopeRecord> {
  const updated = await requestBackend<unknown>(context, '/dde/optScope', {
    method: 'PUT',
    body: {
      optScopeCode: record.optScopeCode,
      moduleId: record.moduleId,
      scopeName: record.scopeName,
      filterCondition: record.filterCondition,
      scopeMemo: record.scopeMemo,
    },
  });
  const rows = normalizeDataScopeRows(updated);
  return rows[0] ?? record;
}

/** 删除数据范围定义 */
export async function deleteDataScope(context: PluginContext, optScopeCode: string): Promise<void> {
  await requestBackend<unknown>(context, `/dde/optScope/${encodeURIComponent(optScopeCode)}`, {
    method: 'DELETE',
  });
}
