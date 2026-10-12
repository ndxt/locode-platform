import { LocodeBackendClient, LocodeBackendError } from './client.js';
import type { LocodeApplicationInfo } from './types.js';
import { createId, isRecord } from './utils.js';
import { createStageRecord, type StageRepository } from './stageRepository.js';
import type { ProjectGenerationSession } from './projectGeneration.js';

export interface LocodePermissionPower {
  optApiId: string;
  powerType: 'A' | 'M';
  optScopeCodes: string | null;
}

export interface LocodePermissionChange {
  optApiId: string;
  powerType: 'A' | 'M';
  granted: boolean;
  optScopeCodes?: string | null;
}

export interface LocodePermissionSnapshot {
  roleCode: string;
  applicationId: string;
  fingerprint: string;
  powers: LocodePermissionPower[];
}

export interface LocodePermissionStageInput {
  roleCode: string;
  expectedFingerprint: string;
  changes: LocodePermissionChange[];
}

export interface LocodePermissionCommitResult {
  stageId: string;
  status: 'completed' | 'uncertain';
  snapshot?: LocodePermissionSnapshot;
  replayed?: boolean;
  readbackOnly?: boolean;
  recovery?: { kind: 'read-before-retry'; roleCode: string; applicationId: string };
}

interface PermissionPlan {
  expectedGeneration: string;
  before: LocodePermissionSnapshot;
  after: LocodePermissionPower[];
  request: {
    expectedFingerprint: string;
    managedApiIds: string[];
    managedModuleIds: string[];
    powers: LocodePermissionPower[];
  };
}

interface PermissionServiceOptions {
  applicationId: string;
  client: LocodeBackendClient;
  stageRepository: StageRepository;
  authContextHash: string;
  projectGeneration: ProjectGenerationSession;
  getApplicationInfo(): Promise<LocodeApplicationInfo>;
}

/** Shares the native atomic M/A permission contract between browser tools and stdio. */
export class LocodePermissionService {
  constructor(private readonly options: PermissionServiceOptions) {}

  async readContext(roleCode?: string) {
    const application = await this.options.getApplicationInfo();
    if (application.applicationId !== this.options.applicationId || !application.topUnit)
      throw new Error('Permission application identity is missing or mismatched.');
    const app = encodeURIComponent(this.options.applicationId);
    const [rolesValue, modulesValue, apisValue, scopesValue] = await Promise.all([
      this.options.client.request(`/sys/power/application/${app}/roles`),
      this.options.client.request(`/app/module/list/${app}`),
      this.options.client.request(`/dde/info/application/${app}/permissions`),
      this.options.client.request(`/dde/optScope/application/${app}`),
    ]);
    const roles = requireList(rolesValue, 'roles').filter((role) => {
      const unbound = role.applicationId == null || role.applicationId === '';
      if (['public', 'anonymous'].includes(String(role.roleCode)))
        return role.roleType === 'F' && role.topUnit === 'system' && unbound;
      if (role.topUnit !== application.topUnit) return false;
      return (
        (role.roleType === 'S' && role.applicationId === this.options.applicationId) ||
        (role.roleType === 'D' && unbound)
      );
    });
    const modules = requireList(modulesValue, 'modules');
    const apis = requireList(apisValue, 'APIs');
    const dataScopes = requireList(scopesValue, 'data scopes');
    if (roleCode !== undefined && !roles.some((role) => role.roleCode === requireId(roleCode)))
      throw new Error('Role is not available in the current application.');
    return {
      application: {
        applicationId: this.options.applicationId,
        topUnit: application.topUnit,
        ...(application.appName ? { appName: application.appName } : {}),
        generation: this.options.projectGeneration.require(),
      },
      roles: roles.map((role) => ({ roleCode: requireId(role.roleCode), roleName: role.roleName })),
      modules: modules.map((module) => ({
        moduleId: requireId(module.moduleId),
        moduleName: module.moduleName,
      })),
      apis: apis.map((api) => ({
        optApiId: requireId(api.optApiId),
        optName: api.optName,
        moduleId: api.moduleId,
      })),
      dataScopes: dataScopes.map((scope) => ({
        optScopeCode: requireId(scope.optScopeCode),
        scopeName: scope.scopeName,
        moduleId: scope.moduleId,
      })),
      ...(roleCode === undefined ? {} : { snapshot: await this.readSnapshot(roleCode) }),
    };
  }

  async stage(input: LocodePermissionStageInput) {
    const roleCode = requireId(input.roleCode);
    const context = await this.readContext(roleCode);
    const before = context.snapshot!;
    if (!input.expectedFingerprint || before.fingerprint !== input.expectedFingerprint)
      throw new Error('Permission fingerprint changed; reread and review before staging.');
    if (!Array.isArray(input.changes) || input.changes.length === 0 || input.changes.length > 100)
      throw new Error('Supply between 1 and 100 explicit permission changes.');
    const moduleIds = new Set(context.modules.map((module) => module.moduleId));
    const apiIds = new Set(context.apis.map((api) => api.optApiId));
    const scopeCodes = new Set(context.dataScopes.map((scope) => scope.optScopeCode));
    const targets = new Set<string>();
    const powers: LocodePermissionPower[] = [];
    for (const change of input.changes) {
      const id = requireId(change.optApiId);
      if (targets.has(id)) throw new Error('Duplicate permission target.');
      targets.add(id);
      if (
        typeof change.granted !== 'boolean' ||
        !['A', 'M'].includes(change.powerType) ||
        !(change.powerType === 'A' ? apiIds : moduleIds).has(id)
      )
        throw new Error('Permission target does not belong to the selected application or kind.');
      if (change.powerType === 'M' && change.optScopeCodes != null)
        throw new Error('Menu permission must not carry a data scope.');
      if (change.granted) {
        if (
          change.powerType === 'A' &&
          (!Object.hasOwn(change, 'optScopeCodes') ||
            (change.optScopeCodes !== null && typeof change.optScopeCodes !== 'string'))
        )
          throw new Error('Granted API permission requires an explicit data scope.');
        const scope = typeof change.optScopeCodes === 'string' ? change.optScopeCodes.trim() : '';
        if (
          scope &&
          scope.toLowerCase() !== 'all' &&
          scope.split(',').some((code) => code.trim() && !scopeCodes.has(code.trim()))
        )
          throw new Error('Data scope is not available in the current application.');
        powers.push({
          optApiId: id,
          powerType: change.powerType,
          optScopeCodes: change.powerType === 'M' ? null : change.optScopeCodes!,
        });
      }
    }
    const after = sortPowers([
      ...before.powers.filter((power) => !targets.has(power.optApiId)),
      ...powers,
    ]);
    const plan: PermissionPlan = {
      expectedGeneration: this.options.projectGeneration.require(),
      before,
      after,
      request: {
        expectedFingerprint: before.fingerprint,
        managedApiIds: input.changes
          .filter((change) => change.powerType === 'A')
          .map((c) => c.optApiId),
        managedModuleIds: input.changes
          .filter((change) => change.powerType === 'M')
          .map((c) => c.optApiId),
        powers: sortPowers(powers),
      },
    };
    const stageId = createId('locode-permission-stage');
    await this.options.stageRepository.put(
      createStageRecord({
        id: stageId,
        kind: 'permission',
        applicationId: this.options.applicationId,
        authContextHash: this.options.authContextHash,
        payload: plan,
      }),
    );
    return {
      stageId,
      applicationId: this.options.applicationId,
      roleCode,
      expectedFingerprint: before.fingerprint,
      changes: input.changes,
      changed: !equalPowers(before.powers, after),
    };
  }

  async commit(stageId: string): Promise<LocodePermissionCommitResult> {
    return this.options.stageRepository.withLease(stageId, async () => {
      const stage = await this.options.stageRepository.get<
        PermissionPlan,
        LocodePermissionCommitResult
      >(stageId);
      if (
        !stage ||
        stage.kind !== 'permission' ||
        stage.applicationId !== this.options.applicationId ||
        stage.authContextHash !== this.options.authContextHash
      )
        throw new Error('Unknown or inaccessible permission stage.');
      if (stage.state === 'completed' && stage.result) return { ...stage.result, replayed: true };
      const plan = stage.payload;
      const uncertain = (): LocodePermissionCommitResult => ({
        stageId,
        status: 'uncertain',
        readbackOnly: true,
        recovery: {
          kind: 'read-before-retry',
          roleCode: plan.before.roleCode,
          applicationId: this.options.applicationId,
        },
      });
      const finishReadback = async (): Promise<LocodePermissionCommitResult> => {
        try {
          await this.options.getApplicationInfo();
          this.options.projectGeneration.frozen(plan.expectedGeneration);
          const snapshot = await this.readSnapshot(plan.before.roleCode);
          await this.options.getApplicationInfo();
          this.options.projectGeneration.frozen(plan.expectedGeneration);
          if (!equalPowers(snapshot.powers, plan.after)) return uncertain();
          const result: LocodePermissionCommitResult = { stageId, status: 'completed', snapshot };
          stage.state = 'completed';
          stage.result = result;
          stage.permissionWritePending = undefined;
          stage.updatedAt = new Date().toISOString();
          await this.options.stageRepository.update(stage);
          return result;
        } catch {
          return uncertain();
        }
      };
      // Persisted before PUT: later invocations can only observe, including after restart.
      if (stage.permissionWritePending === true) return finishReadback();
      if (stage.state !== 'pending')
        throw new Error('Permission stage requires a new reviewed plan.');
      if (Date.parse(stage.expiresAt) <= Date.now())
        throw new Error('Permission stage expired; reread and review a new plan.');
      await this.options.getApplicationInfo();
      this.options.projectGeneration.frozen(plan.expectedGeneration);
      const current = await this.readSnapshot(plan.before.roleCode);
      if (current.fingerprint !== plan.before.fingerprint)
        throw new Error('Permission fingerprint changed; preserve stage and review a new plan.');
      if (equalPowers(current.powers, plan.after)) return finishReadback();
      stage.state = 'running';
      stage.permissionWritePending = true;
      stage.preparedRequest = plan.request;
      stage.updatedAt = new Date().toISOString();
      await this.options.stageRepository.update(stage);
      try {
        await this.options.client.request(this.snapshotPath(plan.before.roleCode), {
          method: 'PUT',
          expectedGeneration: plan.expectedGeneration,
          body: plan.request,
        });
      } catch (error) {
        stage.error = error instanceof Error ? error.message : String(error);
        stage.updatedAt = new Date().toISOString();
        if (
          error instanceof LocodeBackendError &&
          (error.failureKind === 'business' || (error.httpStatus >= 400 && error.httpStatus < 500))
        ) {
          stage.state = 'failed';
          stage.permissionWritePending = undefined;
          await this.options.stageRepository.update(stage);
          throw error;
        }
        await this.options.stageRepository.update(stage);
      }
      return finishReadback();
    });
  }

  private snapshotPath(roleCode: string) {
    return `/sys/power/rolePower/${encodeURIComponent(requireId(roleCode))}/application/${encodeURIComponent(this.options.applicationId)}`;
  }

  private async readSnapshot(roleCode: string): Promise<LocodePermissionSnapshot> {
    const value = await this.options.client.request(this.snapshotPath(roleCode));
    if (
      !isRecord(value) ||
      value.roleCode !== roleCode ||
      value.applicationId !== this.options.applicationId ||
      typeof value.fingerprint !== 'string' ||
      !value.fingerprint ||
      !Array.isArray(value.powers)
    )
      throw new Error('Permission snapshot identity or completeness is invalid.');
    const targets = new Set<string>();
    const powers = value.powers.map((power): LocodePermissionPower => {
      if (!isRecord(power) || !['A', 'M'].includes(String(power.powerType)))
        throw new Error('Invalid permission snapshot item.');
      const id = requireId(power.optApiId);
      if (targets.has(id)) throw new Error('Duplicate permission snapshot target.');
      targets.add(id);
      if (power.optScopeCodes != null && typeof power.optScopeCodes !== 'string')
        throw new Error('Permission snapshot has an unknown data scope.');
      return {
        optApiId: id,
        powerType: power.powerType as 'A' | 'M',
        optScopeCodes: power.optScopeCodes ?? null,
      };
    });
    return {
      roleCode,
      applicationId: value.applicationId,
      fingerprint: value.fingerprint,
      powers: sortPowers(powers),
    };
  }
}

function requireId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim() !== value)
    throw new Error('A nonempty exact permission identity is required.');
  return value;
}

function requireList(value: unknown, name: string): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.some((item) => !isRecord(item)))
    throw new Error(`Complete ${name} inventory is required.`);
  return value;
}

function sortPowers(powers: LocodePermissionPower[]) {
  return [...powers].sort((a, b) => a.optApiId.localeCompare(b.optApiId));
}

function equalPowers(left: LocodePermissionPower[], right: LocodePermissionPower[]) {
  return JSON.stringify(sortPowers(left)) === JSON.stringify(sortPowers(right));
}
