import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { connect } from './backend.mjs';

const outputPath = process.argv[2];
assert.ok(outputPath, 'Explicit output path required');
const topUnit = 'Toftxj8v';
const applicationId = 'TestOnt01';
const apiIds = [
  '6367092985e478d8bb1ac7',
  '6ee970ec815ef310114b71',
  'd6f05a9de92ef7e83de493',
  'adba441d42e44a31fbc274',
  '22d3b27f0db265df9ea2ed',
  '322857e86c216686fdae36',
  'a611b540138b4fd0e3676e',
];
const { client } = await connect();
const failure = (error) => ({
  readback: 'failed',
  errorType: error.name,
  httpStatus: error.httpStatus ?? null,
  businessCode: error.businessCode ?? null,
});
const roles = await client.request(`/sys/power/appRole/${applicationId}`, {
  query: { topUnit },
});
assert.ok(Array.isArray(roles), 'Application role inventory is not a complete array');
const actors = [];
for (const [role, userCode] of [
  ['A', 'Urlk7ejo'],
  ['B', 'Uscubjwi'],
  ['U', 'U5qoqkot'],
]) {
  try {
    const rows = await client.request(`/sys/power/userRole/${userCode}`, {
      query: { topUnit },
    });
    assert.ok(Array.isArray(rows), 'User role inventory is not a complete array');
    actors.push({
      role,
      userCode,
      readback: 'observed',
      roleCodes: rows.map((row) => row.roleCode),
    });
  } catch (error) {
    actors.push({ role, userCode, ...failure(error) });
  }
}
const relevant = new Set(actors.flatMap((actor) => actor.roleCodes ?? []));
const applicationRoles = [];
for (const role of roles.filter((row) => relevant.has(row.roleCode))) {
  try {
    const members = await client.request(`/sys/power/roleUser/${role.roleCode}`, {
      query: { topUnit },
    });
    assert.ok(Array.isArray(members), 'Role membership inventory is not a complete array');
    applicationRoles.push({
      roleCode: role.roleCode,
      applicationId: role.applicationId,
      roleType: role.roleType,
      readback: 'observed',
      memberCount: members.length,
      containsA: members.some((row) => row.userCode === 'Urlk7ejo'),
      containsB: members.some((row) => row.userCode === 'Uscubjwi'),
      containsU: members.some((row) => row.userCode === 'U5qoqkot'),
    });
  } catch (error) {
    applicationRoles.push({ roleCode: role.roleCode, ...failure(error) });
  }
}
const targets = [];
for (let i = 0; i < apiIds.length; i += 3) {
  targets.push(
    ...(await Promise.all(
      apiIds.slice(i, i + 3).map(async (optApiId) => {
        try {
          const grants = await client.request(`/sys/power/rolePower/target/A/${optApiId}`);
          assert.ok(Array.isArray(grants), 'Target permission inventory is not a complete array');
          return {
            optApiId,
            readback: 'observed',
            grants: grants.map((row) => ({
              roleCode: row.roleCode,
              powerType: row.powerType,
              optApiId: row.optApiId,
              optScopeCodes: row.optScopeCodes ?? null,
              lastUpdateTime: row.lastUpdateTime ?? null,
            })),
          };
        } catch (error) {
          return { optApiId, ...failure(error) };
        }
      }),
    )),
  );
}
const report = {
  caseId: 'VERTICAL-001',
  observedAt: new Date().toISOString(),
  topUnit,
  applicationId,
  apiDenominator: apiIds,
  actors,
  applicationRoles,
  targets,
  boundaries: [
    'Read-only native role, membership and target-grant inspection; no permission changes.',
    'Only membership counts and presence of the three evaluation actors are retained; unrelated member identities are excluded.',
    'Missing targets and failed reads remain unknown, not zero grants.',
    'Observed grants do not establish the complete effective security cache or successful business authorization.',
  ],
};
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
