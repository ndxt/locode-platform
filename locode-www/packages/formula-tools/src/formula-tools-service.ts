import { formulaToolsText } from './i18n';
import type {
  FormulaDialogHostCommandExecutor,
  FormulaDialogLoadReferencesPayload,
  FormulaDialogService,
  FormulaDialogServiceOptions,
  FormulaExpressionValue,
  FormulaPreviewHit,
  FormulaReferenceItem,
  FormulaReferenceKind,
} from './types';

export const FORMULA_DIALOG_HOST_COMMAND_IDS = {
  listFormulas: 'locode.formulaDialog.listFormulas',
  createFormula: 'locode.formulaDialog.createFormula',
  updateFormula: 'locode.formulaDialog.updateFormula',
  deleteFormula: 'locode.formulaDialog.deleteFormula',
  previewUsers: 'locode.formulaDialog.previewUsers',
  loadReferences: 'locode.formulaDialog.loadReferences',
} as const;

type RequestMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

interface BackendRoleFormula {
  formulaCode?: string | undefined;
  formulaName?: string | undefined;
  roleFormula?: string | undefined;
  formulaDesc?: string | undefined;
  topUnit?: string | undefined;
}

interface ResponseWrapper {
  code?: number | undefined;
  message?: string | undefined;
  data?: unknown;
}

type ImportMetaWithEnv = ImportMeta & {
  env?: {
    PROD?: boolean | undefined;
    VITE_LOCODE_API_PREFIX?: string | undefined;
    VITE_API_PREFIX?: string | undefined;
  };
};

let service: FormulaDialogService | undefined;
let hostCommandExecutor: FormulaDialogHostCommandExecutor | undefined;

export function setFormulaDialogService(fn: FormulaDialogService | undefined): void {
  service = fn;
}

export function getFormulaDialogService(): FormulaDialogService {
  return service ?? defaultFormulaDialogService;
}

export function setFormulaDialogHostCommandExecutor(
  fn: FormulaDialogHostCommandExecutor | undefined,
): void {
  hostCommandExecutor = fn;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function firstString(source: unknown, keys: string[]): string {
  if (!isRecord(source)) {
    return '';
  }
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number') {
      return String(value);
    }
  }
  return '';
}

function parseStorageJSON(key: string): Record<string, unknown> | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  try {
    const value = window.localStorage.getItem(key);
    return value ? (JSON.parse(value) as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function getNestedRecord(source: Record<string, unknown> | undefined, key: string) {
  const value = source?.[key];
  return isRecord(value) ? value : undefined;
}

function resolveAccessToken(): string {
  if (typeof window === 'undefined') {
    return '';
  }
  const locodeCache = parseStorageJSON('locode2_store');
  const loginInfo = getNestedRecord(locodeCache, 'loginInfo');
  const loginInfoRaw = getNestedRecord(loginInfo, 'raw');
  return (
    firstString(locodeCache, ['accessToken']) ||
    firstString(loginInfo, ['accessToken']) ||
    firstString(loginInfoRaw, ['accessToken']) ||
    window.localStorage.getItem('accessToken') ||
    ''
  );
}

export function resolveFormulaDialogTopUnit(input?: FormulaDialogServiceOptions): string {
  if (input?.topUnit?.trim()) {
    return input.topUnit.trim();
  }
  const locodeCache = parseStorageJSON('locode2_store');
  const currentApplication = getNestedRecord(locodeCache, 'currentApplication');
  const loginInfo = getNestedRecord(locodeCache, 'loginInfo');
  const loginInfoRaw = getNestedRecord(loginInfo, 'raw');
  const bootstrapAuth = getNestedRecord(locodeCache, 'bootstrapAuth');
  const adminUserInfo = parseStorageJSON('userInfo');
  const appSet = getNestedRecord(adminUserInfo, 'appSet');
  const locodeAppSet = getNestedRecord(appSet, 'locode');
  return (
    firstString(currentApplication, ['topUnit']) ||
    firstString(loginInfo, ['topUnit']) ||
    firstString(loginInfoRaw, ['topUnit']) ||
    firstString(bootstrapAuth, ['topUnit']) ||
    firstString(locodeAppSet, ['topUnit']) ||
    firstString(adminUserInfo, ['topUnit']) ||
    ''
  );
}

function resolveApiPrefix(input?: FormulaDialogServiceOptions): string {
  if (input?.apiPrefix?.trim()) {
    return input.apiPrefix.trim().replace(/\/$/, '');
  }
  const env = (import.meta as ImportMetaWithEnv).env;
  const configuredPrefix = env?.VITE_LOCODE_API_PREFIX || env?.VITE_API_PREFIX;
  if (configuredPrefix?.trim()) {
    return configuredPrefix.trim().replace(/\/$/, '');
  }
  return env?.PROD ? '/locode2/api' : '/apis/locode';
}

function buildUrl(
  path: string,
  query?: Record<string, unknown>,
  options?: FormulaDialogServiceOptions,
) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${resolveApiPrefix(options)}${normalizedPath}`, window.location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    url.searchParams.set(key, String(value));
  }
  return `${url.pathname}${url.search}`;
}

function unwrapResponsePayload(payload: unknown): unknown {
  if (!isRecord(payload) || !('code' in payload)) {
    return payload;
  }
  const wrapper = payload as ResponseWrapper;
  if (wrapper.code !== undefined && wrapper.code !== 0) {
    throw new Error(wrapper.message || formulaToolsText('requestFailed'));
  }
  return wrapper.data;
}

function getPayloadRows(payload: unknown): unknown[] {
  const data = unwrapResponsePayload(payload);
  if (Array.isArray(data)) {
    return data;
  }
  if (isRecord(data) && Array.isArray(data.objList)) {
    return data.objList;
  }
  if (isRecord(data) && Array.isArray(data.rows)) {
    return data.rows;
  }
  if (isRecord(data) && Array.isArray(data.list)) {
    return data.list;
  }
  return [];
}

async function requestJSON<T>(
  method: RequestMethod,
  path: string,
  options: FormulaDialogServiceOptions | undefined,
  query?: Record<string, unknown>,
  body?: unknown,
): Promise<T> {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    throw new Error(formulaToolsText('theCurrentEnvironmentDoesNotSupportFetch'));
  }
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Language': 'zh-CN',
  };
  const token = resolveAccessToken();
  if (token) {
    headers['x-auth-token'] = token;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await window.fetch(buildUrl(path, query, options), {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    throw new Error(formulaToolsText('requestFailedStatus', { value0: response.status }));
  }
  const payload = (await response.json()) as unknown;
  return unwrapResponsePayload(payload) as T;
}

function toFormulaValue(item: unknown): FormulaExpressionValue {
  const source = isRecord(item) ? item : {};
  const formulaCode = firstString(source, ['formulaCode', 'id']);
  return {
    id: formulaCode,
    name: firstString(source, ['formulaName', 'name']),
    expression: firstString(source, ['roleFormula', 'expression']),
    description: firstString(source, ['formulaDesc', 'description']),
    ...(firstString(source, ['topUnit']) ? { topUnit: firstString(source, ['topUnit']) } : {}),
  };
}

function toBackendFormula(
  value: FormulaExpressionValue,
  options: FormulaDialogServiceOptions,
): BackendRoleFormula {
  return {
    formulaCode: value.id,
    formulaName: value.name,
    roleFormula: value.expression,
    formulaDesc: value.description,
    topUnit: value.topUnit || resolveFormulaDialogTopUnit(options),
  };
}

function buildReferenceItem(
  kind: FormulaReferenceKind,
  item: unknown,
  config: {
    codeKeys: string[];
    nameKeys: string[];
    descriptionKeys?: string[] | undefined;
    metaKeys?: string[] | undefined;
  },
): FormulaReferenceItem | undefined {
  const source = isRecord(item) ? item : {};
  const code = firstString(source, config.codeKeys);
  const name = firstString(source, config.nameKeys) || code;
  if (!code && !name) {
    return undefined;
  }
  const meta: Record<string, string | number> = {};
  for (const key of config.metaKeys ?? []) {
    const value = source[key];
    if (typeof value === 'string' || typeof value === 'number') {
      meta[key] = value;
    }
  }
  const description = firstString(source, config.descriptionKeys ?? []);
  return {
    id: `${kind}-${code || name}`,
    kind,
    code: code || name,
    name,
    ...(description ? { description } : {}),
    ...(Object.keys(meta).length > 0 ? { meta } : {}),
  };
}

function filterReferenceItems(
  items: FormulaReferenceItem[],
  keyword?: string | undefined,
): FormulaReferenceItem[] {
  const normalizedKeyword = keyword?.trim().toLowerCase();
  if (!normalizedKeyword) {
    return items;
  }
  return items.filter((item) =>
    [item.code, item.name, item.description ?? '', ...Object.values(item.meta ?? {}).map(String)]
      .join(' ')
      .toLowerCase()
      .includes(normalizedKeyword),
  );
}

async function runHostCommand<T>(commandId: string, payload: unknown): Promise<T | undefined> {
  if (!hostCommandExecutor) {
    return undefined;
  }
  try {
    return (await hostCommandExecutor(commandId, payload)) as T;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Command not found')) {
      return undefined;
    }
    throw error;
  }
}

async function loadReferencesFromBackend(
  payload: FormulaDialogLoadReferencesPayload,
): Promise<FormulaReferenceItem[]> {
  const topUnit = resolveFormulaDialogTopUnit(payload);
  if (!topUnit) {
    return [];
  }
  if (payload.kind === 'user') {
    const rows = getPayloadRows(
      await requestJSON<unknown>('GET', '/sys/user', payload, { topUnit, pageSize: -1 }),
    );
    return filterReferenceItems(
      rows
        .map((item) =>
          buildReferenceItem('user', item, {
            codeKeys: ['userCode'],
            nameKeys: ['userName', 'loginName', 'userCode'],
            descriptionKeys: ['userDesc', 'description'],
            metaKeys: ['loginName', 'primaryUnit', 'unitCode', 'topUnit'],
          }),
        )
        .filter((item): item is FormulaReferenceItem => Boolean(item)),
      payload.keyword,
    );
  }
  if (payload.kind === 'organization') {
    const rows = getPayloadRows(
      await requestJSON<unknown>('GET', '/sys/org/list/unit', payload, { topUnit, pageSize: -1 }),
    );
    return filterReferenceItems(
      rows
        .map((item) =>
          buildReferenceItem('organization', item, {
            codeKeys: ['unitCode'],
            nameKeys: ['unitName', 'unitShortName', 'unitCode'],
            descriptionKeys: ['unitDesc', 'description'],
            metaKeys: ['parentUnit', 'unitPath', 'unitType', 'unitTag', 'topUnit'],
          }),
        )
        .filter((item): item is FormulaReferenceItem => Boolean(item)),
      payload.keyword,
    );
  }
  if (payload.kind === 'role') {
    const rows = getPayloadRows(
      await requestJSON<unknown>(
        'GET',
        `/sys/power/topUnitRole/${encodeURIComponent(topUnit)}`,
        payload,
      ),
    );
    return filterReferenceItems(
      rows
        .map((item) =>
          buildReferenceItem('role', item, {
            codeKeys: ['roleCode'],
            nameKeys: ['roleName', 'roleCode'],
            descriptionKeys: ['roleDesc', 'description'],
            metaKeys: ['roleType', 'topUnit'],
          }),
        )
        .filter((item): item is FormulaReferenceItem => Boolean(item)),
      payload.keyword,
    );
  }

  const rows = getPayloadRows(
    await requestJSON<unknown>(
      'GET',
      `/res/dict/details/${encodeURIComponent(`${topUnit}-RT`)}`,
      payload,
    ),
  );
  return filterReferenceItems(
    rows
      .map((item) =>
        buildReferenceItem('job', item, {
          codeKeys: ['dataCode'],
          nameKeys: ['dataValue', 'dataCode'],
          descriptionKeys: ['dataDesc'],
          metaKeys: ['parentCode', 'extraCode', 'dataStyle', 'dataStatus', 'dataOrder'],
        }),
      )
      .filter((item): item is FormulaReferenceItem => Boolean(item)),
    payload.keyword,
  );
}

function toPreviewHit(item: unknown, index: number): FormulaPreviewHit {
  const source = isRecord(item) ? item : {};
  const userCode = firstString(source, ['userCode', 'code', 'id']);
  return {
    id: firstString(source, ['id']) || userCode || `formula-preview-${index}`,
    userCode,
    userName: firstString(source, ['userName', 'name']),
    loginName: firstString(source, ['loginName']),
    organization: firstString(source, ['organization', 'unitName', 'primaryUnit', 'unitCode']),
    source: firstString(source, ['source', 'hitSource']) || formulaToolsText('expressionMatched'),
  };
}

export const defaultFormulaDialogService: FormulaDialogService = {
  async listFormulas(options) {
    const hostResult = await runHostCommand<FormulaExpressionValue[]>(
      FORMULA_DIALOG_HOST_COMMAND_IDS.listFormulas,
      options,
    );
    if (hostResult) {
      return hostResult;
    }
    const topUnit = resolveFormulaDialogTopUnit(options);
    if (!topUnit) {
      return [];
    }
    const rows = getPayloadRows(
      await requestJSON<unknown>('GET', '/res/roleFormula', options, {
        topUnit,
        pageSize: -1,
        ...(options.keyword ? { formulaName_lk: options.keyword } : {}),
      }),
    );
    return rows.map(toFormulaValue);
  },

  async createFormula(value, options) {
    const hostResult = await runHostCommand<FormulaExpressionValue>(
      FORMULA_DIALOG_HOST_COMMAND_IDS.createFormula,
      { value, ...options },
    );
    if (hostResult) {
      return hostResult;
    }
    return toFormulaValue(
      await requestJSON<unknown>(
        'POST',
        '/res/roleFormula',
        options,
        undefined,
        toBackendFormula(value, options),
      ),
    );
  },

  async updateFormula(value, options) {
    const hostResult = await runHostCommand<FormulaExpressionValue>(
      FORMULA_DIALOG_HOST_COMMAND_IDS.updateFormula,
      { value, ...options },
    );
    if (hostResult) {
      return hostResult;
    }
    await requestJSON<unknown>(
      'PUT',
      '/res/roleFormula',
      options,
      undefined,
      toBackendFormula(value, options),
    );
    return value;
  },

  async deleteFormula(formulaCode, options) {
    const hostResult = await runHostCommand<void>(FORMULA_DIALOG_HOST_COMMAND_IDS.deleteFormula, {
      formulaCode,
      ...options,
    });
    if (hostResult !== undefined) {
      return;
    }
    await requestJSON<unknown>(
      'DELETE',
      `/res/roleFormula/${encodeURIComponent(formulaCode)}`,
      options,
    );
  },

  async previewUsers(payload) {
    const hostResult = await runHostCommand<FormulaPreviewHit[]>(
      FORMULA_DIALOG_HOST_COMMAND_IDS.previewUsers,
      payload,
    );
    if (hostResult) {
      return hostResult;
    }
    const topUnit = resolveFormulaDialogTopUnit(payload);
    if (!topUnit || !payload.formula.trim()) {
      return [];
    }
    const rows = getPayloadRows(
      await requestJSON<unknown>('GET', '/res/roleFormula/calcUsers', payload, {
        topUnit,
        formula: payload.formula,
        ...(payload.unitCode ? { unitCode: payload.unitCode } : {}),
      }),
    );
    return rows.map(toPreviewHit);
  },

  async loadReferences(payload) {
    const hostResult = await runHostCommand<FormulaReferenceItem[]>(
      FORMULA_DIALOG_HOST_COMMAND_IDS.loadReferences,
      payload,
    );
    if (hostResult) {
      return hostResult;
    }
    return loadReferencesFromBackend(payload);
  },
};
