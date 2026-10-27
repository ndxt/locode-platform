import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const sqlRoot = new URL("../../../../../locode-background-apis/deploy/sql/", import.meta.url);
const operation = fs.readFileSync(
  new URL("20261002_application_version_operation_schema.sql", sqlRoot),
  "utf8",
);
const release = fs.readFileSync(
  new URL("20261002_application_release_schema.sql", sqlRoot),
  "utf8",
);

// CHAR avoids sql_mode-dependent SQL string escaping. Other escapes must remain visible.
assert(
  operation.includes(
    "REPLACE(checks.check_clause,CONCAT(CHAR(92),CHAR(39)),CHAR(39))",
  ),
);
assert(
  release.includes("REPLACE(check_clause,CONCAT(CHAR(92),CHAR(39)),CHAR(39))"),
);
const normalize = (clause) =>
  clause
    .replaceAll("\\'", "'")
    .toLowerCase()
    .replace(/[\s`()]+/g, "")
    .replaceAll("_ascii", "")
    .replaceAll("_utf8mb4", "")
    .replaceAll("_utf8", "");
const expected = new Map(
  [
    ...operation.matchAll(/WHEN '(ck_operation_\w+)' THEN '((?:''|[^'])*)'/g),
  ].map((match) => [match[1], match[2].replaceAll("''", "'")]),
);
assert.equal(expected.size, 4);
const releaseExpected =
  "release_stateisnullorrelease_statein'preparing','sync_pending','released','failed'";
assert(release.includes(releaseExpected.replaceAll("'", "''")));

const fixtures = new Map([
  [
    "ck_operation_revision",
    "((`EXPECTED_REVISION` >= 0) and (`EXPECTED_GENERATION` >= 0))",
  ],
  [
    "ck_operation_type",
    "(`OPERATION_TYPE` in (_utf8mb4'SNAPSHOT',_utf8mb4'RESTORE',_utf8mb4'RELEASE',_utf8mb4'IMPORT',_utf8mb4'GIT_SYNC'))",
  ],
  [
    "ck_operation_state",
    "(`OPERATION_STATE` in (_utf8mb4'RUNNING',_utf8mb4'NEEDS_REVIEW',_utf8mb4'FAILED',_utf8mb4'SUCCEEDED',_utf8mb4'ABANDONED'))",
  ],
  [
    "ck_operation_phase",
    "(`OPERATION_PHASE` in (_utf8mb4'PREPARED',_utf8mb4'ARTIFACT_READY',_utf8mb4'DB_APPLIED',_utf8mb4'LOCAL_COMMITTED',_utf8mb4'TAG_CREATED',_utf8mb4'BRANCH_PUSHED',_utf8mb4'TAG_PUSHED',_utf8mb4'REMOTE_VERIFIED',_utf8mb4'COMPLETED'))",
  ],
  [
    "release",
    "((`RELEASE_STATE` is null) or (`RELEASE_STATE` in (_ascii'PREPARING',_ascii'SYNC_PENDING',_ascii'RELEASED',_ascii'FAILED')))",
  ],
]);
expected.set("release", releaseExpected);
let assertions = 0;
for (const [name, rendered] of fixtures) {
  for (const clause of [rendered, rendered.replaceAll("'", "\\'")]) {
    assert.equal(
      normalize(clause),
      expected.get(name),
      `${name}: valid MySQL rendering`,
    );
    assert.notEqual(normalize(`${clause} OR TRUE`), expected.get(name));
    assertions += 2;
  }
}
assert.notEqual(
  normalize(fixtures.get("ck_operation_revision").replace(">= 0", ">= -1")),
  expected.get("ck_operation_revision"),
);
assert.notEqual(
  normalize(
    fixtures.get("ck_operation_state").replace("'SUCCEEDED'", "'UNKNOWN'"),
  ),
  expected.get("ck_operation_state"),
);
assert.notEqual(
  normalize(fixtures.get("release").replace("'FAILED'", "'FAILED\\n'")),
  expected.get("release"),
);
assertions += 3;
const stateValues = ["RUNNING", "NEEDS_REVIEW", "FAILED", "SUCCEEDED", "ABANDONED"];
const operationJava = fs.readFileSync(
  new URL("../../../main/java/net/locode/platform/application/po/ApplicationVersionOperation.java", import.meta.url),
  "utf8",
);
assert.deepEqual(operationJava.match(/public enum State \{([^}]+)\}/)[1].split(",").map((value) => value.trim()), stateValues);
assertions++;
for (const path of [
  "../../src/main/resources/db/bootstrap/createTables.sql",
  "../../src/test/resources/schema.sql",
  "../../src/test/resources/context-startup-schema.sql",
  "20261027_restore_git_abandonment.sql",
]) {
  const sql = fs.readFileSync(new URL(path, sqlRoot), "utf8");
  const list = sql.match(/`?OPERATION_STATE`?\s+IN\s*\(([^)]*)\)/i)?.[1];
  assert(list, `${path}: actual operation state CHECK exists`);
  assert.deepEqual([...list.matchAll(/'([^']+)'/g)].map((match) => match[1]), stateValues, `${path}: actual SQL and Java states agree`);
  assertions += 2;
}
assert.notEqual(
  normalize(fixtures.get("ck_operation_state").replace(",_utf8mb4'ABANDONED'", "")),
  expected.get("ck_operation_state"),
  "four-state deployed check requires the explicit ALTER migration",
);
assertions++;
const bootstrap = fs.readFileSync(new URL("../../src/main/resources/db/bootstrap/createTables.sql", sqlRoot), "utf8");
const abandonmentMigration = fs.readFileSync(new URL("20261027_restore_git_abandonment.sql", sqlRoot), "utf8");
const bootstrapOperationTable = bootstrap.match(/CREATE TABLE `([^`]*application_version_operation)`/)[1];
assert.equal(bootstrapOperationTable, "f_application_version_operation");
assert(
  abandonmentMigration.includes(`table_name='${bootstrapOperationTable}'`) &&
  new RegExp(`\\bFROM ${bootstrapOperationTable}\\r?\\n`).test(abandonmentMigration) &&
  abandonmentMigration.includes(`ALTER TABLE ${bootstrapOperationTable} `) &&
  !abandonmentMigration.includes(bootstrapOperationTable.toUpperCase()),
  "metadata lookup and ALTER target match the bootstrap case on lower_case_table_names=0",
);
assert(!/\bCREATE\s+TABLE\b/i.test(abandonmentMigration), "migration cannot create a second operation table");
assertions += 3;
const typeValues = ["SNAPSHOT", "RESTORE", "RELEASE", "IMPORT", "GIT_SYNC"];
assert.deepEqual(operationJava.match(/public enum Type \{([^}]+)\}/)[1].split(",").map((value) => value.trim()), typeValues);
const localGitMigration = fs.readFileSync(new URL("20261027_project_local_git.sql", sqlRoot), "utf8");
for (const sql of [bootstrap, localGitMigration]) {
  const list = sql.match(/`?OPERATION_TYPE`?\s+IN\s*\(([^)]*)\)/i)?.[1];
  assert(list);
  assert.deepEqual([...list.matchAll(/'([^']+)'/g)].map((match) => match[1]), typeValues);
}
assert(bootstrap.includes("`uk_version_tag` (`PROJECT_IDENTITY`,`TAG_NAME`)"));
assert(localGitMigration.includes("ADD UNIQUE KEY uk_version_tag(PROJECT_IDENTITY,TAG_NAME)"));
assert(localGitMigration.includes("GROUP BY PROJECT_IDENTITY,TAG_NAME HAVING COUNT(*)>1"));
assert(!/\b(?:UPDATE|DELETE)\s+f_application_version\b/i.test(localGitMigration));
assertions += 8;
console.log(
  JSON.stringify({
    assertions,
    result: "passed",
    script: fileURLToPath(import.meta.url),
  }),
);
