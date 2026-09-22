// TestOnt01-only acceptance fixtures. Reuses real P0 SQL and end-user authorization.
// --setup publishes two temporary read-only APIs; --cleanup revokes and recycles them.
// No business rows are inserted or changed. The original P0 APIs remain untouched.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { root, api, id, publish, cleanup } from "./p2-fixture-kit.mjs";

const output = new URL(
  "locode-platform-core/target/p3-statistics-boundary-report.json",
  root,
);
const phase = process.argv[2];
let report;
try {
  report = JSON.parse(await readFile(output));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const checkpoint = () => writeFile(output, JSON.stringify(report, null, 2));
try {
  if (phase === "--setup") {
    assert.ok(
      !report || report.recycled,
      "Clean up the previous fixtures first",
    );
    report = { created: [], grants: [], fixtures: [], businessWrites: 0 };
    await checkpoint();
    const { artifacts } = JSON.parse(
      await readFile(
        new URL("document/im/process/optAgent/p0-statistics-apis.json", root),
      ),
    );
    const original = artifacts.find((item) => item.key === "dimension");
    assert.equal(original.applicationId, "TestOnt01");
    for (const mode of ["limited", "unknown"]) {
      const value = structuredClone(original);
      delete value.key;
      value.optApiId = id();
      value.optName =
        mode === "limited"
          ? "P3 截断边界部门统计（临时）"
          : "P3 未声明口径部门统计（临时）";
      value.routeUrl = "/p3-statistics-boundary/" + value.optApiId;
      value.optDesc =
        mode === "limited"
          ? "本人真实申请量，只返回首组，必须提示不完整。"
          : "本人真实申请量，返回契约不声明单位和完整性，保持未知。";
      value.extProps.name = value.optName;
      delete value.extProps["x-agent"].analytics;
      const query = value.dataOptDescJson.nodes.find(
        (item) => item.id === "query",
      );
      const result = value.dataOptDescJson.nodes.find(
        (item) => item.id === "end",
      ).callParams.returnData.value;
      const schema = value.extProps.responses[0].schema.properties.data;
      if (mode === "limited") {
        query.callParams.pageSize = 1;
        query.callParams.limit = 1;
        result.truncated = "=query.pageDesc.totalRows > 1";
        result.maxRows = 1;
        result.meaning = value.optDesc;
        schema.properties.rows.maxItems = 1;
        schema.properties.maxRows.const = 1;
      } else {
        for (const field of Object.keys(result))
          if (field !== "rows") delete result[field];
        schema.required = ["rows"];
        schema.properties = { rows: schema.properties.rows };
      }
      report.fixtures.push({ mode, id: value.optApiId, name: value.optName });
      await checkpoint();
      await publish(value, report, "Rpw57xz326");
      await checkpoint();
      const params = new URLSearchParams({
        fromDate: "2026-07-01",
        toDate: "2026-08-01",
        reviewState: "all",
        dimension: "department",
      });
      const actual = await api("/dde/run/" + value.optApiId + "?" + params);
      const baseline = await api(
        "/dde/run/" + original.optApiId + "?" + params,
      );
      if (mode === "limited") {
        assert.equal(actual.rows.length, 1);
        assert.equal(actual.truncated, true);
        assert.equal(actual.totalGroups, baseline.rows.length);
        assert.deepEqual(actual.rows[0], baseline.rows[0]);
      } else {
        assert.deepEqual(Object.keys(actual), ["rows"]);
        assert.deepEqual(actual.rows, baseline.rows);
      }
      report.fixtures.at(-1).actual = actual;
      await checkpoint();
    }
  } else if (phase === "--cleanup") {
    assert.ok(report);
    for (const fixture of report.fixtures) {
      const value = await api("/dde/info/draft/" + fixture.id);
      assert.equal(value.applicationId, "TestOnt01");
      assert.equal(value.routeUrl, "/p3-statistics-boundary/" + fixture.id);
    }
    await cleanup(report);
    await checkpoint();
  } else {
    throw new Error("Use --setup or --cleanup");
  }
  console.log(JSON.stringify(report));
} catch (error) {
  if (report) {
    report.error = error.message;
    await checkpoint();
  }
  throw error;
}
