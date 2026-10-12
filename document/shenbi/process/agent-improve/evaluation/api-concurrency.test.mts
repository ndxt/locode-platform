import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, resolve } from "node:path";
import { test } from "node:test";
import {
  concurrencyPrompt,
  concurrencyWorkOrders,
  intervalUnionMs,
  parseConcurrencyLevels,
  runConcurrencyEvaluation,
  summarizeRequestUsage,
  summarizeTimings,
  type RequestRecord,
} from "./api-concurrency.mjs";

test("three frozen work orders have different native identities, no dependencies and the same calculation contract", () => {
  const orders = concurrencyWorkOrders();
  for (const key of ["fileId", "name", "path"] as const)
    assert.equal(new Set(orders.map((order) => order.target[key])).size, 3);
  assert.equal(new Set(orders.map((order) => order.request.path)).size, 3);
  assert.equal(
    new Set(orders.flatMap((order) => order.requirementIds)).size,
    9,
  );
  for (const order of orders) {
    assert.deepEqual(order.contract, orders[0].contract);
    assert.deepEqual(order.artifactDependencies, []);
    assert.deepEqual(order.databaseDependencies, []);
    assert.equal(order.target.base.exists, false);
    assert.ok(
      order.acceptanceCriteria.every(
        (criterion) => !criterion.includes("REQ-QUOTE-"),
      ),
    );
  }
  assert.equal(concurrencyPrompt(), concurrencyPrompt(orders));
});

test("only the fixed 1/2/3 triplet may be reordered, never enlarged or repeated", () => {
  assert.deepEqual(parseConcurrencyLevels(), [1, 2, 3]);
  assert.deepEqual(parseConcurrencyLevels("3,1,2"), [3, 1, 2]);
  for (const levels of ["1,2,4", "3,3,3", "1,2", "1,2,3,4", "a,2,3"])
    assert.throws(() => parseConcurrencyLevels(levels));
});

test("all sent parent/child usage is counted once and missing/ambiguous usage remains incomplete", () => {
  const records = [
    record(1),
    record(2, {
      trace: { agentId: "child" },
      usage: { input_tokens: 3, output_tokens: 2, cache_read_input_tokens: 7 },
    }),
    record(3, { usage: null }),
    record(4, { terminalCount: 2 }),
    record(5, { sent: false }),
  ];
  const summary = summarizeRequestUsage(records);
  assert.equal(summary.sentRequests, 4);
  assert.equal(summary.completeUsageRequests, 2);
  assert.deepEqual(summary.missingOrAmbiguousUsageAttempts, [3, 4]);
  assert.deepEqual(summary.observedFieldSums, {
    input_tokens: 4,
    output_tokens: 3,
    cache_read_input_tokens: 7,
  });
  assert.deepEqual(summary.observedFieldRequestCounts, {
    input_tokens: 2,
    output_tokens: 2,
    cache_read_input_tokens: 1,
  });
  assert.deepEqual(summary.byRole, {
    parent: { sentRequests: 3, completeUsageRequests: 1 },
    child: { sentRequests: 1, completeUsageRequests: 1 },
  });
  assert.equal(summary.complete, false);
  assert.equal(summary.monetaryCost, null);
  assert.equal(summarizeRequestUsage([]).complete, false);
});

test("overlapping inclusive durations and unions are distinct from actual root elapsed; missing admission is unknown", () => {
  assert.equal(
    intervalUnionMs([
      [0, 10],
      [5, 20],
      [25, 30],
    ]),
    25,
  );
  const records = [
    record(1, { startedAt: 0, endedAt: 10 }),
    record(2, {
      startedAt: 5,
      endedAt: 20,
      statusEvents: [
        {
          at: 7,
          event: {
            type: "scheduler_status",
            phase: "admitted",
            state: "running",
            queueWaitMs: 2,
          },
        },
      ],
    }),
  ];
  const traces = [
    trace("tool.execution.started", 0, "a"),
    trace("tool.execution.started", 5, "b"),
    trace("tool.execution.completed", 10, "a"),
    trace("tool.execution.failed", 20, "b"),
    trace("tool.execution.started", 21, "missing"),
  ];
  const times = summarizeTimings(records, traces, 30);
  assert.equal(times.rootElapsedMs, 30);
  assert.equal(times.modelTransportInclusiveSumMs, 25);
  assert.equal(times.modelTransportUnionMs, 20);
  assert.equal(times.toolInclusiveSumMs, 25);
  assert.equal(times.toolUnionMs, 20);
  assert.equal(times.missingToolTerminals.length, 1);
  assert.equal(times.serverAdmission[0].observed, false);
  assert.deepEqual(times.serverAdmission[0].admittedQueueWaitMs, []);
  assert.deepEqual(times.serverAdmission[1].admittedQueueWaitMs, [2]);
});

test("offline preparation makes no network request, verifies all native contexts and refuses evidence overwrite", async () => {
  const directory = await mkdtemp(resolve(tmpdir(), "locode-api-concurrency-"));
  const previous = globalThis.fetch;
  let networkCalls = 0;
  globalThis.fetch = async () => {
    networkCalls++;
    throw new Error("Network forbidden in prepare test");
  };
  try {
    const output = resolve(directory, "prepared");
    await runConcurrencyEvaluation(["--prepare-only", output]);
    assert.equal(networkCalls, 0);
    const reports = await Promise.all(
      [1, 2, 3].map(async (level) =>
        JSON.parse(
          await readFile(resolve(output, `concurrency-${level}.json`), "utf8"),
        ),
      ),
    );
    assert.equal(new Set(reports.map((report) => report.promptSha256)).size, 1);
    for (const report of reports) {
      assert.equal(report.sourceStable, true);
      assert.equal(report.rootElapsedMs, null);
      assert.equal(report.requests.length, 0);
      assert.equal(report.nativeContexts.length, 3);
      assert.equal(report.targetResults.length, 3);
      assert.deepEqual(report.finalPaths, []);
      assert.ok(
        report.nativeRequests.every(
          (request: { method: string }) => request.method === "GET",
        ),
      );
    }
    await assert.rejects(
      runConcurrencyEvaluation(["--prepare-only", output]),
      /already exists/,
    );
  } finally {
    globalThis.fetch = previous;
    await removeTestDirectory(directory);
  }
});

test("real production dispatch with a fake model transport preserves all parent/child request and terminal evidence after disposal", async () => {
  const directory = await mkdtemp(resolve(tmpdir(), "locode-api-concurrency-"));
  const previous = globalThis.fetch;
  let networkCalls = 0;
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "http://127.0.0.1:3100/api/model/stream");
    networkCalls++;
    const { request } = JSON.parse(init!.body as string);
    const child = Boolean(request.trace?.agentId);
    const initial = !request.messages.some(
      (message: any) => message.role === "tool",
    );
    const events = [
      { type: "message_start", messageId: `fake-${networkCalls}` },
    ];
    if (!child && initial)
      events.push(
        ...(concurrencyWorkOrders().map((work_order, index) => ({
          type: "tool_use_delta",
          index,
          toolUseId: `delegate-${index}`,
          name: "mcp__locode_api__delegate",
          inputDelta: JSON.stringify({ work_order }),
        })) as any),
      );
    else
      events.push({
        type: "text_delta",
        text: "No draft produced in this transport/accounting fixture.",
      } as any);
    events.push({
      type: "message_stop",
      stopReason: !child && initial ? "tool_calls" : "stop",
      usage: { input_tokens: 1, output_tokens: 1 },
    } as any);
    return new Response(
      events.map((event) => JSON.stringify(event)).join("\n") + "\n",
      { status: 200, headers: { "content-type": "application/x-ndjson" } },
    );
  };
  try {
    const output = resolve(directory, "fake-model");
    await runConcurrencyEvaluation(["--run", output]);
    assert.equal(networkCalls, 15);
    for (const level of [1, 2, 3]) {
      const report = JSON.parse(
        await readFile(resolve(output, `concurrency-${level}.json`), "utf8"),
      );
      assert.equal(report.requests.length, 5);
      assert.equal(report.childRuns.length, 3);
      assert.equal(
        new Set(report.requests.map((request: any) => request.attempt)).size,
        5,
      );
      assert.equal(report.usage.complete, true);
      assert.deepEqual(report.usage.byRole, {
        parent: { sentRequests: 2, completeUsageRequests: 2 },
        child: { sentRequests: 3, completeUsageRequests: 3 },
      });
      assert.equal(report.completedModelRequests, 5);
      assert.equal(report.failure, null);
      assert.equal(report.writeEvents.length, 0);
      assert.ok(
        report.targetResults.every((target: any) => !target.artifactExists),
      );
      assert.equal(
        report.runtimeTraceEvents.filter(
          (event: any) => event.name === "subagent.run.terminal",
        ).length,
        3,
      );
      assert.ok(
        report.childRuns.every(
          (run: any) => run.coordinatorQueueWaitMs !== null,
        ),
      );
    }
  } finally {
    globalThis.fetch = previous;
    await removeTestDirectory(directory);
  }
});

function record(
  attempt: number,
  patch: Partial<RequestRecord> = {},
): RequestRecord {
  return {
    attempt,
    sent: true,
    startedAt: 0,
    endedAt: 1,
    trace: { modelRequestId: `model-${attempt}` },
    terminalCount: 1,
    usage: { input_tokens: 1, output_tokens: 1 },
    statusEvents: [],
    ...patch,
  };
}
function trace(name: string, milliseconds: number, spanId: string): any {
  return {
    name,
    timestamp: new Date(milliseconds).toISOString(),
    context: { runId: "run", spanId, toolUseId: spanId },
    data: { toolName: "fixture" },
  };
}
async function removeTestDirectory(directory: string) {
  assert.equal(resolve(directory), directory);
  assert.equal(resolve(directory, ".."), resolve(tmpdir()));
  assert.ok(basename(directory).startsWith("locode-api-concurrency-"));
  await rm(directory, { recursive: true, force: true });
}
