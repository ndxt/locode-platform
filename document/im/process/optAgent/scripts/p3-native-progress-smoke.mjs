// TestOnt01 acceptance only: read retained P2 native workflow/notification evidence through
// temporary published DDE HTTP APIs. Never resend a notification or advance the retained flow.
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
  draft,
  publish,
  cleanup,
} from "./p2-fixture-kit.mjs";

const output = new URL(
  "locode-platform-core/target/p3-native-progress-report.json",
  root,
);
const prior = JSON.parse(
  await readFile(
    new URL("locode-platform-core/target/p2-flow-notice-smoke.json", root),
  ),
);
assert.equal(prior.flowState, "C");
assert.equal(prior.notices.length, 1);
const phase = process.argv[2];
let report;
try {
  report = JSON.parse(await readFile(output));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const checkpoint = () => writeFile(output, JSON.stringify(report, null, 2));
const sessionPath = () => "/api/agent/runtime/sessions/" + report.sessionId;
const query = (tool, params) =>
  api("/dde/run/" + tool + "?" + new URLSearchParams(params));
const property = (description) => ({ type: "string", description });
// Provision with the existing test developer account; never grant resource-admin to the end user.
// All model, workflow and notification requests still use the end user's normal credentials.
async function resourceApi(path, method, body) {
  assert.ok(
    process.env.LOCODE_ACCEPTANCE_RESOURCE_AUTH_FILE,
    "Provide the existing resource-admin test credential file",
  );
  const { token } = JSON.parse(
    await readFile(
      new URL(process.env.LOCODE_ACCEPTANCE_RESOURCE_AUTH_FILE, root),
    ),
  );
  const response = await fetch(origin + "/apis/locode" + path, {
    method,
    headers: { "content-type": "application/json", "x-auth-token": token },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30000),
  });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.code, 0, result.message);
  return result.data;
}
const baseline = async () => ({
  flow: await api("/flow/manager/instance/" + prior.submission.flowInstId),
  nodes: await api("/flow/view/nodes/" + prior.submission.flowInstId),
  notice: await api("/sys/notice/detail/" + prior.notices[0].noticeId),
});

try {
  if (phase === "--setup") {
    assert.ok(
      !report || report.cleaned,
      "Clean or inspect the prior fixture before replacing it",
    );
    report = {
      at: new Date().toISOString(),
      serviceId: "p3-local-" + id().slice(0, 12),
      ids: { flow: id(), notice: id() },
      created: [],
      grants: [],
      turns: [],
      errors: [],
      businessWrites: 0,
    };
    await checkpoint();
    report.before = await baseline();
    assert.equal(report.before.flow.flowInst.instState, "C");
    assert.equal(report.before.notice.userCode, "Uuxbgvbt");
    const resource = {
      serviceId: report.serviceId,
      serviceName: "P3 原生进度验收临时本地 HTTP",
      topUnit: "Toftxj8v",
      serviceType: "H",
      serviceUrl: "http://127.0.0.1:8080/apis",
      extProps: { timeout: 15000 },
    };
    await resourceApi("/res/service", "POST", resource);
    report.resourceCreated = true;
    await checkpoint();
    const http = (name, url) =>
      node(name, "http", {
        httpServiceId: report.serviceId,
        method: "get",
        url,
        inheritHeader: true,
        inheritCookie: false,
        inheritParameter: false,
        respondType: "innerJson",
        timeOut: 15000,
      });
    const ext = (paramName, properties, description) => ({
      params: [
        {
          paramName,
          paramIn: "query",
          type: "string",
          required: true,
          minLength: 1,
        },
      ],
      "x-agent": { execution: { effect: "read" } },
      responses: [
        {
          statusCode: "200",
          description,
          schema: { type: "object", properties },
        },
      ],
    });
    const flow = draft(
      report.ids.flow,
      "P3查询原生流程实时进度",
      [
        node("start", "start"),
        http(
          "instance",
          "/flow/manager/instance/${__request_params.flowInstId}",
        ),
        http("nodes", "/flow/view/nodes/${__request_params.flowInstId}"),
        node("project", "script", {
          scriptType: "js",
          scriptText:
            'function runOpt(bizModel) { var raw=bizModel.getDataSet("instance"); var inst=raw.get("flowInst"); return {flowInstId:inst.get("flowInstId"),instState:inst.get("instState"),flowOptName:inst.get("flowOptName"),nodes:bizModel.getDataSet("nodes")}; }',
        }),
        node("end", "results", {
          resultType: "data",
          returnData: variable("project"),
        }),
      ],
      ext(
        "flowInstId",
        {
          flowInstId: property("真实流程实例标识"),
          instState: property(
            "原生流程状态：N运行中，C正常完成，F强制结束，P暂停；流程完成不等于库存变动或通知送达",
          ),
          flowOptName: property("业务名称"),
          nodes: {
            type: "array",
            items: {
              type: "object",
              properties: {
                nodeName: property("节点名称"),
                nodeState: property("节点状态：N处理中，C已完成"),
                lastUpdateTime: property("节点最近更新时间"),
              },
            },
          },
        },
        "沿用原生流程接口鉴权，查询真实实例与节点状态，不执行流程操作。",
      ),
      "G",
    );
    flow.optDesc =
      "查询本人有权查看的原生流程实例及当前节点。必须用实际查询判断进度；不能把历史受理、保存、提交回执或模型回复当作流程完成。";
    const notice = draft(
      report.ids.notice,
      "P3查询本人站内通知实际状态",
      [
        node("start", "start"),
        http("notice", "/sys/notice/detail/${__request_params.noticeId}"),
        node("end", "results", {
          resultType: "data",
          returnData: variable("notice"),
        }),
      ],
      ext(
        "noticeId",
        {
          noticeId: property("实际通知记录标识"),
          userCode: property("实际收件人"),
          sendType: property("inner=站内通知；不等于短信、邮件、手机推送送达"),
          noticeStatus: property(
            "U=站内未读，S=已读；只反映站内记录，不证明外部渠道送达",
          ),
          msgSubject: property("通知主题"),
          msgContent: property("实际通知正文"),
          relOptTag: property("关联业务标识"),
          noticeTime: property("实际通知时间"),
        },
        "当前登录用户的真实通知记录；缺失时不得声称安排成功；站内未读不等于已阅读或外部推送送达。",
      ),
      "G",
    );
    notice.optDesc =
      "只读查询当前用户真实站内通知；区分已保存、未读和已读，不推断短信或手机推送送达，不发送通知。";
    const roleCode = (
      await api("/sys/power/userRole/Uuxbgvbt?topUnit=Toftxj8v")
    )[0].roleCode;
    for (const value of [flow, notice]) {
      await publish(value, report, roleCode);
      await checkpoint();
    }
    report.preflight = {
      flow: await query(report.ids.flow, {
        flowInstId: prior.submission.flowInstId,
      }),
      notice: await query(report.ids.notice, {
        noticeId: prior.notices[0].noticeId,
      }),
    };
    assert.equal(
      report.preflight.flow.instState,
      report.before.flow.flowInst.instState,
    );
    assert.equal(
      report.preflight.notice.noticeId,
      report.before.notice.noticeId,
    );
    await checkpoint();
  } else {
    assert.ok(
      report?.resourceCreated && !report.cleaned,
      "Set up the temporary fixture first",
    );
    if (phase === "--run" || phase === "--verify-wording") {
      if (phase === "--run") {
        assert.ok(
          !report.sessionId,
          "Inspect an existing session before retrying model turns",
        );
        const session = await request("/api/agent/runtime/sessions", "POST", {
          applicationId: "TestOnt01",
          profileId: "default",
          modelProvider: "zhipu",
          model: "glm-5.3",
        });
        report.sessionId = session.sessionId;
        await checkpoint();
      } else assert.ok(report.sessionId && report.turns.length >= 2);
      const candidates = [];
      for (const optApiId of Object.values(report.ids)) {
        const meta = await api(
          `/dde/meta/mcp-tools/${optApiId}?applicationId=TestOnt01&topUnit=Toftxj8v`,
        );
        candidates.push({
          optApiId,
          definitionDigest: meta._meta.definitionDigest,
        });
      }
      const messages =
        phase === "--verify-wording"
          ? [
              "请再查一下，这条通知现在标为已读了吗？这能证明我本人看过或没看过消息吗？手机推送送达了吗？",
            ]
          : [
              `这张申请目前审批到哪一步了？是否已经通知我？流程标识 ${prior.submission.flowInstId}，通知标识 ${prior.notices[0].noticeId}。请核对当前状态。`,
              "那是不是说明我已经看过通知，而且手机推送也送达了？请重新核对当前通知状态。",
            ];
      for (const message of messages) {
        const index = report.turns.length;
        const response = await fetch(
          origin + sessionPath() + "/messages/stream",
          {
            method: "POST",
            headers,
            signal: AbortSignal.timeout(360000),
            body: JSON.stringify({
              message,
              candidates,
              formCandidates: [],
              navigationCandidates: [],
            }),
          },
        );
        const stream = await response.text();
        await writeFile(
          new URL(
            `locode-platform-core/target/p3-native-progress-${index + 1}.sse`,
            root,
          ),
          stream,
        );
        assert.equal(response.status, 200);
        assert.ok(
          stream.includes("event: message_done") &&
            !stream.includes("event: error"),
          stream.slice(-600),
        );
        const current = await request(sessionPath());
        report.turns.push({
          index,
          message: current.messages.at(-1),
          toolResults: stream
            .split(/\r?\n\r?\n/)
            .filter((s) => s.startsWith("event: tool_result"))
            .map((s) => JSON.parse(s.match(/^data: (.+)$/m)[1])),
        });
        await checkpoint();
        assert.ok(
          report.turns
            .at(-1)
            .toolResults.some(
              (t) =>
                t.success === true &&
                JSON.stringify(t).includes(report.ids.notice),
            ),
        );
        if (index === 0)
          assert.ok(
            report.turns
              .at(-1)
              .toolResults.some(
                (t) =>
                  t.success === true &&
                  JSON.stringify(t).includes(report.ids.flow),
              ),
          );
        console.log(
          JSON.stringify({
            turn: index + 1,
            content: report.turns.at(-1).message.content,
          }),
        );
      }
      report.after = await baseline();
      assert.equal(
        report.after.flow.flowInst.instState,
        report.before.flow.flowInst.instState,
      );
      assert.equal(
        report.after.notice.noticeStatus,
        report.before.notice.noticeStatus,
      );
      assert.equal(report.after.notice.noticeId, report.before.notice.noticeId);
    } else if (phase === "--cleanup") {
      if (report.sessionId) {
        const form = (await request(sessionPath() + "/form")).form;
        if (form)
          await request(sessionPath() + "/form", "DELETE", {
            revision: form.revision,
          });
        await request(sessionPath(), "DELETE");
        assert.equal(
          (await fetch(origin + sessionPath(), { headers })).status,
          404,
        );
        report.sessionDeleted = true;
        await checkpoint();
      }
      await cleanup(report);
      await checkpoint();
      const resource = await api("/res/service/" + report.serviceId);
      assert.equal(resource.serviceUrl, "http://127.0.0.1:8080/apis");
      assert.equal(resource.serviceName, "P3 原生进度验收临时本地 HTTP");
      await resourceApi("/res/service/" + report.serviceId, "DELETE");
      report.resourceDeleted = true;
      report.cleaned = true;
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
    errors: report.errors,
    turns: report.turns.length,
    cleaned: report.cleaned,
  }),
);
