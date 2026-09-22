// TestOnt01-only final P3 browser acceptance fixtures; no production imports.
// Publishes one isolated read-only statistics API. Never submits the business form.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { root, api, request, id, publish, cleanup } from "./p2-fixture-kit.mjs";
const output = new URL(
  "locode-platform-core/target/p3-exit-browser-report.json",
  root,
);
const phase = process.argv[2];
let report;
try {
  report = JSON.parse(await readFile(output));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const checkpoint = () => writeFile(output, JSON.stringify(report, null, 2));
const base = () => "/api/agent/runtime/sessions/" + report.session.sessionId;
try {
  if (phase === "--setup") {
    assert.ok(!report || report.cleaned, "Clean up previous fixtures first");
    report = {
      createdAt: new Date().toISOString(),
      created: [],
      grants: [],
      snapshots: [],
      businessWrites: 0,
      before: await request(
        "/api/agent/runtime/sessions?applicationId=TestOnt01&profileId=default",
      ),
    };
    await checkpoint();
    const { artifacts } = JSON.parse(
      await readFile(
        new URL("document/im/process/optAgent/p0-statistics-apis.json", root),
      ),
    );
    const source = artifacts.find((item) => item.key === "dimension");
    assert.equal(source.applicationId, "TestOnt01");
    const value = structuredClone(source);
    delete value.key;
    value.optApiId = id();
    value.optName = "P3 收尾撤权部门统计（临时）";
    value.optDesc = "本人真实出库申请统计，用于 P3 分析卡片撤权验收，只读。";
    value.routeUrl = "/p3-exit-browser/" + value.optApiId;
    value.extProps.name = value.optName;
    report.apiId = value.optApiId;
    await checkpoint();
    await publish(value, report, "Rpw57xz326");
    await checkpoint();
    report.native = await api(
      "/dde/run/" +
        value.optApiId +
        "?fromDate=2026-07-01&toDate=2026-08-01&reviewState=all&dimension=department",
    );
    report.session = await request("/api/agent/runtime/sessions", "POST", {
      applicationId: "TestOnt01",
      profileId: "default",
      modelProvider: "zhipu",
      model: "glm-5.3",
    });
  } else if (phase === "--snapshot") {
    const conversation = await request(base());
    const { form } = await request(base() + "/form");
    report.snapshots.push({
      label: process.argv[3],
      at: new Date().toISOString(),
      conversation,
      form,
    });
    const analyses = conversation.messages.flatMap(
      (item) => item.analyses || [],
    );
    for (const view of analyses.filter(
      (view) => view.source.optApiId === report.apiId && !view.availability,
    ))
      assert.deepEqual(view.rows, report.native.rows);
    const label = process.argv[3];
    const initial = report.snapshots.find(
      (item) => item.label === "before-query",
    )?.form;
    if (["after-query", "after-refresh", "after-return"].includes(label)) {
      assert.ok(initial && form);
      assert.deepEqual(form.values, initial.values);
      assert.equal(form.formId, initial.formId);
      assert.equal(form.revision, initial.revision);
      assert.equal(form.execution, undefined);
      assert.equal(
        analyses.filter((view) => view.source.optApiId === report.apiId).length,
        2,
      );
    }
    if (label === "after-edit") {
      assert.equal(form.formId, initial.formId);
      assert.notEqual(form.revision, initial.revision);
      const expected = {
        ...initial.values,
        purpose: "P3收尾验收：返回后改为客户拜访，暂不提交",
      };
      assert.deepEqual(form.values, expected);
      assert.equal(form.execution, undefined);
    }
    if (label === "after-revocation") {
      const cards = analyses.filter(
        (view) => view.source.optApiId === report.apiId,
      );
      assert.equal(cards.length, 2);
      for (const card of cards) {
        assert.equal(card.availability, "denied");
        assert.deepEqual(card.rows, []);
        assert.deepEqual(card.context, []);
      }
    }
    console.log(
      JSON.stringify({
        label: process.argv[3],
        messages: conversation.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        analyses: analyses.map((v) => ({
          id: v.id,
          availability: v.availability,
          rows: v.rows,
        })),
        form,
      }),
    );
  } else if (phase === "--revoke") {
    assert.ok(report.grants.some((g) => g.id === report.apiId));
    await api(`/sys/power/rolePower/Rpw57xz326/A/${report.apiId}`, "DELETE");
    report.revoked = true;
  } else if (phase === "--cleanup") {
    if (report.session && !report.sessionDeleted) {
      const { form } = await request(base() + "/form");
      if (form)
        await request(base() + "/form", "DELETE", { revision: form.revision });
      await request(base(), "DELETE");
      report.sessionDeleted = true;
      await checkpoint();
    }
    const draft = await api("/dde/info/draft/" + report.apiId);
    assert.equal(draft.applicationId, "TestOnt01");
    assert.equal(draft.routeUrl, "/p3-exit-browser/" + report.apiId);
    if (report.revoked)
      report.grants = report.grants.filter((g) => g.id !== report.apiId);
    await cleanup(report);
    const after = await request(
      "/api/agent/runtime/sessions?applicationId=TestOnt01&profileId=default",
    );
    // Other user activity may add sessions; never delete them or replace the original history.
    report.originalSessionsUnchanged = report.before.sessions.every((old) =>
      after.sessions.some((now) => JSON.stringify(old) === JSON.stringify(now)),
    );
    report.cleaned = true;
  } else
    throw new Error("Use --setup, --snapshot label, --revoke or --cleanup");
  await checkpoint();
  console.log(
    JSON.stringify({
      phase,
      apiId: report.apiId,
      sessionId: report.session?.sessionId,
      cleaned: report.cleaned,
    }),
  );
} catch (e) {
  if (report) {
    (report.failures ??= []).push({ phase, message: e.message });
    await checkpoint();
  }
  throw e;
}
