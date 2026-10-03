import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// A01 test preparation only. This entry point never creates business artifacts,
// requirements, business tables/rows, workflow instances or model requests.
// Secrets are read in memory and are excluded from every receipt and input hash.
const PRIVATE_ROOT = 'C:/Users/codef/.locode/agent-acceptance-private';
const CONNECTION_FILE =
  'C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/connection-private.json';
const ACTOR_ROLES = ['developer', 'applicant', 'approver', 'unauthorized'];
export const PREPARATION_STEPS = ['allocate', 'app', 'module', 'roles', 'resource', 'verify'];
const now = () => new Date().toISOString();
const sha = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id22 = () => randomBytes(16).toString('base64url');
const roleId = () => `R${randomBytes(5).toString('hex').slice(0, 9)}`;
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
const q = (value) => encodeURIComponent(value);

class PreparationError extends Error {
  constructor(code, status = null, businessCode = null, rejected = false) {
    super(code);
    this.name = 'PreparationError';
    Object.assign(this, { code, status, businessCode, rejected });
  }
}

function assertEqual(actual, expected, code) {
  if (actual !== expected) throw new PreparationError(code);
}

function requireText(value, code) {
  if (typeof value !== 'string' || !value.trim()) throw new PreparationError(code);
  return value;
}

function rowArray(value) {
  if (!Array.isArray(value)) throw new PreparationError('NATIVE_ARRAY_REQUIRED');
  return value;
}

function pageRows(value) {
  if (!value || !Array.isArray(value.objList))
    throw new PreparationError('NATIVE_PAGE_REQUIRED');
  return value.objList;
}

function safeError(error) {
  // Never persist server error messages or arbitrary thrown objects: they may
  // contain connection properties, credentials, headers or SQL parameters.
  return {
    code: error instanceof PreparationError ? error.code : 'LOCAL_OR_TRANSPORT_FAILURE',
    httpStatus: error instanceof PreparationError ? error.status : null,
    businessCode: error instanceof PreparationError ? error.businessCode : null,
  };
}

function nativeReject(status, payload) {
  return (
    [400, 401, 403, 404, 409, 422].includes(status) ||
    [401, 403, 404, 409, 422, 611].includes(payload?.code) ||
    payload?.data?.status === 'rejected' ||
    payload?.status === 'rejected'
  );
}

export function applicationPermissionEvidence(power, applicationId, role) {
  if (!Array.isArray(power?.applications) || !power.userGroupRoles ||
      typeof power.userGroupRoles !== 'object')
    throw new PreparationError('USER_POWER_NATIVE_SHAPE_INVALID');
  // UserPowerInfo.applications projects explicit S-role memberships. The
  // independently created manager workgroup is projected in userGroupRoles.
  // A tenant/project administrator need not appear in the S-role app list.
  const explicitApplication = power.applications.includes(applicationId);
  const groupRole = power.userGroupRoles[applicationId]?.roleCode ?? null;
  return {
    explicitApplication,
    projectGroupRole: groupRole,
    hasExpectedPreparationAccess: role === 'developer'
      ? explicitApplication || ['manager', 'developer'].includes(groupRole)
      : explicitApplication,
    hasAnyFixtureAssociation: explicitApplication || groupRole !== null,
  };
}

export function validatePreparationManifest(manifest, connection, sessions) {
  assertEqual(manifest.kind, 'local_acceptance_manifest', 'ACTUAL_RUN_REQUIRED');
  requireText(manifest.runId, 'RUN_ID_REQUIRED');
  if (!/^[A-Za-z0-9_-]+$/.test(manifest.runId)) throw new PreparationError('INVALID_RUN_ID');
  if (!/^SHENBI_CHECK1003_[A-Z0-9_]+$/.test(manifest.namespace) || manifest.namespace.length > 32)
    throw new PreparationError('NEW_NAMESPACE_REQUIRED');
  assertEqual(manifest.environment.backendOrigin, 'http://localhost:8080', 'LOCALHOST_BACKEND_REQUIRED');
  assertEqual(manifest.environment.backendApiPrefix, '/apis', 'NATIVE_API_PREFIX_REQUIRED');
  assertEqual(manifest.environment.preflightResult, 'passed', 'A00_NOT_PASSED');
  assertEqual(manifest.environment.actualBackendProfile, 'local-mysql', 'LOCAL_PROFILE_REQUIRED');
  assertEqual(manifest.environment.actualMetadataDatabaseHost, '127.0.0.1', 'LOCAL_METADATA_REQUIRED');
  assertEqual(manifest.environment.actualMetadataDatabaseSchema, 'locotest', 'LOCOTEST_REQUIRED');
  assertEqual(connection.host, '127.0.0.1', 'LOCAL_CONNECTION_REQUIRED');
  assertEqual(connection.developmentDatabase, 'locotest', 'PRIVATE_METADATA_DATABASE_MISMATCH');
  assertEqual(manifest.resourceScope.expectedDatabaseKind, 'mysql', 'MYSQL_PREPARATION_ONLY');
  if (!Number.isInteger(connection.port) || connection.port < 1 || connection.port > 65535)
    throw new PreparationError('INVALID_DATABASE_PORT');
  requireText(connection.user, 'DATABASE_USER_REQUIRED');
  requireText(connection.password, 'DATABASE_PASSWORD_REQUIRED');
  const schema = manifest.resourceScope.actualBusinessDatabaseSchema;
  if (!/^shenbi_check_1003_[a-z0-9_]+$/.test(schema))
    throw new PreparationError('NEW_BUSINESS_SCHEMA_REQUIRED');
  if ((manifest.resourceScope.protectedExistingBusinessSchemas ?? []).includes(schema) ||
      schema === connection.businessDatabase || schema === 'locotest')
    throw new PreparationError('PROTECTED_DATABASE');
  const topUnit = requireText(manifest.environment.actualTopUnit, 'ACTUAL_TENANT_REQUIRED');
  for (const role of ACTOR_ROLES) {
    const actor = manifest.actors.find((item) => item.role === role);
    if (!actor || actor.loginResult !== 'passed') throw new PreparationError('A00_ACTORS_NOT_VERIFIED');
    requireText(sessions[role]?.token, 'PRIVATE_SESSION_REQUIRED');
    assertEqual(actor.userCode, sessions[role].userCode, 'ACTOR_IDENTITY_MISMATCH');
    assertEqual(actor.topUnit, topUnit, 'ACTOR_TENANT_MISMATCH');
    assertEqual(sessions[role].topUnit, topUnit, 'PRIVATE_SESSION_TENANT_MISMATCH');
  }
  assertEqual(manifest.actors.find((item) => item.role === 'developer').username,
    'codefan', 'AUTHORIZED_ADMIN_REQUIRED');
  if (new Set(ACTOR_ROLES.map((role) => sessions[role].userCode)).size !== 4)
    throw new PreparationError('FOUR_DISTINCT_ACTORS_REQUIRED');
}

export function buildDatabaseIntent(manifest, connection) {
  const schema = manifest.resourceScope.actualBusinessDatabaseSchema;
  const serviceUrl = `jdbc:mysql://${connection.host}:${connection.port}/${schema}` +
    '?useUnicode=true&characterEncoding=UTF-8&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=Asia%2FShanghai';
  return {
    serviceId: manifest.resourceScope.resourceId,
    serviceName: `${manifest.namespace}_DB`,
    topUnit: manifest.environment.actualTopUnit,
    serviceType: 'D',
    serviceUrl,
    username: connection.user,
    password: /^(encode:|cipher:|aescbc:)/.test(connection.password)
      ? connection.password
      : `encode:${Buffer.from(connection.password, 'utf8').toString('base64')}`,
    serviceDesc: `Isolated acceptance fixture ${manifest.runId}`,
  };
}

export async function createPreparation(manifestPath, options = {}) {
  const path = resolve(manifestPath);
  let manifest = await readJson(path);
  const originalIdentity = {
    runId: manifest.runId, namespace: manifest.namespace,
    caseId: manifest.caseId, environmentId: manifest.environmentId,
  };
  const connection = options.connection ?? await readJson(CONNECTION_FILE);
  const sessions = options.sessions ?? await readJson(`${PRIVATE_ROOT}/${manifest.runId}/sessions.json`);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  validatePreparationManifest(manifest, connection, sessions);
  const baseUrl = `${manifest.environment.backendOrigin}${manifest.environment.backendApiPrefix}`;
  const topUnit = manifest.environment.actualTopUnit;

  async function persist(change) {
    // Reload before each small patch. Other run files and manifest sections are
    // owned by the execution agent; no cached full manifest is written back.
    const current = await readJson(path);
    for (const [key, value] of Object.entries(originalIdentity))
      assertEqual(current[key], value, 'FROZEN_RUN_IDENTITY_CHANGED');
    change(current);
    const temporary = `${path}.prepare-${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(current, null, 2) + '\n', { mode: 0o600 });
    await rename(temporary, path);
    manifest = current;
  }

  async function request(route, { role = 'developer', method = 'GET', body, generation } = {}) {
    const headers = { 'x-auth-token': sessions[role].token, Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (generation !== undefined) headers['X-Project-Generation'] = generation;
    let response;
    try {
      response = await fetchImpl(baseUrl + route, {
        method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: 'error', signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new PreparationError('TRANSPORT_OUTCOME_UNKNOWN');
    }
    let payload;
    try { payload = await response.json(); }
    catch { throw new PreparationError('RESPONSE_UNREADABLE', response.status); }
    if (!response.ok || payload?.code !== 0)
      throw new PreparationError('NATIVE_REQUEST_REJECTED_OR_UNCERTAIN', response.status,
        typeof payload?.code === 'number' ? payload.code : null, nativeReject(response.status, payload));
    return payload.data;
  }

  async function generation() {
    const state = await request(`/app/info/resources/${q(manifest.resourceScope.applicationId)}/state`);
    if (!state || !/^(0|[1-9][0-9]*)$/.test(String(state.generation)))
      throw new PreparationError('PROJECT_GENERATION_READBACK_INVALID');
    return String(state.generation);
  }

  const operationByKey = (current, key) =>
    ['confirmedOperations', 'rejectedOperations', 'unknownOperations']
      .flatMap((field) => current[field] ?? []).find((item) => item.preparationKey === key);

  async function record(key, outcome, detail = {}) {
    await persist((current) => {
      let entry;
      for (const field of ['confirmedOperations', 'rejectedOperations', 'unknownOperations']) {
        current[field] ??= [];
        const index = current[field].findIndex((item) => item.preparationKey === key);
        if (index >= 0) [entry] = current[field].splice(index, 1);
      }
      if (!entry) throw new PreparationError('PREPARED_INTENT_MISSING');
      const field = outcome === 'confirmed' ? 'confirmedOperations'
        : outcome === 'rejected' ? 'rejectedOperations' : 'unknownOperations';
      current[field].push({ ...entry, ...detail, observedOutcome: outcome, observedAt: now() });
    });
  }

  async function mutate(key, route, safeIntent, body, readback, needsGeneration = false) {
    const previous = operationByKey(manifest, key);
    const before = await readback();
    if (before) {
      if (!previous) throw new PreparationError('UNATTRIBUTED_EXISTING_IDENTITY');
      assertEqual(previous.inputSha256, sha(safeIntent), 'PREPARED_INPUT_CHANGED');
      await record(key, 'confirmed', { recoveryReadOutcome: 'matched-native-readback', readback: before });
      return before;
    }
    // This applies to rejected receipts too. A new reviewed attempt requires an
    // explicit external resolution; this entry point never retries a mutation.
    if (previous) throw new PreparationError('PRIOR_OPERATION_NOT_RESOLVED_NO_REPOST');
    const frozenGeneration = needsGeneration ? await generation() : null;
    const intent = {
      intentId: `prep:${manifest.runId}:${key}`,
      preparationKey: key, operationKind: 'test-preparation',
      environmentId: manifest.environmentId, topUnit,
      applicationId: manifest.resourceScope.applicationId,
      actorUserCode: sessions.developer.userCode,
      inputSha256: sha(safeIntent), inputHashScope: 'credential-free-intent-projection',
      route, method: 'POST', safeIntent, frozenGeneration,
      preparedAt: now(), dispatchedAt: now(), observedOutcome: 'unknown',
      note: 'Persisted before dispatch; later invocation can GET original identity but never POST it again.',
    };
    await persist((current) => {
      if (operationByKey(current, key)) throw new PreparationError('CONCURRENT_INTENT_EXISTS');
      current.unknownOperations ??= [];
      current.unknownOperations.push(intent);
    });
    let failure;
    try {
      await request(route, { method: 'POST', body,
        ...(frozenGeneration === null ? {} : { generation: frozenGeneration }) });
    } catch (error) { failure = error; }
    let after;
    let readFailure;
    try { after = await readback(); } catch (error) { readFailure = error; }
    if (after) {
      await record(key, 'confirmed', {
        recoveryReadOutcome: 'matched-native-readback', readback: after,
        ...(failure ? { receiptDiagnostic: safeError(failure) } : {}),
      });
      return after;
    }
    const rejected = failure instanceof PreparationError && failure.rejected && !readFailure;
    await record(key, rejected ? 'rejected' : 'unknown', {
      recoveryReadOutcome: readFailure ? 'readback-unavailable' : 'original-target-absent',
      diagnostic: safeError(readFailure ?? failure),
    });
    throw new PreparationError(rejected ? 'PREPARATION_WRITE_REJECTED' : 'PREPARATION_WRITE_UNKNOWN_NO_REPOST');
  }

  async function identityPreflight() {
    for (const role of ACTOR_ROLES) {
      const user = await request('/sys/auth/currentUser', { role });
      const tenants = rowArray(await request('/sys/auth/userTenants', { role }));
      assertEqual(user?.userCode, sessions[role].userCode, 'CURRENT_USER_MISMATCH');
      if (!tenants.some((tenant) => tenant.topUnit === topUnit))
        throw new PreparationError('ACTOR_NOT_IN_ACTUAL_TENANT');
      const power = await request(`/sys/auth/userPower/${q(topUnit)}`, { role });
      if (role === 'developer' && !['tenantAdmin', 'tenantOwner'].includes(power?.userGroupRoles?.[topUnit]?.roleCode))
        throw new PreparationError('DEVELOPER_IS_NOT_TENANT_ADMIN');
    }
  }

  async function allocate() {
    await identityPreflight();
    await persist((current) => {
      const scope = current.resourceScope;
      if (current.frozen && (!scope.applicationId || !scope.moduleId || !scope.resourceId ||
          !scope.preparation?.roles)) throw new PreparationError('FROZEN_SCOPE_CANNOT_ALLOCATE');
      // Preserve a native ID already recorded by this run. New fixtures use the
      // namespace itself within the platform's 32-character application contract.
      scope.applicationId ??= current.namespace;
      if (!/^[A-Z0-9_]{1,32}$/.test(scope.applicationId))
        throw new PreparationError('FIXTURE_APPLICATION_ID_INVALID');
      scope.moduleId ??= id22();
      scope.resourceId ??= id22();
      if (!/^[A-Za-z0-9_-]{22}$/.test(scope.moduleId) || !/^[A-Za-z0-9_-]{22}$/.test(scope.resourceId))
        throw new PreparationError('PREALLOCATED_ID_INVALID');
      if ((scope.protectedExistingApplications ?? []).includes(scope.applicationId))
        throw new PreparationError('PROTECTED_APPLICATION');
      scope.actualDatabaseKind = 'mysql';
      scope.actualBusinessDatabaseHost = '127.0.0.1';
      scope.preparation ??= { namespace: current.namespace, roles: {}, allocatedAt: now() };
      assertEqual(scope.preparation.namespace, current.namespace, 'SCOPE_NAMESPACE_CHANGED');
      scope.preparation.roles ??= {};
      for (const role of ACTOR_ROLES.slice(0, 3)) {
        scope.preparation.roles[role] ??= {
          roleCode: roleId(), roleName: `${current.namespace}_${role.toUpperCase()}`,
          userCode: sessions[role].userCode,
        };
        assertEqual(scope.preparation.roles[role].userCode, sessions[role].userCode, 'ROLE_ACTOR_CHANGED');
        assertEqual(scope.preparation.roles[role].roleName,
          `${current.namespace}_${role.toUpperCase()}`, 'ROLE_NAMESPACE_CHANGED');
        if (!/^R[A-Za-z0-9]{9}$/.test(scope.preparation.roles[role].roleCode))
          throw new PreparationError('PREALLOCATED_ROLE_ID_INVALID');
      }
      scope.allowedWriteTargets ??= [];
      for (const target of [`application:${scope.applicationId}`, `module:${scope.moduleId}`,
        `data-service:${scope.resourceId}`, `schema:${scope.actualBusinessDatabaseSchema}`])
        if (!scope.allowedWriteTargets.includes(target)) scope.allowedWriteTargets.push(target);
      scope.allowedPermissionChanges ??= [];
      for (const role of ACTOR_ROLES.slice(0, 3)) {
        const allowed = { namespace: current.namespace, applicationId: scope.applicationId,
          role, ...scope.preparation.roles[role], roleType: 'S',
          modulePermission: role === 'developer' ? null : scope.moduleId,
          apiPermissions: 'Requires independently observed native IDs and later explicit fixture preparation',
        };
        if (!scope.allowedPermissionChanges.some((item) => item?.roleCode === allowed.roleCode))
          scope.allowedPermissionChanges.push(allowed);
      }
    });
    return { step: 'allocate', result: 'confirmed', applicationId: manifest.resourceScope.applicationId,
      moduleId: manifest.resourceScope.moduleId, resourceId: manifest.resourceScope.resourceId };
  }

  async function readApplication() {
    const rows = await request(`/app/info?topUnit=${q(topUnit)}&applicationId=${q(manifest.resourceScope.applicationId)}&pageNo=1&pageSize=-1`);
    const matches = pageRows(rows).filter((item) => item.applicationId === manifest.resourceScope.applicationId);
    if (!matches.length) return null;
    if (matches.length !== 1) throw new PreparationError('APPLICATION_ID_AMBIGUOUS');
    const app = await request(`/app/info/detail/${q(manifest.resourceScope.applicationId)}`);
    assertEqual(app.applicationId, manifest.resourceScope.applicationId, 'APPLICATION_ID_MISMATCH');
    assertEqual(app.appName, manifest.namespace, 'APPLICATION_NAME_MISMATCH');
    assertEqual(app.topUnit, topUnit, 'APPLICATION_TENANT_MISMATCH');
    assertEqual(app.appStatus, 'T', 'APPLICATION_NOT_ACTIVE');
    assertEqual(app.creator, sessions.developer.userCode, 'APPLICATION_CREATOR_MISMATCH');
    const modules = rowArray(await request(`/app/module/list/${q(app.applicationId)}`));
    const commonRows = modules.filter((item) => item.applicationId === app.applicationId && item.moduleType === 'C');
    const common = commonRows[0];
    if (commonRows.length !== 1 || !common?.moduleId || common.moduleId.length > 32)
      throw new PreparationError('DEFAULT_COMMON_MODULE_MISSING');
    const manager = await request(`/app/info/manager/${q(app.applicationId)}`);
    assertEqual(manager?.userCode, sessions.developer.userCode, 'PROJECT_MANAGER_MISMATCH');
    return { applicationId: app.applicationId, appName: app.appName, topUnit: app.topUnit,
      appStatus: app.appStatus, projectIdentity: app.projectIdentity,
      generation: String(app.generation), defaultModuleId: common.moduleId,
      projectManager: manager.userCode };
  }

  async function application() {
    const body = { applicationId: manifest.resourceScope.applicationId,
      appName: manifest.namespace, topUnit, appType: 'L',
      projectManager: sessions.developer.userCode,
      applicationDesc: `Isolated Agent acceptance ${manifest.runId}` };
    if (body.applicationId.length > 32) throw new PreparationError('FIXTURE_APPLICATION_ID_INVALID');
    await mutate(`application-create:${body.applicationId}`, '/app/info', body, body, readApplication);
    return { step: 'app', result: 'confirmed' };
  }

  async function readModule() {
    const rows = rowArray(await request(`/app/module/list/${q(manifest.resourceScope.applicationId)}`));
    const item = rows.find((row) => row.moduleId === manifest.resourceScope.moduleId);
    if (!item) return null;
    for (const [field, expected] of Object.entries({ applicationId: manifest.resourceScope.applicationId,
      moduleName: `${manifest.namespace}_EVALUATION`, moduleType: 'O', moduleId: manifest.resourceScope.moduleId }))
      assertEqual(item[field], expected, 'MODULE_READBACK_MISMATCH');
    return { moduleId: item.moduleId, applicationId: item.applicationId,
      moduleName: item.moduleName, moduleType: item.moduleType };
  }

  async function module() {
    await readApplication();
    const body = { applicationId: manifest.resourceScope.applicationId,
      moduleId: manifest.resourceScope.moduleId, moduleName: `${manifest.namespace}_EVALUATION`,
      moduleType: 'O', preModuleId: '', isInToolbar: 'F',
      moduleDesc: `Isolated Agent acceptance ${manifest.runId}` };
    await mutate('module-create', '/app/module', body, body, readModule, true);
    return { step: 'module', result: 'confirmed' };
  }

  async function readService() {
    const item = await request(`/res/service/${q(manifest.resourceScope.resourceId)}`);
    if (!item) return null;
    const expected = buildDatabaseIntent(manifest, connection);
    for (const field of ['serviceId', 'serviceName', 'topUnit', 'serviceType', 'serviceUrl'])
      assertEqual(item[field], expected[field], 'SERVICE_READBACK_MISMATCH');
    assertEqual(item.username, expected.username, 'SERVICE_DATABASE_USER_MISMATCH');
    return { serviceId: item.serviceId, serviceName: item.serviceName, topUnit: item.topUnit,
      serviceType: item.serviceType, host: '127.0.0.1', schema: manifest.resourceScope.actualBusinessDatabaseSchema };
  }

  async function readResourceBinding() {
    const result = await request(`/app/info/resources/services/${q(manifest.resourceScope.applicationId)}?pageNo=1&pageSize=-1`);
    const rows = pageRows(result);
    const match = rows.find((item) => item.serviceId === manifest.resourceScope.resourceId);
    if (!match) return null;
    if (rows.length !== 1) throw new PreparationError('FIXTURE_HAS_UNEXPECTED_RESOURCES');
    await readService();
    // This native list returns DataService rows, not associationType/asDefault.
    // Successful readback establishes membership; do not claim nonexistent fields.
    return { applicationId: manifest.resourceScope.applicationId,
      resourceId: manifest.resourceScope.resourceId, bindingObserved: true,
      associationTypeReadback: 'not-projected-by-native-list' };
  }

  async function service() {
    // Creating a DataService for a nonexistent schema would be an avoidable
    // partial preparation write. The execution agent records the successful,
    // empty-schema readback after the separate controlled MySQL preparation.
    const databasePreparation = manifest.resourceScope.databasePreparation;
    if (databasePreparation?.result !== 'passed' || databasePreparation.empty !== true ||
        databasePreparation.schema !== manifest.resourceScope.actualBusinessDatabaseSchema ||
        !databasePreparation.evidenceRef)
      throw new PreparationError('EMPTY_BUSINESS_SCHEMA_PREPARATION_PENDING_NO_DISPATCH');
    const body = buildDatabaseIntent(manifest, connection);
    const safe = { serviceId: body.serviceId, serviceName: body.serviceName, topUnit,
      serviceType: 'D', host: '127.0.0.1', port: connection.port,
      schema: manifest.resourceScope.actualBusinessDatabaseSchema };
    await mutate('service-create', '/res/service', safe, body, readService);
    const physical = rowArray(await request(`/res/meta/database/${q(body.serviceId)}`));
    if (!manifest.resourceScope.preparation.emptyDatabaseBaseline && physical.length)
      throw new PreparationError('BUSINESS_SCHEMA_NOT_EMPTY');
    if (!manifest.resourceScope.preparation.emptyDatabaseBaseline)
      await persist((current) => {
        current.resourceScope.preparation.emptyDatabaseBaseline = {
          resourceId: body.serviceId, schema: safe.schema,
          physicalTableCount: 0, observedAt: now(), source: `/res/meta/database/${body.serviceId}`,
        };
      });
    const binding = { applicationId: manifest.resourceScope.applicationId,
      resourceId: body.serviceId, topUnit, resourceType: '1', associationType: 'W', asDefault: 'T' };
    await mutate('application-resource-bind', '/app/info/resources', binding, binding, readResourceBinding, true);
    return { step: 'resource', result: 'confirmed' };
  }

  async function userRoles(role) {
    return rowArray(await request(`/sys/power/userRole/${q(sessions[role].userCode)}?topUnit=${q(topUnit)}`));
  }

  async function readRole(role) {
    const target = manifest.resourceScope.preparation.roles[role];
    const item = await request(`/sys/power/role/${q(target.roleCode)}?topUnit=${q(topUnit)}`);
    if (!item) return null;
    for (const [field, expected] of Object.entries({ roleCode: target.roleCode,
      roleName: target.roleName, roleType: 'S', topUnit, applicationId: manifest.resourceScope.applicationId }))
      assertEqual(item[field], expected, 'ROLE_READBACK_MISMATCH');
    return { roleCode: item.roleCode, roleName: item.roleName, roleType: item.roleType,
      applicationId: item.applicationId, topUnit: item.topUnit };
  }

  async function readUserRole(role) {
    const target = manifest.resourceScope.preparation.roles[role];
    const row = (await userRoles(role)).find((item) => item.roleCode === target.roleCode);
    if (!row) return null;
    assertEqual(row.userCode, target.userCode, 'USER_ROLE_ACTOR_MISMATCH');
    assertEqual(row.topUnit, topUnit, 'USER_ROLE_TENANT_MISMATCH');
    const members = rowArray(await request(`/sys/power/roleUser/${q(target.roleCode)}?topUnit=${q(topUnit)}`));
    if (members.length !== 1 || members[0].userCode !== target.userCode)
      throw new PreparationError('FIXTURE_ROLE_NOT_EXCLUSIVE');
    return { roleCode: target.roleCode, userCode: target.userCode, topUnit, memberCount: 1 };
  }

  async function rolePowers(role) {
    return rowArray(await request(`/sys/power/rolePower/${q(manifest.resourceScope.preparation.roles[role].roleCode)}?topUnit=${q(topUnit)}`));
  }

  async function roles() {
    await identityPreflight();
    if (!await readModule()) throw new PreparationError('MODULE_PREPARATION_REQUIRED');
    if (!manifest.resourceScope.preparation.actorRolesBaseline) {
      const baseline = {};
      for (const role of ACTOR_ROLES)
        baseline[role] = (await userRoles(role)).map((item) => item.roleCode).sort();
      await persist((current) => { current.resourceScope.preparation.actorRolesBaseline = baseline; });
    }
    for (const role of ACTOR_ROLES.slice(0, 3)) {
      const target = manifest.resourceScope.preparation.roles[role];
      const body = { roleCode: target.roleCode, roleName: target.roleName, roleType: 'S', topUnit,
        applicationId: manifest.resourceScope.applicationId,
        roleDesc: `Isolated acceptance ${manifest.runId}; actor ${role}` };
      await mutate(`role-create-${role}`, '/sys/power/role', body, body, () => readRole(role), true);
      const membership = { roleCode: target.roleCode, userCode: target.userCode, topUnit,
        changeDesc: `Isolated acceptance ${manifest.runId}` };
      await mutate(`user-role-add-${role}`, '/sys/power/userRole', membership, membership,
        () => readUserRole(role));
      if (role === 'developer') continue; // Already the fixture's project manager.
      const power = { roleCode: target.roleCode, optApiId: manifest.resourceScope.moduleId,
        powerType: 'M' };
      await mutate(`module-power-v2-${role}`, `/sys/power/rolePower?topUnit=${q(topUnit)}`,
        power, power, async () => {
          const powers = await rolePowers(role);
          const match = powers.find((item) => item.powerType === 'M' && item.optApiId === power.optApiId);
          if (!match) return null;
          return { roleCode: target.roleCode, powerType: 'M', optApiId: power.optApiId };
        }, true);
    }
    await verifyActors();
    return { step: 'roles', result: 'confirmed', businessApiPermissions: 'not-yet-allocated' };
  }

  async function verifyActors() {
    const baseline = manifest.resourceScope.preparation.actorRolesBaseline;
    if (!baseline) throw new PreparationError('ACTOR_BASELINE_MISSING');
    const evidence = {};
    for (const role of ACTOR_ROLES) {
      const observed = (await userRoles(role)).map((item) => item.roleCode).sort();
      const expected = role === 'unauthorized' ? baseline[role]
        : [...new Set([...baseline[role], manifest.resourceScope.preparation.roles[role].roleCode])].sort();
      assert.deepEqual(observed, expected, 'Existing actor roles changed outside fixture');
      const power = await request(`/sys/auth/userPower/${q(topUnit)}`, { role });
      const access = applicationPermissionEvidence(power, manifest.resourceScope.applicationId, role);
      if (role === 'unauthorized' && access.hasAnyFixtureAssociation)
        throw new PreparationError('U_HAS_FIXTURE_APPLICATION_ACCESS');
      if (role !== 'unauthorized' && !access.hasExpectedPreparationAccess)
        throw new PreparationError('FIXTURE_APPLICATION_PERMISSION_NOT_VISIBLE');
      if (role !== 'unauthorized') {
        await readRole(role);
        if (!await readUserRole(role)) throw new PreparationError('FIXTURE_MEMBERSHIP_MISSING');
        const powers = await rolePowers(role);
        const expectedCount = role === 'developer' ? 0 : 1;
        if (powers.length !== expectedCount || powers.some((item) => item.powerType !== 'M' ||
            item.optApiId !== manifest.resourceScope.moduleId || (item.optScopeCodes ?? '') !== ''))
          throw new PreparationError('UNEXPECTED_FIXTURE_ROLE_POWER');
      }
      evidence[role] = { observedAt: now(), phase: 'A01-test-preparation',
        roleCode: role === 'unauthorized' ? null : manifest.resourceScope.preparation.roles[role].roleCode,
        applicationId: manifest.resourceScope.applicationId,
        fixtureApplicationObserved: access.explicitApplication,
        fixtureProjectGroupRoleObserved: access.projectGroupRole,
        preparationAccessObserved: role === 'unauthorized'
          ? !access.hasAnyFixtureAssociation : access.hasExpectedPreparationAccess,
        originalRoleMembershipPreserved: true,
        businessApiPermissions: 'not-yet-allocated', businessPermissionAcceptance: 'unverified',
        unauthorizedGranted: false };
    }
    await persist((current) => {
      for (const actor of current.actors) {
        if (!evidence[actor.role]) continue;
        actor.permissionEvidence ??= [];
        actor.permissionEvidence.push(evidence[actor.role]);
      }
    });
  }

  async function verify() {
    const applicationReadback = await readApplication();
    const moduleReadback = await readModule();
    const serviceReadback = await readService();
    const bindingReadback = await readResourceBinding();
    if (!applicationReadback || !moduleReadback || !serviceReadback || !bindingReadback)
      throw new PreparationError('PREPARATION_READBACK_INCOMPLETE');
    await verifyActors();
    const snapshot = await request(`/app/workspace/${q(manifest.resourceScope.applicationId)}/snapshot`);
    await persist((current) => {
      current.resourceScope.preparation.readback = {
        observedAt: now(), application: applicationReadback, module: moduleReadback,
        service: serviceReadback, binding: bindingReadback,
        workspaceRevision: snapshot.revision, workspaceMode: snapshot.mode ?? null,
        workspaceNodeIds: Array.isArray(snapshot.nodes) ? snapshot.nodes.map((item) => item.id) : [],
        result: 'confirmed', businessArtifactsCreatedByPreparation: 0,
      };
    });
    return { step: 'verify', result: 'confirmed', businessAcceptance: 'unverified' };
  }

  const steps = { allocate, app: application, module, resource: service, roles, verify };
  return {
    async run(step = 'all') {
      const selection = step === 'all' ? PREPARATION_STEPS : [step];
      for (const item of selection) {
        if (!steps[item]) throw new PreparationError('UNKNOWN_PREPARATION_STEP');
        if (item !== 'allocate' && !manifest.resourceScope.preparation?.roles) {
          const allocation = await allocate();
          options.onProgress?.(allocation);
        }
        const result = await steps[item]();
        options.onProgress?.(result);
      }
      return { runId: manifest.runId, applicationId: manifest.resourceScope.applicationId,
        moduleId: manifest.resourceScope.moduleId, resourceId: manifest.resourceScope.resourceId,
        result: 'confirmed', businessAcceptance: 'unverified' };
    },
    steps,
  };
}

async function main() {
  const manifestPath = process.argv[2];
  if (!manifestPath || (process.argv.length !== 3 &&
      !(process.argv.length === 5 && process.argv[3] === '--step')))
    throw new PreparationError('USAGE_NODE_PREPARE_RESOURCES_MANIFEST_OPTIONAL_STEP');
  const step = process.argv[4] ?? 'all';
  const path = resolve(manifestPath);
  const lockPath = resolve(dirname(path), '.prepare-resources.lock');
  const lock = await open(lockPath, 'wx');
  try {
    const preparation = await createPreparation(path, { onProgress: (result) => {
      console.log(JSON.stringify(result));
    } });
    console.log(JSON.stringify(await preparation.run(step)));
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    console.error(JSON.stringify({ result: 'stopped', ...safeError(error) }));
    process.exitCode = 1;
  });
}
