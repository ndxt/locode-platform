import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  applicationPermissionEvidence,
  createPreparation,
  validatePreparationManifest,
} from './prepare-resources.mjs';

// Pure fake-transport tests. No real sessions, private files, model requests,
// database connections or local server requests are used by this suite.
const connection = { host: '127.0.0.1', port: 3306, user: 'mock-user',
  password: 'synthetic-fixture-only', developmentDatabase: 'locotest', businessDatabase: 'testapp' };
const actorRoles = ['developer', 'applicant', 'approver', 'unauthorized'];
const sessions = Object.fromEntries(actorRoles.map((role, index) => [role, {
  token: `synthetic-session-${index}`, userCode: `mock-user-${index}`, topUnit: 'mock-tenant',
}]));
const envelope = (data, code = 0, status = 200) => ({
  ok: status >= 200 && status < 300, status, async json() { return { code, data }; },
});

async function fixture(t, transport, overrides = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'shenbi-preparation-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const manifestPath = join(directory, 'run-manifest.json');
  const manifest = {
    kind: 'local_acceptance_manifest', runId: 'local-mock-6fb2', namespace: 'SHENBI_CHECK1003_MOCK',
    caseId: 'MOCK', environmentId: 'mock-local', frozen: false,
    environment: { backendOrigin: 'http://localhost:8080', backendApiPrefix: '/apis',
      preflightResult: 'passed', actualBackendProfile: 'local-mysql',
      actualMetadataDatabaseHost: '127.0.0.1', actualMetadataDatabaseSchema: 'locotest',
      actualTopUnit: 'mock-tenant' },
    resourceScope: { applicationId: null, moduleId: null, resourceId: null,
      expectedDatabaseKind: 'mysql', actualBusinessDatabaseSchema: 'shenbi_check_1003_mock',
      protectedExistingApplications: ['TestDB', 'B', 'C'], protectedExistingBusinessSchemas: ['testapp'],
      allowedWriteTargets: [], allowedPermissionChanges: [] },
    actors: actorRoles.map((role) => ({ role, username: role === 'developer' ? 'codefan' : role,
      userCode: sessions[role].userCode, topUnit: 'mock-tenant', loginResult: 'passed' })),
    confirmedOperations: [], rejectedOperations: [], unknownOperations: [],
    cost: { rootOwnedSentinel: 41 }, requirementResults: [{ id: 'R01', result: 'unverified' }],
  };
  Object.assign(manifest, overrides, {
    environment: { ...manifest.environment, ...overrides.environment },
    resourceScope: { ...manifest.resourceScope, ...overrides.resourceScope },
  });
  await writeFile(manifestPath, JSON.stringify(manifest));
  const calls = [];
  const fetchImpl = async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'http://localhost:8080');
    const route = parsed.pathname.replace(/^\/apis/, '');
    calls.push({ route, method: options.method });
    const role = actorRoles.find((item) => sessions[item].token === options.headers['x-auth-token']);
    if (route === '/sys/auth/currentUser') return envelope({ userCode: sessions[role].userCode });
    if (route === '/sys/auth/userTenants') return envelope([{ topUnit: 'mock-tenant' }]);
    if (route === '/sys/auth/userPower/mock-tenant') return envelope({ applications: [],
      userGroupRoles: { 'mock-tenant': { roleCode: role === 'developer' ? 'tenantAdmin' : 'tenantMember' } } });
    return transport({ route, options, parsed, manifest });
  };
  const create = () => createPreparation(manifestPath, { connection, sessions, fetchImpl });
  const read = async () => JSON.parse(await readFile(manifestPath, 'utf8'));
  return { create, read, calls, manifest, manifestPath };
}

for (const businessCode of [401, 403, 611]) {
  test(`HTTP 200 business ${businessCode} is a rejected receipt and is never reposted`, async (t) => {
    const instance = await fixture(t, ({ route, options }) => {
      if (route === '/app/info' && options.method === 'GET') return envelope({ objList: [] });
      if (route === '/app/info' && options.method === 'POST') return envelope(null, businessCode);
      throw new Error('Unexpected fake route');
    });
    await assert.rejects((await instance.create()).run('app'), /PREPARATION_WRITE_REJECTED/);
    let saved = await instance.read();
    assert.equal(saved.rejectedOperations.length, 1);
    assert.equal(saved.unknownOperations.length, 0);
    assert.equal(saved.rejectedOperations[0].diagnostic.businessCode, businessCode);
    await assert.rejects((await instance.create()).run('app'), /PRIOR_OPERATION_NOT_RESOLVED_NO_REPOST/);
    assert.equal(instance.calls.filter((item) => item.method === 'POST').length, 1);
    saved = await instance.read();
    assert.deepEqual(saved.cost, instance.manifest.cost);
    assert.deepEqual(saved.requirementResults, instance.manifest.requirementResults);
    assert.ok(!JSON.stringify(saved).includes('synthetic-session'));
    assert.ok(!JSON.stringify(saved).includes(connection.password));
  });
}

for (const businessCode of [500, 800]) {
  test(`business ${businessCode} stays unknown when the original target cannot be confirmed`, async (t) => {
    const instance = await fixture(t, ({ route, options }) => {
      if (route === '/app/info' && options.method === 'GET') return envelope({ objList: [] });
      if (route === '/app/info' && options.method === 'POST') return envelope(null, businessCode);
      throw new Error('Unexpected fake route');
    });
    await assert.rejects((await instance.create()).run('app'), /PREPARATION_WRITE_UNKNOWN_NO_REPOST/);
    const saved = await instance.read();
    assert.equal(saved.unknownOperations.length, 1);
    assert.equal(saved.rejectedOperations.length, 0);
    await assert.rejects((await instance.create()).run('app'), /PRIOR_OPERATION_NOT_RESOLVED_NO_REPOST/);
    assert.equal(instance.calls.filter((item) => item.method === 'POST').length, 1);
  });
}

test('a lost receipt is recovered by the original native identity without a second POST', async (t) => {
  let application;
  const instance = await fixture(t, ({ route, options }) => {
    if (route === '/app/info' && options.method === 'GET')
      return envelope({ objList: application ? [application] : [] });
    if (route === '/app/info' && options.method === 'POST') {
      application = { ...JSON.parse(options.body), appStatus: 'T',
        creator: sessions.developer.userCode, projectIdentity: 'mock-project-identity', generation: '0' };
      throw new Error('Synthetic lost transport receipt');
    }
    if (route === `/app/info/detail/${application?.applicationId}`) return envelope(application);
    if (route === `/app/module/list/${application?.applicationId}`) return envelope([
      { applicationId: application.applicationId, moduleId: `${application.applicationId}_common`, moduleType: 'C' },
    ]);
    if (route === `/app/info/manager/${application?.applicationId}`)
      return envelope({ userCode: sessions.developer.userCode });
    throw new Error('Unexpected fake route');
  });
  await (await instance.create()).run('app');
  const saved = await instance.read();
  assert.equal(saved.confirmedOperations.length, 1);
  assert.equal(saved.unknownOperations.length, 0);
  assert.equal(saved.confirmedOperations[0].readback.defaultModuleId,
    `${saved.resourceScope.applicationId}_common`);
  await (await instance.create()).run('app');
  assert.equal(instance.calls.filter((item) => item.method === 'POST').length, 1);
});

for (const [applicationId, commonModuleId] of [
  ['SC6FB2', 'SC6FB2_common'],
  ['A'.repeat(32), 'C'.repeat(32)],
]) {
  test(`native application identity of length ${applicationId.length} survives allocation and readback`, async (t) => {
    let application;
    const instance = await fixture(t, ({ route, options }) => {
      if (route === '/app/info' && options.method === 'GET')
        return envelope({ objList: application ? [application] : [] });
      if (route === '/app/info' && options.method === 'POST') {
        const body = JSON.parse(options.body);
        assert.equal(body.applicationId, applicationId);
        application = { ...body, appStatus: 'T', creator: sessions.developer.userCode,
          projectIdentity: 'mock-project-identity', generation: '0' };
        return envelope(application);
      }
      if (route === `/app/info/detail/${applicationId}`) return envelope(application);
      if (route === `/app/module/list/${applicationId}`) return envelope([
        { applicationId, moduleId: commonModuleId, moduleType: 'C' },
      ]);
      if (route === `/app/info/manager/${applicationId}`)
        return envelope({ userCode: sessions.developer.userCode });
      throw new Error('Unexpected fake route');
    }, { resourceScope: { applicationId } });
    await (await instance.create()).run('app');
    const saved = await instance.read();
    assert.equal(saved.resourceScope.applicationId, applicationId);
    assert.equal(saved.confirmedOperations.length, 1);
    assert.equal(saved.confirmedOperations[0].readback.defaultModuleId, commonModuleId);
    assert.ok(saved.confirmedOperations[0].readback.defaultModuleId.length <= 32);
    assert.equal(instance.calls.filter((item) => item.method === 'POST').length, 1);
    assert.deepEqual(saved.cost, instance.manifest.cost);
    assert.deepEqual(saved.requirementResults, instance.manifest.requirementResults);
  });
}

test('a 33-character application identity is rejected before a business POST', async (t) => {
  const instance = await fixture(t, () => { throw new Error('No business request is permitted'); },
    { resourceScope: { applicationId: 'A'.repeat(33) } });
  await assert.rejects((await instance.create()).run('app'), /FIXTURE_APPLICATION_ID_INVALID/);
  assert.equal(instance.calls.filter((item) => item.method === 'POST').length, 0);
  const saved = await instance.read();
  assert.equal(saved.resourceScope.applicationId, 'A'.repeat(33));
  assert.equal(saved.confirmedOperations.length, 0);
  assert.equal(saved.rejectedOperations.length, 0);
  assert.equal(saved.unknownOperations.length, 0);
});

test('module permission sends the native M payload under a new key and preserves the old rejection', async (t) => {
  const applicationId = 'SC6FB2';
  const moduleId = 'M'.repeat(22);
  const rejectedLegacy = { preparationKey: 'module-power-applicant', observedOutcome: 'rejected',
    safeIntent: { roleCode: 'legacy-role', optApiId: moduleId, optScopeCodes: 'F' },
    diagnostic: { businessCode: 403 } };
  const nativeRoles = new Map();
  const nativeMemberships = new Map();
  const modulePowerBodies = [];
  const instance = await fixture(t, ({ route, options, manifest }) => {
    if (route === `/app/module/list/${applicationId}`) return envelope([
      { applicationId, moduleId, moduleName: `${manifest.namespace}_EVALUATION`, moduleType: 'O' },
    ]);
    if (route === `/app/info/resources/${applicationId}/state`) return envelope({ generation: '0' });
    if (route === '/sys/power/role' && options.method === 'POST') {
      const role = JSON.parse(options.body);
      nativeRoles.set(role.roleCode, role);
      return envelope(role);
    }
    if (route.startsWith('/sys/power/role/'))
      return envelope(nativeRoles.get(route.slice('/sys/power/role/'.length)) ?? null);
    if (route === '/sys/power/userRole' && options.method === 'POST') {
      const membership = JSON.parse(options.body);
      nativeMemberships.set(membership.roleCode, membership);
      return envelope(membership);
    }
    if (route.startsWith('/sys/power/userRole/')) {
      const userCode = route.slice('/sys/power/userRole/'.length);
      return envelope([...nativeMemberships.values()].filter((item) => item.userCode === userCode));
    }
    if (route.startsWith('/sys/power/roleUser/')) {
      const membership = nativeMemberships.get(route.slice('/sys/power/roleUser/'.length));
      return envelope(membership ? [membership] : []);
    }
    if (route.startsWith('/sys/power/rolePower/')) return envelope([]);
    if (route === '/sys/power/rolePower' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      assert.equal(body.powerType, 'M');
      assert.equal(body.optApiId, moduleId);
      assert.equal(Object.hasOwn(body, 'optScopeCodes'), false);
      assert.deepEqual(Object.keys(body).sort(), ['optApiId', 'powerType', 'roleCode']);
      modulePowerBodies.push(body);
      return envelope(null, 403);
    }
    throw new Error('Unexpected fake route');
  }, { resourceScope: { applicationId, moduleId }, rejectedOperations: [rejectedLegacy] });
  await assert.rejects((await instance.create()).run('roles'), /PREPARATION_WRITE_REJECTED/);
  let saved = await instance.read();
  assert.equal(modulePowerBodies.length, 1);
  const targetRole = saved.resourceScope.preparation.roles.applicant.roleCode;
  assert.equal(modulePowerBodies[0].roleCode, targetRole);
  assert.deepEqual(saved.rejectedOperations.find((item) =>
    item.preparationKey === 'module-power-applicant'), rejectedLegacy);
  const rejected = saved.rejectedOperations.find((item) =>
    item.preparationKey === 'module-power-v2-applicant');
  assert.ok(rejected);
  assert.equal(rejected.observedOutcome, 'rejected');
  assert.equal(rejected.diagnostic.businessCode, 403);
  assert.deepEqual(rejected.safeIntent, modulePowerBodies[0]);
  assert.equal(saved.unknownOperations.length, 0);
  await assert.rejects((await instance.create()).run('roles'), /PRIOR_OPERATION_NOT_RESOLVED_NO_REPOST/);
  assert.equal(modulePowerBodies.length, 1);
  saved = await instance.read();
  assert.deepEqual(saved.rejectedOperations.find((item) =>
    item.preparationKey === 'module-power-applicant'), rejectedLegacy);
  assert.deepEqual(saved.cost, instance.manifest.cost);
  assert.deepEqual(saved.requirementResults, instance.manifest.requirementResults);
});

test('pending empty-schema preparation performs no resource or binding dispatch', async (t) => {
  const instance = await fixture(t, () => { throw new Error('No resource request is permitted'); });
  await (await instance.create()).run('allocate');
  const callsBefore = instance.calls.length;
  await assert.rejects((await instance.create()).run('resource'),
    /EMPTY_BUSINESS_SCHEMA_PREPARATION_PENDING_NO_DISPATCH/);
  assert.equal(instance.calls.length, callsBefore);
  assert.equal(instance.calls.filter((item) => item.method === 'POST').length, 0);
});

test('developer manager access is independent of the explicit S-role application list', () => {
  const power = { applications: [], userGroupRoles: { fixture: { roleCode: 'manager' } } };
  const developer = applicationPermissionEvidence(power, 'fixture', 'developer');
  assert.equal(developer.explicitApplication, false);
  assert.equal(developer.hasExpectedPreparationAccess, true);
  assert.equal(applicationPermissionEvidence(power, 'fixture', 'applicant').hasExpectedPreparationAccess, false);
  assert.equal(applicationPermissionEvidence(power, 'fixture', 'unauthorized').hasAnyFixtureAssociation, true);
});

test('foreign metadata configuration is rejected before any preparation requests', async (t) => {
  const instance = await fixture(t, () => { throw new Error('Network must not be reached'); });
  const manifest = structuredClone(instance.manifest);
  manifest.environment.actualMetadataDatabaseSchema = 'company-db';
  assert.throws(() => validatePreparationManifest(manifest, connection, sessions), /LOCOTEST_REQUIRED/);
  assert.equal(instance.calls.length, 0);
});
