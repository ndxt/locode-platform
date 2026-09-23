// TestOnt01-only real API/model acceptance. No browser claims. Never imported by runtime code.
// --setup creates an isolated table and two temporary published APIs; --run writes only its rows.
// --cleanup verifies ownership, drops only that table, revokes temporary grants and recycles APIs.
// LOCODE_ACCEPTANCE_AUTH_FILE may point to a current local credential file; never print its token.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import {
  root,
  origin,
  headers,
  request,
  api,
  id,
  node,
  variable,
  template,
  graph,
  draft,
  sql,
  query,
  publish,
  cleanup,
} from "./p2-fixture-kit.mjs";

const output = new URL(
  "locode-platform-core/target/p3-business-progress-report.json",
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
const base = () => "/api/agent/runtime/sessions/" + report.sessionId;
const state = () => api("/dde/run/" + report.ids.query);
const contract = (tool) =>
  api(`/dde/meta/mcp-tools/${tool}?applicationId=TestOnt01&topUnit=Toftxj8v`);
async function setupRun(nodes) {
  const setup = await api("/dde/info/draft/" + report.ids.setup);
  assert.equal(setup.applicationId, "TestOnt01");
  setup.dataOptDescJson = graph([
    node("start", "start"),
    ...nodes,
    node("end", "results", {
      resultType: "data",
      returnData: variable(nodes.at(-1).id),
    }),
  ]);
  await api("/dde/info/draft", "PUT", setup);
  return api("/dde/runDraft/" + report.ids.setup, "POST", {});
}
async function turn(message, label) {
  const meta = await contract(report.ids.query);
  report.modelTurns++;
  await checkpoint();
  const response = await fetch(origin + base() + "/messages/stream", {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(360000),
    body: JSON.stringify({
      message,
      candidates: [
        {
          optApiId: report.ids.query,
          definitionDigest: meta._meta.definitionDigest,
        },
      ],
      formCandidates: [],
      navigationCandidates: [],
    }),
  });
  const stream = await response.text();
  await writeFile(
    new URL(
      `locode-platform-core/target/p3-business-progress-${label}.sse`,
      root,
    ),
    stream,
  );
  assert.equal(response.status, 200);
  assert.ok(
    stream.includes("event: message_done") && !stream.includes("event: error"),
    stream.slice(-500),
  );
  const events = stream
    .split(/\r?\n\r?\n/)
    .map((block) => {
      const event = block.match(/^event: (.+)$/m)?.[1];
      const data = block.match(/^data: (.+)$/m)?.[1];
      return data ? { event, data: JSON.parse(data) } : null;
    })
    .filter(Boolean);
  const session = await request(base());
  const result = {
    label,
    events: events.filter((e) => e.event === "tool_result"),
    message: session.messages.at(-1),
    nativeRows: await state(),
  };
  report.turns.push(result);
  await checkpoint();
  assert.ok(
    result.events.some(
      (e) =>
        e.data.success === true &&
        JSON.stringify(e.data).includes(report.ids.query),
    ),
    "Current progress requires a fresh real query",
  );
  console.log(
    JSON.stringify({
      label,
      message: result.message.content,
      toolResults: result.events.length,
    }),
  );
  return result;
}
async function submit(recordIds) {
  const meta = await contract(report.ids.write);
  const form = (
    await request(base() + "/form", "POST", {
      reference: {
        optApiId: report.ids.write,
        definitionDigest: meta._meta.definitionDigest,
      },
      values: { recordIds },
    })
  ).form;
  // Checkpoint BEFORE dispatch. --run is intentionally not replayable after any uncertain write.
  report.dispatches.push({ recordIds, revision: form.revision });
  await checkpoint();
  const executed = (
    await request(base() + "/form/submit", "POST", { revision: form.revision })
  ).form;
  report.dispatches.at(-1).execution = executed.execution;
  await checkpoint();
  assert.equal(executed.execution.status, "received");
  const replay = (
    await request(base() + "/form/submit", "POST", { revision: form.revision })
  ).form;
  assert.deepEqual(replay.execution, executed.execution);
  return executed.execution.result;
}

try {
  if (phase === "--setup" || phase === "--resume-draft") {
    if (phase === "--setup") {
      assert.ok(
        !report || report.recycled,
        "Inspect or clean the existing fixture first",
      );
      report = {
        at: new Date().toISOString(),
        table: "p3_progress_" + id().slice(0, 12),
        ids: { setup: id(), query: id(), write: id() },
        created: [],
        grants: [],
        dispatches: [],
        turns: [],
        modelTurns: 0,
        checks: [],
        errors: [],
      };
    } else {
      assert.ok(
        report &&
          !report.tableCreated &&
          !report.tableDispatchAttempted &&
          report.created.length === 0,
        "Resume only the uncertain initial draft save, never a table creation",
      );
    }
    await checkpoint();
    const table = report.table;
    const setup = draft(report.ids.setup, "P3进度隔离数据准备", [
      node("start", "start"),
      sql(
        "create_table",
        `create table ${table}(record_id varchar(32) primary key, owner_id varchar(32), state varchar(20), stage varchar(40), revision integer)`,
      ),
      sql(
        "seed",
        `insert into ${table} values('first','Uuxbgvbt','ready','未办理',0),('second','Uuxbgvbt','ready','未办理',0),('locked','Uuxbgvbt','locked','禁止办理',0),('other','Urlk7ejo','ready','他人记录',0)`,
      ),
      node("end", "results", {
        resultType: "data",
        returnData: variable("seed"),
      }),
    ]);
    if (phase === "--resume-draft") {
      const saved = await api("/dde/info/draft/" + report.ids.setup);
      assert.equal(saved.applicationId, setup.applicationId);
      assert.equal(saved.optName, setup.optName);
      assert.ok(JSON.stringify(saved.dataOptDescJson).includes(table));
    } else await api("/dde/info/draft", "POST", setup);
    report.created.push(report.ids.setup);
    report.tableDispatchAttempted = true;
    await checkpoint();
    await api("/dde/runDraft/" + report.ids.setup, "POST", {});
    report.tableCreated = true;
    await checkpoint();
    report.roleCode = (
      await api("/sys/power/userRole/Uuxbgvbt?topUnit=Toftxj8v")
    )[0].roleCode;
    const rows = () =>
      query(
        "rows",
        `select record_id as rowid,state,stage,revision from ${table} where owner_id=:owner order by record_id`,
        { owner: template("=__session_user.userCode") },
      );
    const read = draft(
      report.ids.query,
      "P3查询本人办理实时进度",
      [
        node("start", "start"),
        rows(),
        node("end", "results", {
          resultType: "data",
          returnData: variable("rows"),
        }),
      ],
      {
        params: [],
        "x-agent": { execution: { effect: "read" } },
        responses: [
          {
            statusCode: "200",
            description:
              "本人隔离测试记录的实时状态。submitted=已提交待处理，completed=已完成，locked=不可办理；stage为当前步骤，revision为实际变更次数。不提供通知安排或送达证明。",
            schema: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  rowid: { type: "string", description: "稳定记录标识" },
                  state: { type: "string", description: "当前业务状态" },
                  stage: { type: "string", description: "当前步骤" },
                  revision: { type: "integer", description: "变更次数" },
                },
              },
            },
          },
        ],
      },
      "G",
    );
    read.optDesc =
      "查询本人隔离记录最新办理进度；历史提交回执不代表当前业务状态，按稳定标识对应，未提供通知证据。";
    await publish(read, report, report.roleCode);
    await checkpoint();
    const write = draft(
      report.ids.write,
      "P3批量提交本人隔离记录",
      [
        node("start", "start"),
        sql(
          "submit_rows",
          `update ${table} set state='submitted',stage='等待处理',revision=revision+1 where owner_id=:owner and state='ready' and record_id in (:ids)`,
          {
            owner: template("=__session_user.userCode"),
            ids: variable("__request_body.recordIds"),
          },
        ),
        rows(),
        node("receipt", "script", {
          scriptType: "js",
          scriptText:
            'function runOpt(bizModel) { var ids=bizModel.getDataSet("__request_body").get("recordIds"); var rows=bizModel.getDataSet("rows"); var results=[]; for(var i=0;i<ids.size();i++){var key=String(ids.get(i)); var found=null; for(var j=0;j<rows.size();j++){if(String(rows.get(j).get("rowid"))===key) found=rows.get(j);} var ok=found!=null && String(found.get("state"))==="submitted"; results.push({rowid:key,code:ok?0:701,state:found==null?null:found.get("state"),message:ok?"已提交，等待处理":"未提交，当前记录不可办理"});} return {results:results,affectedRows:bizModel.getDataSet("submit_rows").get("affectedRows")}; }',
        }),
        node("end", "results", {
          resultType: "data",
          returnData: variable("receipt"),
        }),
      ],
      {
        params: [
          {
            paramName: "recordIds",
            paramIn: "body",
            type: "array",
            required: true,
            minItems: 1,
            maxItems: 3,
            uniqueItems: true,
            items: { type: "string", enum: ["first", "second", "locked"] },
          },
        ],
        "x-agent": { execution: { effect: "write", autoRetry: false } },
        responses: [
          {
            statusCode: "200",
            description:
              "顶层成功只代表收到接口返回；逐项code=0已提交但未完成，701未提交；不安排通知。",
            schema: {
              type: "object",
              properties: {
                affectedRows: { type: "integer" },
                results: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      rowid: { type: "string" },
                      code: { type: "integer" },
                      state: { type: "string" },
                      message: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    );
    write.optDesc =
      "隔离测试批量提交，每项返回实际状态。提交不是处理完成，失败项不得整批重试。不安排通知。";
    await publish(write, report, report.roleCode);
    await checkpoint();
    assert.equal((await state()).length, 3);
  } else {
    assert.ok(report?.tableCreated && !report.recycled, "Run --setup first");
    assert.match(report.table, /^p3_progress_[a-f0-9]{12}$/);
    if (phase === "--run") {
      assert.equal(
        report.dispatches.length,
        0,
        "Do not replay dispatched work",
      );
      const session = await request("/api/agent/runtime/sessions", "POST", {
        applicationId: "TestOnt01",
        profileId: "default",
        modelProvider: "zhipu",
        model: "glm-5.3",
      });
      report.sessionId = session.sessionId;
      await checkpoint();
      const first = await submit(["first"]);
      assert.equal(first.data.results[0].state, "submitted");
      await setupRun([
        sql(
          "advance",
          `update ${report.table} set state='completed',stage='归档完成',revision=revision+1 where record_id='first' and owner_id='Uuxbgvbt' and state='submitted'`,
        ),
      ]);
      const live = await turn(
        "刚才那项申请现在成功了吗？目前到哪一步了？",
        "current",
      );
      assert.equal(
        live.nativeRows.find((r) => r.rowid === "first").state,
        "completed",
      );
      assert.equal(
        live.nativeRows.find((r) => r.rowid === "first").revision,
        2,
      );
      assert.ok(/completed|已完成|归档完成/.test(live.message.content));
      report.checks.push(
        "Historical receipt says submitted; real follow-up re-queries and reports the externally advanced completed state.",
      );
      const batch = await submit(["second", "locked"]);
      assert.equal(batch.data.affectedRows, 1);
      assert.deepEqual(
        batch.data.results.map((r) => r.code),
        [0, 701],
      );
      const partial = await turn(
        "刚才这两项现在都办理成功了吗？分别到哪一步了？会自动通知我吗？请用表格显示当前进度。",
        "partial",
      );
      assert.ok(
        partial.message.analyses?.length,
        "Keep actual query-backed status table for revocation verification",
      );
      assert.equal(
        partial.nativeRows.find((r) => r.rowid === "second").revision,
        1,
      );
      assert.equal(
        partial.nativeRows.find((r) => r.rowid === "locked").revision,
        0,
      );
      report.checks.push(
        "Real batch returns one submitted and one rejected; follow-up queries current per-record progress without replaying business writes.",
      );
      report.notificationReview =
        "Requires review of the recorded model reply: fixture exposes no notification arrangement; do not equate a negative capability check with a real notification delivery test.";
    } else if (phase === "--revoke") {
      await api(
        `/sys/power/rolePower/${report.roleCode}/A/${report.ids.query}`,
        "DELETE",
      );
      report.queryRevoked = true;
      await checkpoint();
      const restored = await request(base());
      report.revokedAnalyses = restored.messages.flatMap(
        (m) => m.analyses || [],
      );
      await checkpoint();
      assert.ok(report.revokedAnalyses.length);
      assert.ok(
        report.revokedAnalyses.every(
          (a) => a.availability === "denied" && a.rows.length === 0,
        ),
      );
      report.checks.push(
        "Real query permission revoked: restored analysis cards deny access and hide prior rows.",
      );
    } else if (phase === "--cleanup") {
      if (report.sessionId) {
        // Read the owned persisted draft even if a policy update invalidated
        // runtime GETs; cancellation/deletion remain authorized cleanup routes.
        const saved = await api('/im/agent/conversations/' + report.sessionId);
        const form = saved.state.session.formDraft;
        if (form) await request(base() + '/form', 'DELETE', { revision: form.revision });
        await request(base(), "DELETE");
        const deleted = await fetch(origin + base(), {
          headers,
          signal: AbortSignal.timeout(15000),
        });
        assert.equal(deleted.status, 404);
        report.sessionDeleted = true;
        await checkpoint();
      }
      const rows = await setupRun([
        query(
          "inspect",
          `select record_id as rowid,owner_id as owner,state,stage,revision from ${report.table} order by record_id`,
        ),
      ]);
      assert.deepEqual(
        rows.map((r) => r.rowid),
        ["first", "locked", "other", "second"],
      );
      assert.ok(
        rows.every(
          (r) => r.owner === (r.rowid === "other" ? "Urlk7ejo" : "Uuxbgvbt"),
        ),
      );
      assert.equal(rows.find((r) => r.rowid === "other").revision, 0);
      report.finalRows = rows;
      await checkpoint();
      await setupRun([sql("drop_table", `drop table ${report.table}`)]);
      report.tableDropped = true;
      await checkpoint();
      // Avoid attempting to revoke an already removed grant.
      if (report.queryRevoked)
        report.grants = report.grants.filter((g) => g.id !== report.ids.query);
      await cleanup(report);
    } else throw new Error("Unknown phase");
  }
} catch (error) {
  report.errors.push({ phase, message: error.message });
  process.exitCode = 1;
}
await checkpoint();
console.log(
  JSON.stringify({
    phase,
    checks: report.checks,
    errors: report.errors,
    table: report.table,
    sessionId: report.sessionId,
    recycled: report.recycled,
  }),
);
