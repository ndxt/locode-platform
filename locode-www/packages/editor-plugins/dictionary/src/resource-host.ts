import { dictionaryText } from './i18n';
import {
  getPluginCommandAccess,
  projectWriteHeaders,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import type {
  AdminHostAction,
  AdminHostInvokeResult,
  AdminPageListData,
} from '@shenbi/editor-plugin-admin';

export const APPLICATION_DICTIONARY_COMMAND_IDS = {
  list: 'locode.admin.application.listDictionaries',
  listRules: 'locode.admin.application.listRules',
  listFormulas: 'locode.admin.application.listFormulas',
  addDispense: 'locode.admin.application.addDispense',
  removeDispense: 'locode.admin.application.removeDispense',
  detail: 'locode.admin.dictionary.detail',
  create: 'locode.admin.dictionary.create',
  update: 'locode.admin.dictionary.update',
  import: 'locode.admin.dictionary.import',
  export: 'locode.admin.dictionary.export',
  syncResources: 'locode.admin.dictionary.syncResources',
  syncTables: 'locode.admin.dictionary.syncTables',
  syncFields: 'locode.admin.dictionary.syncFields',
  syncRows: 'locode.admin.dictionary.syncRows',
  validationRuleDetail: 'locode.admin.validationRule.detail',
  validationRuleCreate: 'locode.admin.validationRule.create',
  validationRuleUpdate: 'locode.admin.validationRule.update',
  permissionExpressionCreate: 'locode.admin.permissionExpression.create',
  permissionExpressionUpdate: 'locode.admin.permissionExpression.update',
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value.trim()
    : value === undefined || value === null
      ? ''
      : String(value).trim();
}

function getRequestRecord(params?: Record<string, unknown>): Record<string, unknown> {
  const record = params?.record;
  return isRecord(record) ? record : (params ?? {});
}

function matchesText(source: unknown, keyword: string): boolean {
  const normalizedKeyword = keyword.trim().toLowerCase();
  if (!normalizedKeyword) {
    return true;
  }
  return String(source ?? '')
    .trim()
    .toLowerCase()
    .includes(normalizedKeyword);
}

function extractRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter(isRecord);
  }
  if (!isRecord(value)) {
    return [];
  }
  for (const key of ['rows', 'objList', 'list', 'records', 'data']) {
    const rows = value[key];
    if (Array.isArray(rows)) {
      return rows.filter(isRecord);
    }
  }
  return [];
}

function applyPagination(
  rows: Record<string, unknown>[],
  page: Record<string, unknown> | undefined,
): Record<string, unknown>[] {
  const pageNo = typeof page?.pageNo === 'number' && Number.isFinite(page.pageNo) ? page.pageNo : 1;
  const pageSize =
    typeof page?.pageSize === 'number' && Number.isFinite(page.pageSize)
      ? page.pageSize
      : rows.length;
  if (pageSize <= 0) {
    return rows;
  }
  const start = Math.max(0, (Math.max(1, pageNo) - 1) * pageSize);
  return rows.slice(start, start + pageSize);
}

function buildListData({
  viewId,
  title,
  description,
  hostNamespace,
  rows,
  total,
}: {
  viewId: AdminPageListData['viewId'];
  title: string;
  description: string;
  hostNamespace: string;
  rows: Record<string, unknown>[];
  total: number;
}): AdminPageListData {
  return {
    viewId,
    title,
    description,
    authorizationScope: 'application',
    hostNamespace,
    columns: [],
    rows,
    total,
    mock: false,
  };
}

function normalizeCatalogType(value: unknown): 'L' | 'T' {
  return value === 'T' || value === 'tree' || value === '树型' || value === '树形' ? 'T' : 'L';
}

function applyDictionaryListQuery(
  rows: Record<string, unknown>[],
  query: Record<string, unknown> | undefined,
): Record<string, unknown>[] {
  const catalogCode = pickString(query, 'catalogCode');
  const catalogName = pickString(query, 'catalogName');
  const catalogType = pickString(query, 'catalogType');
  return rows.filter((row) => {
    const matchesCode = matchesText(row.catalogCode, catalogCode);
    const matchesName = matchesText(row.catalogName, catalogName);
    const matchesType = !catalogType || normalizeCatalogType(row.catalogType) === catalogType;
    return matchesCode && matchesName && matchesType;
  });
}

function applyValidationRuleListQuery(
  rows: Record<string, unknown>[],
  query: Record<string, unknown> | undefined,
): Record<string, unknown>[] {
  const ruleName = pickString(query, 'ruleName');
  const ruleType = pickString(query, 'ruleType');
  return rows.filter((row) => {
    const matchesName = matchesText(row.ruleName, ruleName);
    const matchesType = !ruleType || pickString(row, 'ruleType') === ruleType;
    return matchesName && matchesType;
  });
}

function applyPermissionExpressionListQuery(
  rows: Record<string, unknown>[],
  query: Record<string, unknown> | undefined,
): Record<string, unknown>[] {
  const formulaName = pickString(query, 'formulaName');
  return rows.filter((row) => matchesText(row.formulaName, formulaName));
}

function resolveCatalogCode(params?: Record<string, unknown>, payload?: unknown): string {
  const requestRecord = getRequestRecord(params);
  const responseRecord = isRecord(payload) ? payload : undefined;
  return (
    pickString(requestRecord, 'catalogCode') ||
    pickString(params, 'rowId') ||
    pickString(responseRecord, 'catalogCode') ||
    ''
  );
}

function resolveRuleId(params?: Record<string, unknown>, payload?: unknown): string {
  const requestRecord = getRequestRecord(params);
  const responseRecord = isRecord(payload) ? payload : undefined;
  return (
    pickString(requestRecord, 'ruleId') ||
    pickString(params, 'ruleId') ||
    pickString(responseRecord, 'ruleId') ||
    ''
  );
}

function resolveFormulaCode(params?: Record<string, unknown>, payload?: unknown): string {
  const requestRecord = getRequestRecord(params);
  const responseRecord = isRecord(payload) ? payload : undefined;
  return (
    pickString(requestRecord, 'formulaCode') ||
    pickString(params, 'formulaCode') ||
    pickString(responseRecord, 'formulaCode') ||
    ''
  );
}

function resolveDictionaryResourceId(params?: Record<string, unknown>): string {
  const record = getRequestRecord(params);
  return (
    pickString(record, 'resourceId') ||
    pickString(record, 'catalogCode') ||
    pickString(params, 'rowId') ||
    ''
  );
}

function buildDictionaryMutationPayload(
  params: Record<string, unknown> | undefined,
  topUnit: string,
): Record<string, unknown> {
  const record = getRequestRecord(params);
  const catalogCode = resolveCatalogCode(params);
  return {
    ...(topUnit ? { topUnit } : {}),
    ...(catalogCode ? { catalogCode } : {}),
    record: {
      ...record,
      ...(topUnit ? { topUnit } : {}),
      ...(catalogCode ? { catalogCode } : {}),
    },
    ...(params?.file ? { file: params.file } : {}),
  };
}

function buildSyncPayload(
  params: Record<string, unknown> | undefined,
  topUnit: string,
): Record<string, unknown> {
  const record = getRequestRecord(params);
  return {
    ...(topUnit ? { topUnit } : {}),
    record: {
      ...record,
      ...(topUnit ? { topUnit } : {}),
    },
  };
}

function buildValidationRulePayload(
  params: Record<string, unknown> | undefined,
  topUnit: string,
): Record<string, unknown> {
  const record = getRequestRecord(params);
  const ruleId = resolveRuleId(params);
  return {
    ...record,
    ...(topUnit ? { topUnit } : {}),
    ...(ruleId ? { ruleId } : {}),
  };
}

function buildPermissionExpressionPayload(
  params: Record<string, unknown> | undefined,
  topUnit: string,
): Record<string, unknown> {
  const record = getRequestRecord(params);
  const formulaCode = resolveFormulaCode(params);
  return {
    ...record,
    ...(topUnit ? { topUnit } : {}),
    ...(formulaCode ? { formulaCode } : {}),
  };
}

function buildAssociationPayload(
  applicationId: string,
  resourceId: string,
  resourceType: '2' | '3' | '4',
  topUnit: string,
  options: { associationType?: string } = {},
): Record<string, unknown> {
  return {
    applicationId,
    resourceId,
    resourceType,
    ...(options.associationType ? { associationType: options.associationType } : {}),
    ...(topUnit ? { topUnit } : {}),
  };
}

function createApplicationHostInvoker(pluginContext: PluginContext) {
  const commandAccess = getPluginCommandAccess(pluginContext);

  return (action: AdminHostAction) =>
    async (
      handler: (context: {
        applicationId: string;
        topUnit: string;
        execute: (commandId: string, payload?: Record<string, unknown>) => Promise<unknown>;
      }) => Promise<AdminHostInvokeResult>,
    ): Promise<AdminHostInvokeResult> => {
      const write = action === 'create' || action === 'delete';
      if (!commandAccess.canExecute()) {
        return {
          ok: false,
          get reason() {
            return dictionaryText('hostUnavailable');
          },
        };
      }

      const applicationId = pluginContext.backend?.applicationId?.trim() ?? '';
      const topUnit = pluginContext.backend?.topUnit?.trim() ?? '';

      // Capture once, before resource creation. Association and retries must retain this task's epoch.
      const expectedGeneration = write
        ? projectWriteHeaders(pluginContext.backend?.captureProjectGeneration?.())[
            'X-Project-Generation'
          ]!
        : undefined;
      const assertCurrent = () => {
        if (!write) return;
        if (
          pluginContext.backend?.applicationId?.trim() !== applicationId ||
          (pluginContext.backend?.topUnit?.trim() ?? '') !== topUnit ||
          pluginContext.backend?.captureProjectGeneration?.() !== expectedGeneration
        )
          throw new Error(dictionaryText('projectGenerationChanged'));
      };
      const execute = async (commandId: string, payload?: Record<string, unknown>) => {
        const association =
          commandId === APPLICATION_DICTIONARY_COMMAND_IDS.addDispense ||
          commandId === APPLICATION_DICTIONARY_COMMAND_IDS.removeDispense;
        try {
          assertCurrent();
          return await commandAccess.execute(
            commandId,
            write && association ? { ...payload, expectedGeneration } : payload,
          );
        } catch (cause) {
          if (write && commandId === APPLICATION_DICTIONARY_COMMAND_IDS.addDispense) {
            const resourceId = String(payload?.resourceId ?? '');
            throw Object.assign(
              new Error(dictionaryText('resourceCreatedButNotAssociated', { resourceId })),
              { code: 'RESOURCE_CREATED_NOT_ASSOCIATED', resourceId, cause },
            );
          }
          throw cause;
        }
      };
      try {
        return await handler({ applicationId, topUnit, execute });
      } catch (error) {
        if (
          error instanceof Error &&
          'code' in error &&
          error.code === 'RESOURCE_CREATED_NOT_ASSOCIATED' &&
          'resourceId' in error
        )
          return {
            ok: false,
            reason: error.message,
            data: { resourceCreated: true, resourceId: String(error.resourceId) },
          };
        throw error;
      }
    };
}

export function createDictionaryHostInvoker(pluginContext: PluginContext) {
  const invokeWithContext = createApplicationHostInvoker(pluginContext);

  return async (
    action: AdminHostAction,
    params?: Record<string, unknown>,
  ): Promise<AdminHostInvokeResult> =>
    await invokeWithContext(action)(async ({ applicationId, topUnit, execute }) => {
      switch (action) {
        case 'list':
        case 'refresh': {
          if (!applicationId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('dictionaryReadNoApplication');
              },
            };
          }
          const payload = await execute(APPLICATION_DICTIONARY_COMMAND_IDS.list, {
            applicationId,
          });
          const rows = extractRows(payload);
          const filteredRows = applyDictionaryListQuery(
            rows,
            isRecord(params?.query) ? params.query : undefined,
          );
          const pagedRows = applyPagination(
            filteredRows,
            isRecord(params?.page) ? params.page : undefined,
          );
          return {
            ok: true,
            data: buildListData({
              viewId: 'admin.resource.dictionary',
              get title() {
                return dictionaryText('dictionary');
              },
              get description() {
                return dictionaryText('applicationDictionaries');
              },
              hostNamespace: 'dictionary.application',
              rows: pagedRows,
              total: filteredRows.length,
            }),
          };
        }

        case 'detail': {
          const catalogCode = resolveCatalogCode(params);
          if (!catalogCode) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('catalogCodeRequired');
              },
            };
          }
          return {
            ok: true,
            data: await execute(
              APPLICATION_DICTIONARY_COMMAND_IDS.detail,
              buildDictionaryMutationPayload(params, topUnit),
            ),
          };
        }

        case 'create': {
          if (!applicationId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('dictionaryCreateNoApplication');
              },
            };
          }
          const payload = buildDictionaryMutationPayload(params, topUnit);
          const createResult = await execute(APPLICATION_DICTIONARY_COMMAND_IDS.create, payload);
          const resourceId = resolveCatalogCode(params, createResult);
          if (!resourceId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('dictionaryMissingCreatedCode');
              },
            };
          }
          await execute(
            APPLICATION_DICTIONARY_COMMAND_IDS.addDispense,
            buildAssociationPayload(applicationId, resourceId, '2', topUnit, {
              associationType: 'W',
            }),
          );
          return { ok: true, data: createResult };
        }

        case 'update':
          return {
            ok: true,
            data: await execute(
              APPLICATION_DICTIONARY_COMMAND_IDS.update,
              buildDictionaryMutationPayload(params, topUnit),
            ),
          };

        case 'delete': {
          if (!applicationId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('dictionaryRemoveNoApplication');
              },
            };
          }
          const resourceId = resolveDictionaryResourceId(params);
          if (!resourceId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('associationRequired');
              },
            };
          }
          return {
            ok: true,
            data: await execute(APPLICATION_DICTIONARY_COMMAND_IDS.removeDispense, {
              applicationId,
              resourceId,
              record: {
                ...getRequestRecord(params),
                applicationId,
                resourceId,
              },
            }),
          };
        }

        case 'import':
        case 'export': {
          const commandId =
            action === 'import'
              ? APPLICATION_DICTIONARY_COMMAND_IDS.import
              : APPLICATION_DICTIONARY_COMMAND_IDS.export;
          return {
            ok: true,
            data: await execute(commandId, buildDictionaryMutationPayload(params, topUnit)),
          };
        }

        case 'syncResources':
        case 'syncTables':
        case 'syncFields':
        case 'syncRows': {
          const commandId =
            action === 'syncResources'
              ? APPLICATION_DICTIONARY_COMMAND_IDS.syncResources
              : action === 'syncTables'
                ? APPLICATION_DICTIONARY_COMMAND_IDS.syncTables
                : action === 'syncFields'
                  ? APPLICATION_DICTIONARY_COMMAND_IDS.syncFields
                  : APPLICATION_DICTIONARY_COMMAND_IDS.syncRows;
          return {
            ok: true,
            data: await execute(commandId, buildSyncPayload(params, topUnit)),
          };
        }

        default:
          return {
            ok: false,
            get reason() {
              return dictionaryText('unsupportedDictionaryAction', { action });
            },
          };
      }
    });
}

export function createValidationRuleHostInvoker(pluginContext: PluginContext) {
  const invokeWithContext = createApplicationHostInvoker(pluginContext);

  return async (
    action: AdminHostAction,
    params?: Record<string, unknown>,
  ): Promise<AdminHostInvokeResult> =>
    await invokeWithContext(action)(async ({ applicationId, topUnit, execute }) => {
      switch (action) {
        case 'list':
        case 'refresh': {
          if (!applicationId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('validationReadNoApplication');
              },
            };
          }
          const payload = await execute(APPLICATION_DICTIONARY_COMMAND_IDS.listRules, {
            applicationId,
          });
          const rows = extractRows(payload);
          const filteredRows = applyValidationRuleListQuery(
            rows,
            isRecord(params?.query) ? params.query : undefined,
          );
          const pagedRows = applyPagination(
            filteredRows,
            isRecord(params?.page) ? params.page : undefined,
          );
          return {
            ok: true,
            data: buildListData({
              viewId: 'admin.resource.validationRule',
              get title() {
                return dictionaryText('validationRule');
              },
              get description() {
                return dictionaryText('applicationValidationRules');
              },
              hostNamespace: 'validationRule.application',
              rows: pagedRows,
              total: filteredRows.length,
            }),
          };
        }

        case 'detail': {
          const ruleId = resolveRuleId(params);
          if (!ruleId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('ruleIdRequired');
              },
            };
          }
          return {
            ok: true,
            data: await execute(APPLICATION_DICTIONARY_COMMAND_IDS.validationRuleDetail, {
              ruleId,
            }),
          };
        }

        case 'create': {
          if (!applicationId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('validationCreateNoApplication');
              },
            };
          }
          const createPayload = buildValidationRulePayload(params, topUnit);
          const createResult = await execute(
            APPLICATION_DICTIONARY_COMMAND_IDS.validationRuleCreate,
            createPayload,
          );
          const resourceId = resolveRuleId(params, createResult);
          if (!resourceId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('validationMissingCreatedCode');
              },
            };
          }
          await execute(
            APPLICATION_DICTIONARY_COMMAND_IDS.addDispense,
            buildAssociationPayload(applicationId, resourceId, '3', topUnit),
          );
          return { ok: true, data: createResult };
        }

        case 'update':
          return {
            ok: true,
            data: await execute(
              APPLICATION_DICTIONARY_COMMAND_IDS.validationRuleUpdate,
              buildValidationRulePayload(params, topUnit),
            ),
          };

        case 'delete': {
          if (!applicationId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('validationRemoveNoApplication');
              },
            };
          }
          const resourceId = resolveRuleId(params);
          if (!resourceId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('ruleIdRequiredSentence');
              },
            };
          }
          return {
            ok: true,
            data: await execute(APPLICATION_DICTIONARY_COMMAND_IDS.removeDispense, {
              applicationId,
              resourceId,
            }),
          };
        }

        default:
          return {
            ok: false,
            get reason() {
              return dictionaryText('unsupportedValidationAction', { action });
            },
          };
      }
    });
}

export function createPermissionExpressionHostInvoker(pluginContext: PluginContext) {
  const invokeWithContext = createApplicationHostInvoker(pluginContext);

  return async (
    action: AdminHostAction,
    params?: Record<string, unknown>,
  ): Promise<AdminHostInvokeResult> =>
    await invokeWithContext(action)(async ({ applicationId, topUnit, execute }) => {
      switch (action) {
        case 'list':
        case 'refresh': {
          if (!applicationId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('expressionReadNoApplication');
              },
            };
          }
          const payload = await execute(APPLICATION_DICTIONARY_COMMAND_IDS.listFormulas, {
            applicationId,
          });
          const rows = extractRows(payload);
          const filteredRows = applyPermissionExpressionListQuery(
            rows,
            isRecord(params?.query) ? params.query : undefined,
          );
          const pagedRows = applyPagination(
            filteredRows,
            isRecord(params?.page) ? params.page : undefined,
          );
          return {
            ok: true,
            data: buildListData({
              viewId: 'admin.resource.permissionExpression',
              get title() {
                return dictionaryText('permissionExpression');
              },
              get description() {
                return dictionaryText('applicationExpressions');
              },
              hostNamespace: 'permissionExpression.application',
              rows: pagedRows,
              total: filteredRows.length,
            }),
          };
        }

        case 'create': {
          if (!applicationId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('expressionCreateNoApplication');
              },
            };
          }
          const createPayload = buildPermissionExpressionPayload(params, topUnit);
          const createResult = await execute(
            APPLICATION_DICTIONARY_COMMAND_IDS.permissionExpressionCreate,
            createPayload,
          );
          const resourceId = resolveFormulaCode(params, createResult);
          if (!resourceId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('expressionMissingCreatedCode');
              },
            };
          }
          await execute(
            APPLICATION_DICTIONARY_COMMAND_IDS.addDispense,
            buildAssociationPayload(applicationId, resourceId, '4', topUnit),
          );
          return { ok: true, data: createResult };
        }

        case 'update':
          return {
            ok: true,
            data: await execute(
              APPLICATION_DICTIONARY_COMMAND_IDS.permissionExpressionUpdate,
              buildPermissionExpressionPayload(params, topUnit),
            ),
          };

        case 'delete': {
          if (!applicationId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('expressionRemoveNoApplication');
              },
            };
          }
          const resourceId = resolveFormulaCode(params);
          if (!resourceId) {
            return {
              ok: false,
              get reason() {
                return dictionaryText('formulaCodeRequired');
              },
            };
          }
          return {
            ok: true,
            data: await execute(APPLICATION_DICTIONARY_COMMAND_IDS.removeDispense, {
              applicationId,
              resourceId,
            }),
          };
        }

        default:
          return {
            ok: false,
            get reason() {
              return dictionaryText('unsupportedExpressionAction', { action });
            },
          };
      }
    });
}
