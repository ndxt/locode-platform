import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Limited to the user-provided acceptance tenant/application. Never grants API powers.
const root = fileURLToPath(new URL('../../../', import.meta.url));
const base = process.env.ONTOLOGY_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const topUnit = 'Toftxj8v';
const applicationId = 'TestOnt01';
if (process.argv.slice(2).some((arg) => arg !== '--apply')) throw new Error('Only --apply is supported');
const apply = process.argv.includes('--apply');
const report = { time: new Date().toISOString(), base, topUnit, applicationId, apply,
  accounts: [], roles: [], operations: [], scopeChecks: [], passed: false };
const output = `${root}/locode-platform-core/target/ontology-test-role-preparation.json`;
const save = async () => {
  await fs.mkdir(`${root}/locode-platform-core/target`, { recursive: true });
  await fs.writeFile(output, JSON.stringify(report, null, 2));
};
async function request(token, path, body) {
  const response = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080',
      ...(token ? { 'x-auth-token': token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await response.json();
  if (response.status !== 200 || payload.code !== 0) {
    const error = new Error(`${path}: HTTP ${response.status}, code ${payload.code}`);
    error.httpStatus = response.status;
    error.responseCode = payload.code;
    throw error;
  }
  return { data: payload.data, token: response.headers.get('x-auth-token') };
}
async function login(username, password, tenant) {
  const result = await request(null, '/sys/auth/testLogin', {
    username, password, topUnit: tenant, loginSource: 'web-ontology-role-preparation',
  });
  if (!result.token || !result.data?.userCode) throw new Error('Login did not establish an identified session');
  return result;
}
try {
  const general = (await fs.readFile(`${root}/document/platform/测试环境信息.md`, 'utf8')).split('# 开发库')[0];
  const env = await fs.readFile(`${root}/document/model-design/test-ontplogy-case.md`, 'utf8');
  const username = general.match(/username\s*[:：]\s*(\S+)/i)?.[1];
  const password = general.match(/password\s*[:：]\s*(\S+)/i)?.[1];
  if (username !== 'codefan' || !password) throw new Error('Expected documented codefan administrator');
  const admin = await login(username, password, topUnit);
  const power = (await request(admin.token, `/sys/auth/userPower/${topUnit}`)).data;
  if (power.userGroupRoles?.[topUnit]?.roleCode !== 'tenantAdmin') throw new Error('Tenant administrator required');
  report.adminUserCode = admin.data.userCode;
  const roles = (await request(admin.token, `/sys/power/appRole/${applicationId}?topUnit=${topUnit}`)).data;
  const identities = new Map();
  const sessions = new Map();
  for (const alias of ['D', 'A', 'B', 'U', 'M', 'O']) {
    const match = env.match(new RegExp(`^\\| ${alias} \\| (User${alias}) \\| ([^|]+) \\|`, 'm'));
    if (!match) throw new Error(`Missing documented account ${alias}`);
    const tenant = alias === 'O' ? 'Txuy9xgj' : topUnit;
    const session = await login(match[1], match[2].trim(), tenant);
    const userPower = (await request(session.token, `/sys/auth/userPower/${tenant}`)).data;
    const identity = { alias, username: match[1], userCode: session.data.userCode, topUnit: tenant,
      userGroupRoles: userPower.userGroupRoles, applications: userPower.applications, userRoles: userPower.userRoles };
    identities.set(alias, identity);
    sessions.set(alias, session.token);
    report.accounts.push(identity);
    await save();
  }
  if (new Set(report.accounts.map((a) => a.userCode)).size !== 6) throw new Error('Accounts are not independent');
  for (const [alias, roleName] of [['A', '本体验收申请人'], ['B', '本体验收审批人']]) {
    const matches = roles.filter((r) => r.roleName === roleName);
    if (matches.length > 1) throw new Error(`Ambiguous role ${roleName}`);
    let role = matches[0];
    const roleDesc = `ontology-acceptance-v1:${alias}; 定义发现及业务角色标识；接口权限另行按已登记实现配置`;
    if (role && (role.topUnit !== topUnit || role.applicationId !== applicationId || role.roleDesc !== roleDesc)) {
      throw new Error(`Existing role does not match the scoped test contract: ${roleName}`);
    }
    if (!role && apply) {
      report.operations.push({ operation: 'createRole', roleName, state: 'requested' }); await save();
      await request(admin.token, '/sys/power/role', { roleName, roleType: 'S', topUnit, applicationId, roleDesc });
      const refreshed = (await request(admin.token, `/sys/power/appRole/${applicationId}?topUnit=${topUnit}`)).data;
      const created = refreshed.filter((r) => r.roleName === roleName && r.roleDesc === roleDesc);
      if (created.length !== 1) throw new Error('Role creation requires read-back reconciliation');
      role = created[0];
      report.operations.at(-1).state = 'verified';
      report.operations.at(-1).roleCode = role.roleCode; await save();
    }
    if (!role) { report.roles.push({ alias, roleName, status: 'needs-creation' }); continue; }
    const userCode = identities.get(alias).userCode;
    let assigned = (await request(admin.token, `/sys/power/userRole/${userCode}?topUnit=${topUnit}`)).data;
    if (!assigned.some((r) => r.roleCode === role.roleCode) && apply) {
      report.operations.push({ operation: 'assignRole', userCode, roleCode: role.roleCode, state: 'requested' }); await save();
      await request(admin.token, '/sys/power/userRole', { userCode, roleCode: role.roleCode, topUnit,
        changeDesc: '本体联合验收：独立申请/审批角色，不授予平台管理权或接口执行权限' });
      assigned = (await request(admin.token, `/sys/power/userRole/${userCode}?topUnit=${topUnit}`)).data;
      if (!assigned.some((r) => r.roleCode === role.roleCode)) throw new Error('Role assignment read-back failed');
      report.operations.at(-1).state = 'verified'; await save();
    }
    report.roles.push({ alias, roleName, roleCode: role.roleCode, userCode,
      status: assigned.some((r) => r.roleCode === role.roleCode) ? 'assigned' : 'needs-assignment' });
  }
  if (report.roles.every((r) => r.status === 'assigned')) {
    const modules = (await request(admin.token, `/app/module/list/${applicationId}`)).data;
    const candidates = modules.filter((m) => m.moduleName === '通用模块');
    if (candidates.length !== 1) throw new Error('Expected one known general module for read-only scope checks');
    report.scopeModuleId = candidates[0].moduleId;
    for (const alias of ['D', 'A', 'B', 'U', 'M', 'O']) {
      const expectedAllowed = ['D', 'A', 'B'].includes(alias);
      let allowed;
      try {
        const result = await request(sessions.get(alias), `/app/ontology/context/scope/${applicationId}/${report.scopeModuleId}`);
        if (result.data?.applicationId !== applicationId || !Array.isArray(result.data.ontologies)) {
          throw new Error('Unexpected scope response');
        }
        allowed = true;
      } catch (error) {
        if (error.httpStatus !== 403 && error.responseCode !== 403) throw error;
        allowed = false;
      }
      report.scopeChecks.push({ alias, expectedAllowed, allowed, passed: allowed === expectedAllowed });
    }
  }
  report.passed = report.roles.every((r) => r.status === 'assigned') &&
    report.scopeChecks.length === 6 && report.scopeChecks.every((c) => c.passed);
  await save();
  console.log(JSON.stringify(report, null, 2));
  if (report.scopeChecks.some((c) => !c.passed)) process.exitCode = 1;
} catch (error) {
  report.error = error.message; await save();
  console.error(error.message); process.exitCode = 1;
}
