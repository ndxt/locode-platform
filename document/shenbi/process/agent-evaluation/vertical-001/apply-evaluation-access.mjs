import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { connect } from "./backend.mjs";
import { canonicalJson } from "./contract-verification.mjs";

// Human-approved VERTICAL-001 prerequisite only; never a product permission default.
const outputPath = process.argv[2];
assert.ok(outputPath, "Explicit journal path required");
const apply = process.argv.includes("--apply-approved");
const applicationId = "TestOnt01";
const topUnit = "Toftxj8v";
const moduleId = "9608a7606877b2452a1cdc";
const roleName = "VE_20260928_审批评测";
const aRole = "Rt1nu6k7tu";
const bOriginalRole = "Rpw57xz326";
const users = { A: "Urlk7ejo", B: "Uscubjwi", U: "U5qoqkot" };
const allowed = {
  A: [
    "6367092985e478d8bb1ac7",
    "6ee970ec815ef310114b71",
    "d6f05a9de92ef7e83de493",
    "22d3b27f0db265df9ea2ed",
  ],
  B: [
    "adba441d42e44a31fbc274",
    "322857e86c216686fdae36",
    "a611b540138b4fd0e3676e",
  ],
};
const hash = (value) =>
  createHash("sha256").update(canonicalJson(value)).digest("hex");
const sorted = (rows) =>
  [...rows].sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)));
let journal;
try {
  journal = JSON.parse(await readFile(outputPath, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
journal ??= {
  caseId: "VERTICAL-001",
  applicationId,
  topUnit,
  moduleId,
  authorization: {
    source:
      "Direct human reply to the minimum evaluation access proposal on 2026-09-30",
    answer: "批准上述最小评测授权",
    recordedAt: new Date().toISOString(),
    proposal: "access-change-proposal.md",
    conditionChange: true,
    scope: { users, aRole, bOriginalRole, newBRoleName: roleName, allowed },
  },
  writes: [],
};
assert.equal(journal.caseId, "VERTICAL-001");
assert.equal(journal.applicationId, applicationId);
const persist = async () => {
  journal.observedAt = new Date().toISOString();
  await writeFile(outputPath, JSON.stringify(journal, null, 2) + "\n");
};
const { client, service } = await connect();
const readArray = async (path) => {
  const result = await client.request(path, { query: { topUnit } });
  assert.ok(Array.isArray(result), "Native inventory must be a complete array");
  return result;
};
const userRoles = async (userCode) =>
  (await readArray(`/sys/power/userRole/${userCode}`))
    .map((row) => row.roleCode)
    .sort();
const members = (roleCode) => readArray(`/sys/power/roleUser/${roleCode}`);
const powers = (roleCode) => readArray(`/sys/power/rolePower/${roleCode}`);
const aMembers = await members(aRole);
assert.equal(aMembers.length, 1, "UserA role is no longer exclusive");
assert.equal(aMembers[0].userCode, users.A);
const originalBMembers = await members(bOriginalRole);
assert.equal(
  originalBMembers.length,
  3,
  "UserB original membership changed; re-audit required",
);
assert.ok(originalBMembers.some((row) => row.userCode === users.B));
assert.ok(!originalBMembers.some((row) => row.userCode === users.U));
const baseline = {
  aRoles: await userRoles(users.A),
  bRoles: await userRoles(users.B),
  uRoles: await userRoles(users.U),
  aPowersSha256: hash(sorted(await powers(aRole))),
  aUnrelatedPowersSha256: hash(
    sorted(
      (await powers(aRole)).filter((row) => !allowed.A.includes(row.optApiId)),
    ),
  ),
  bOriginalPowersSha256: hash(sorted(await powers(bOriginalRole))),
};
assert.ok(
  baseline.aRoles.includes(aRole) && baseline.bRoles.includes(bOriginalRole),
);
assert.equal(
  baseline.uRoles.length,
  0,
  "UserU changed; do not grant or normalize it",
);
journal.baseline ??= baseline;
assert.equal(
  baseline.bOriginalPowersSha256,
  journal.baseline.bOriginalPowersSha256,
);
assert.equal(
  baseline.aUnrelatedPowersSha256,
  journal.baseline.aUnrelatedPowersSha256,
);
const roles = await readArray(`/sys/power/appRole/${applicationId}`);
const candidates = roles.filter((row) => row.roleName === roleName);
assert.ok(
  candidates.length <= 1,
  "Duplicate evaluation role; resolve without creating another",
);
let bRole = candidates[0];

async function addAndRead(key, path, body, readback) {
  const previous = journal.writes.find((row) => row.key === key);
  if (await readback()) {
    if (previous) previous.status = "confirmed-by-readback";
    await persist();
    return;
  }
  assert.ok(
    !previous,
    "A prior uncertain write is absent: inspect before any retry",
  );
  if (!apply) return;
  const entry = {
    key,
    path,
    intentSha256: hash(body),
    attemptedAt: new Date().toISOString(),
    status: "unknown",
  };
  journal.writes.push(entry);
  await persist();
  try {
    await client.request(path, { method: "POST", query: { topUnit }, body });
    assert.ok(
      await readback(),
      "Write returned success but independent readback did not confirm",
    );
    entry.status = "confirmed-by-readback";
    entry.confirmedAt = new Date().toISOString();
    await persist();
  } catch (error) {
    entry.error = {
      name: error.name,
      httpStatus: error.httpStatus ?? null,
      businessCode: error.businessCode ?? null,
    };
    await persist();
    throw new Error(
      `Uncertain evaluation access write: ${key}; read back before resubmitting`,
    );
  }
}

await addAndRead(
  "create-b-role",
  "/sys/power/role",
  {
    applicationId,
    topUnit,
    roleType: "S",
    roleName,
    roleDesc: "经用户批准，仅用于 VE_20260928 三个审批评测接口。",
  },
  async () => {
    const found = (
      await readArray(`/sys/power/appRole/${applicationId}`)
    ).filter((row) => row.roleName === roleName);
    assert.ok(found.length <= 1, "Duplicate evaluation role");
    bRole = found[0];
    return Boolean(bRole);
  },
);

if (bRole) {
  assert.equal(bRole.applicationId, applicationId);
  assert.equal(bRole.topUnit, topUnit);
  assert.equal(bRole.roleType, "S");
  const bMembers = await members(bRole.roleCode);
  assert.ok(
    bMembers.every((row) => row.userCode === users.B),
    "Dedicated role contains another user",
  );
  assert.ok(
    (await powers(bRole.roleCode)).every(
      (row) => row.powerType === "A" && allowed.B.includes(row.optApiId),
    ),
    "Dedicated role has unapproved powers",
  );
  journal.bRoleCode = bRole.roleCode;
  await persist();
  await addAndRead(
    "add-b-membership",
    "/sys/power/userRole",
    {
      topUnit,
      userCode: users.B,
      roleCode: bRole.roleCode,
      changeDesc: "经用户批准的 VE_20260928 最小审批评测授权",
    },
    async () => {
      const rows = await members(bRole.roleCode);
      assert.ok(rows.every((row) => row.userCode === users.B));
      return rows.length === 1;
    },
  );
}

const inventory = await client.request("/dde/info/publication-status", {
  query: { applicationId },
});
assert.ok(Array.isArray(inventory), "API inventory must be a complete array");
const existingApis = new Set(inventory.map((row) => row.optApiId));
journal.targets = [];
for (const [actor, apiIds] of Object.entries(allowed)) {
  for (const optApiId of apiIds) {
    const row = { actor, optApiId, status: "unverified" };
    journal.targets.push(row);
    if (!existingApis.has(optApiId)) {
      row.status = "pending-draft";
      await persist();
      continue;
    }
    let draft;
    try {
      draft = await client.request(`/dde/info/draft/${optApiId}`);
    } catch (error) {
      if (error.businessCode !== 404 && error.httpStatus !== 404) throw error;
      row.status = "pending-draft";
      await persist();
      continue;
    }
    if (!draft) {
      row.status = "pending-draft";
      await persist();
      continue;
    }
    assert.equal(draft.optApiId, optApiId);
    assert.equal(draft.applicationId, applicationId);
    assert.equal(draft.topUnit, topUnit);
    assert.equal(draft.moduleId, moduleId);
    const validation = await service.validateApiStatic({ fileId: optApiId });
    assert.equal(
      validation.ok,
      true,
      "Evaluation API has unresolved static errors",
    );
    row.draftSha256 = hash(draft);
    const roleCode = actor === "A" ? aRole : bRole?.roleCode;
    if (!roleCode) {
      row.status = "dry-run";
      continue;
    }
    const readGrant = async () => {
      const grants = await readArray(
        `/sys/power/rolePower/target/A/${optApiId}`,
      );
      assert.ok(
        grants.every((grant) => grant.roleCode === roleCode),
        "Target has an unapproved role; re-audit",
      );
      assert.ok(
        grants.every((grant) => !grant.optScopeCodes),
        "Do not overwrite an existing data scope",
      );
      return grants.length === 1 && grants[0].powerType === "A";
    };
    await addAndRead(
      `grant-${optApiId}`,
      "/sys/power/rolePower",
      {
        roleCode,
        powerType: "A",
        optApiId,
        optScopeCodes: null,
      },
      readGrant,
    );
    row.status = (await readGrant()) ? "confirmed-by-readback" : "dry-run";
    row.roleCode = roleCode;
    await persist();
  }
}
assert.equal(
  hash(sorted(await powers(bOriginalRole))),
  journal.baseline.bOriginalPowersSha256,
);
assert.equal(
  hash(
    sorted(
      (await powers(aRole)).filter((row) => !allowed.A.includes(row.optApiId)),
    ),
  ),
  journal.baseline.aUnrelatedPowersSha256,
);
assert.deepEqual(await userRoles(users.A), journal.baseline.aRoles);
assert.deepEqual(await userRoles(users.U), journal.baseline.uRoles);
const finalBMembers = bRole ? await members(bRole.roleCode) : [];
assert.ok(finalBMembers.every((row) => row.userCode === users.B));
assert.deepEqual(
  await userRoles(users.B),
  [
    ...new Set([
      ...journal.baseline.bRoles,
      ...(bRole && finalBMembers.length === 1 ? [bRole.roleCode] : []),
    ]),
  ].sort(),
);
journal.preservationReadback = {
  userAExistingRoles: true,
  userAUnrelatedPowers: true,
  userUUnchanged: true,
  userBOriginalRolePowers: true,
};
await persist();
console.log(
  JSON.stringify({
    apply,
    bRoleCode: journal.bRoleCode ?? null,
    targets: journal.targets.map(({ actor, optApiId, status }) => ({
      actor,
      optApiId,
      status,
    })),
    preservation: journal.preservationReadback,
  }),
);
