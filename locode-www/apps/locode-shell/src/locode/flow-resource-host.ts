import { shellText, shellError } from './i18n';
import type {
  FlowOrganize,
  FlowRole,
  FlowStage,
  FlowVariable,
  FlowHostContext,
  FlowLogEntry,
} from '@shenbi/editor-plugin-workflow';
import type { ContractCommandEnumResult } from '@shenbi/schema';
import type { LocodeApiClient } from './client';
import { listLocodeModules } from './application';
import {
  LocodeFlowModuleApi,
  type FlowOrganizeCreateInput,
  type FlowOrganizeUpdateInput,
  type FlowRoleCreateInput,
  type FlowRoleUpdateInput,
  type FlowStageCreateInput,
  type FlowStageUpdateInput,
  type FlowVariableCreateInput,
  type FlowVariableUpdateInput,
} from './flow-module-resources';
import type { LocodeFlowInstanceApi } from './flow-instance-resources';

export interface LocodeFlowCommandContext {
  moduleId?: string;
  applicationId?: string;
  topUnit?: string;
  userCode?: string;
}

const insideUnitExpressionCache = new Map<string, Record<string, string>>();
const insideUnitExpressionInflight = new Map<string, Promise<Record<string, string>>>();
const roleTypeCache = new Map<string, Record<string, string>>();
const roleTypeInflight = new Map<string, Promise<Record<string, string>>>();
const roleOptionsByTypeCache = new Map<string, Record<string, string>>();
const roleOptionsByTypeInflight = new Map<string, Promise<Record<string, string>>>();
const systemRoleCache = new Map<string, Record<string, string>>();
const systemRoleInflight = new Map<string, Promise<Record<string, string>>>();

function requireApplicationId(context: LocodeFlowCommandContext): string {
  if (!context.applicationId?.trim()) {
    throw shellError(() =>
      shellText('messages.theApplicationIsNotInitializedWorkflowModulesAreUnavailable'),
    );
  }
  return context.applicationId.trim();
}

function getDisabledReason(context: LocodeFlowCommandContext): string | undefined {
  if (!context.applicationId?.trim()) {
    return shellText('messages.theApplicationIsNotInitializedWorkflowModulesAreUnavailable');
  }
  if (!context.moduleId?.trim()) return shellText('messages.selectTheWorkflowBusinessModuleFirst');
  return undefined;
}

function requireTopUnit(context: LocodeFlowCommandContext): string {
  if (!context.topUnit?.trim()) {
    throw shellError(() =>
      shellText('messages.theOrganizationIsNotInitializedSystemRolesAreUnavailable'),
    );
  }
  return context.topUnit.trim();
}

function requireStringValue(value: unknown, fieldName: () => string): string {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  throw shellError(() => shellText('messages.parameterIsRequired', { value1: fieldName() }));
}

function optionalStringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function optionalNumberValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function normalizeFlowVariableInput(
  input: Omit<FlowVariable, 'moduleId'>,
): FlowVariableCreateInput {
  const varDesc = optionalStringValue(input.varDesc);
  const defaultValue = optionalStringValue(input.defaultValue);
  return {
    varName: requireStringValue(input.varName, () => shellText('messages.variableName')),
    varType: requireStringValue(input.varType, () => shellText('messages.variableType')),
    ...(varDesc ? { varDesc } : {}),
    ...(defaultValue ? { defaultValue } : {}),
  };
}

function normalizeFlowStageInput(input: Omit<FlowStage, 'moduleId'>): FlowStageCreateInput {
  const stageDesc = optionalStringValue(input.stageDesc);
  const timeLimit = optionalStringValue(input.timeLimit);
  const expireOpt = optionalStringValue(input.expireOpt);
  const stageOrder = optionalNumberValue(input.stageOrder);
  const expireCallApi = optionalStringValue(input.expireCallApi);
  const warningParam = optionalStringValue(input.warningParam);
  return {
    stageCode: requireStringValue(input.stageCode, () => shellText('messages.stageCode')),
    stageName: requireStringValue(input.stageName, () => shellText('messages.stageName')),
    ...(stageDesc ? { stageDesc } : {}),
    ...(timeLimit ? { timeLimit } : {}),
    ...(expireOpt ? { expireOpt } : {}),
    ...(stageOrder !== undefined ? { stageOrder } : {}),
    ...(expireCallApi ? { expireCallApi } : {}),
    ...(warningParam ? { warningParam } : {}),
  };
}

function normalizeFlowRoleInput(input: Omit<FlowRole, 'moduleId'>): FlowRoleCreateInput {
  const roleDesc = optionalStringValue(input.roleDesc);
  const formulaCode = optionalStringValue(input.formulaCode);
  const roleOrder = optionalNumberValue(input.roleOrder);
  return {
    roleCode: requireStringValue(input.roleCode, () => shellText('messages.roleCode')),
    roleName: requireStringValue(input.roleName, () => shellText('messages.roleName')),
    ...(roleDesc ? { roleDesc } : {}),
    ...(formulaCode ? { formulaCode } : {}),
    ...(roleOrder !== undefined ? { roleOrder } : {}),
  };
}

function normalizeFlowOrganizeInput(
  input: Omit<FlowOrganize, 'moduleId'>,
): FlowOrganizeCreateInput {
  const roleDesc = optionalStringValue(input.roleDesc);
  const roleOrder = optionalNumberValue(input.roleOrder);
  return {
    roleCode: requireStringValue(input.roleCode, () => shellText('messages.organizationCode')),
    roleName: requireStringValue(input.roleName, () => shellText('messages.organizationName')),
    ...(roleDesc ? { roleDesc } : {}),
    ...(roleOrder !== undefined ? { roleOrder } : {}),
  };
}

async function ensureFlowModuleId(context: LocodeFlowCommandContext): Promise<string> {
  return resolveFlowModuleId(context);
}

function resolveFlowModuleId(context: LocodeFlowCommandContext): string {
  requireApplicationId(context);
  const moduleId = context.moduleId?.trim();
  if (!moduleId) throw shellError(() => shellText('messages.selectTheWorkflowBusinessModuleFirst'));
  return moduleId;
}

export function getLocodeFlowModuleContext(context: LocodeFlowCommandContext): FlowHostContext {
  const applicationId = context.applicationId?.trim();
  const result: FlowHostContext = {
    ...(applicationId ? { applicationId, moduleId: context.moduleId?.trim() || '' } : {}),
    ...(context.topUnit ? { topUnit: context.topUnit } : {}),
    ...(context.userCode ? { userCode: context.userCode } : {}),
  };
  if (getDisabledReason(context))
    Object.defineProperty(result, 'disabledReason', {
      enumerable: true,
      get: () => getDisabledReason(context) ?? '',
    });
  return result;
}

export async function listLocodeFlowInsideUnitExpressions(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
): Promise<Record<string, string>> {
  const applicationId = requireApplicationId(context);
  const cached = insideUnitExpressionCache.get(applicationId);
  if (cached) {
    return { ...cached };
  }

  const inflight = insideUnitExpressionInflight.get(applicationId);
  if (inflight) {
    const result = await inflight;
    return { ...result };
  }

  const request = api.listInsideUnitExpressions(applicationId).then((result) => {
    insideUnitExpressionCache.set(applicationId, { ...result });
    return result;
  });

  insideUnitExpressionInflight.set(applicationId, request);
  try {
    const result = await request;
    return { ...result };
  } finally {
    insideUnitExpressionInflight.delete(applicationId);
  }
}

export async function listLocodeFlowRoleTypes(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
): Promise<Record<string, string>> {
  const applicationId = requireApplicationId(context);
  const cached = roleTypeCache.get(applicationId);
  if (cached) {
    return { ...cached };
  }

  const inflight = roleTypeInflight.get(applicationId);
  if (inflight) {
    const result = await inflight;
    return { ...result };
  }

  const request = api.listRoleTypes(applicationId).then((result) => {
    roleTypeCache.set(applicationId, { ...result });
    return result;
  });

  roleTypeInflight.set(applicationId, request);
  try {
    const result = await request;
    return { ...result };
  } finally {
    roleTypeInflight.delete(applicationId);
  }
}

export async function listLocodeFlowRolesByType(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  roleType: string,
): Promise<Record<string, string>> {
  const applicationId = requireApplicationId(context);
  const normalizedRoleType = roleType.trim();
  if (!normalizedRoleType) {
    return {};
  }
  const cacheKey = `${applicationId}:${normalizedRoleType}`;
  const cached = roleOptionsByTypeCache.get(cacheKey);
  if (cached) {
    return { ...cached };
  }

  const inflight = roleOptionsByTypeInflight.get(cacheKey);
  if (inflight) {
    const result = await inflight;
    return { ...result };
  }

  const request = api.listRolesByType(applicationId, normalizedRoleType).then((result) => {
    roleOptionsByTypeCache.set(cacheKey, { ...result });
    return result;
  });

  roleOptionsByTypeInflight.set(cacheKey, request);
  try {
    const result = await request;
    return { ...result };
  } finally {
    roleOptionsByTypeInflight.delete(cacheKey);
  }
}

export async function listLocodeFlowSystemRoles(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
): Promise<Record<string, string>> {
  const topUnit = requireTopUnit(context);
  const cached = systemRoleCache.get(topUnit);
  if (cached) {
    return { ...cached };
  }

  const inflight = systemRoleInflight.get(topUnit);
  if (inflight) {
    const result = await inflight;
    return { ...result };
  }

  const request = api.listSystemRoles(topUnit).then((result) => {
    systemRoleCache.set(topUnit, { ...result });
    return result;
  });

  systemRoleInflight.set(topUnit, request);
  try {
    const result = await request;
    return { ...result };
  } finally {
    systemRoleInflight.delete(topUnit);
  }
}

export async function listLocodeGatewayFlowOptions(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
): Promise<ContractCommandEnumResult> {
  const applicationId = requireApplicationId(context);
  let moduleId = context.moduleId?.trim();
  if (!moduleId) {
    const modules = await listLocodeModules(client, { applicationId });
    const commonModules = modules.filter(
      (module) => module.applicationId === applicationId && module.moduleType === 'C',
    );
    if (commonModules.length !== 1) {
      throw shellError(() =>
        shellText('messages.unableToIdentifyAUniqueGeneralModuleInThisApplication'),
      );
    }
    moduleId = commonModules[0]!.moduleId;
  }
  const flows = await api.listModuleFlows(moduleId);
  return {
    options: flows.map((flow) => ({
      value: flow.flowCode,
      label: flow.flowName || flow.flowCode,
    })),
  };
}

export async function listLocodeFlowVariables(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
): Promise<FlowVariable[]> {
  const moduleId = resolveFlowModuleId(context);
  return (await api.listVariables(moduleId)).map((item) => ({ ...item }));
}

export async function createLocodeFlowVariable(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  input: Omit<FlowVariable, 'moduleId'>,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.createVariable(moduleId, normalizeFlowVariableInput(input));
}

export async function updateLocodeFlowVariable(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  input: Omit<FlowVariable, 'moduleId'>,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.updateVariable(moduleId, normalizeFlowVariableInput(input) as FlowVariableUpdateInput);
}

export async function deleteLocodeFlowVariable(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  varName: string,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.deleteVariable(moduleId, varName);
}

export async function listLocodeFlowStages(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
): Promise<FlowStage[]> {
  const moduleId = resolveFlowModuleId(context);
  return (await api.listStages(moduleId)).map((item) => ({ ...item }));
}

export async function createLocodeFlowStage(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  input: Omit<FlowStage, 'moduleId'>,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.createStage(moduleId, normalizeFlowStageInput(input));
}

export async function updateLocodeFlowStage(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  input: Omit<FlowStage, 'moduleId'>,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.updateStage(moduleId, normalizeFlowStageInput(input) as FlowStageUpdateInput);
}

export async function deleteLocodeFlowStage(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  stageCode: string,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.deleteStage(moduleId, stageCode);
}

export async function listLocodeFlowRoles(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
): Promise<FlowRole[]> {
  const moduleId = resolveFlowModuleId(context);
  return (await api.listRoles(moduleId)).map((item) => ({ ...item }));
}

export async function createLocodeFlowRole(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  input: Omit<FlowRole, 'moduleId'>,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.createRole(moduleId, normalizeFlowRoleInput(input));
}

export async function updateLocodeFlowRole(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  input: Omit<FlowRole, 'moduleId'>,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.updateRole(moduleId, normalizeFlowRoleInput(input) as FlowRoleUpdateInput);
}

export async function deleteLocodeFlowRole(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  roleCode: string,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.deleteRole(moduleId, roleCode);
}

export async function listLocodeFlowOrganizes(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
): Promise<FlowOrganize[]> {
  const moduleId = resolveFlowModuleId(context);
  return (await api.listOrganizes(moduleId)).map((item) => ({ ...item }));
}

export async function createLocodeFlowOrganize(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  input: Omit<FlowOrganize, 'moduleId'>,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.createOrganize(moduleId, normalizeFlowOrganizeInput(input));
}

export async function updateLocodeFlowOrganize(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  input: Omit<FlowOrganize, 'moduleId'>,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.updateOrganize(moduleId, normalizeFlowOrganizeInput(input) as FlowOrganizeUpdateInput);
}

export async function deleteLocodeFlowOrganize(
  context: LocodeFlowCommandContext,
  api: LocodeFlowModuleApi,
  client: LocodeApiClient,
  roleCode: string,
): Promise<void> {
  const moduleId = await ensureFlowModuleId(context);
  await api.deleteOrganize(moduleId, roleCode);
}

export async function listLocodeFlowLogs(
  _context: LocodeFlowCommandContext,
  instanceApi: LocodeFlowInstanceApi | undefined,
  flowInstId: string,
): Promise<FlowLogEntry[]> {
  if (!instanceApi) {
    throw shellError(() => shellText('messages.theWorkflowInstanceApiIsNotInitialized'));
  }
  return await instanceApi.listFlowLogs(flowInstId);
}

export async function listLocodeFlowWarnings(
  _context: LocodeFlowCommandContext,
  instanceApi: LocodeFlowInstanceApi | undefined,
  flowInstId: string,
): Promise<FlowLogEntry[]> {
  if (!instanceApi) {
    throw shellError(() => shellText('messages.theWorkflowInstanceApiIsNotInitialized'));
  }
  return await instanceApi.listFlowWarnings(flowInstId);
}

export async function listLocodeFlowUserLogs(
  _context: LocodeFlowCommandContext,
  instanceApi: LocodeFlowInstanceApi | undefined,
  userCode: string,
): Promise<FlowLogEntry[]> {
  if (!instanceApi) {
    throw shellError(() => shellText('messages.theWorkflowInstanceApiIsNotInitialized'));
  }
  return await instanceApi.listFlowUserLogs(userCode);
}

export async function listLocodeFlowNodeLogs(
  _context: LocodeFlowCommandContext,
  instanceApi: LocodeFlowInstanceApi | undefined,
  flowInstId: string,
  nodeInstId: string,
): Promise<FlowLogEntry[]> {
  if (!instanceApi) {
    throw shellError(() => shellText('messages.theWorkflowInstanceApiIsNotInitialized'));
  }
  return await instanceApi.listFlowNodeLogs(flowInstId, nodeInstId);
}
