import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createLocodeRuntimeToolRegistry } from '../../locode-bridge/src/runtimeHost.js';
import { parseBusinessPlan } from '../src/businessProgressService.js';
import { createLocodeMcpServer } from '../src/server.js';
import {
  LOCODE_PROGRESS_READ_TOOL_NAME,
  LOCODE_PROGRESS_REVIEW_TOOL_NAME,
  LOCODE_PROGRESS_VERIFY_TOOL_NAME,
  resolveLocodeToolWireName,
} from '../src/toolDefinitions.js';
import { createTempWorkspace, createTestContainer, runTool } from '../../../test/helpers.js';
import {
  createMockNativeProgressFixture,
  type MockProgressFixtureEvent,
  type MockProgressFixtureMode,
} from './fixtures/businessProgressVerificationNativeFixture.js';

const childFlag = '--progress-verification-stdio-fixture';
const eventPrefix = '[MOCK_NATIVE_PROGRESS_EVENT]';
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// A real SDK Client talks to a separate Node process over stdin/stdout. Native
// reads and stage storage are explicitly mocked; this is not platform acceptance.
if (process.argv.includes(childFlag)) {
  const mode = process.argv[process.argv.indexOf(childFlag) + 1] as MockProgressFixtureMode;
  const fixture = await createMockNativeProgressFixture(mode, (event) => {
    process.stderr.write(`${eventPrefix}${JSON.stringify(event)}\n`);
  });
  await createLocodeMcpServer(fixture.service).connect(new StdioServerTransport());
} else {
  test('real SDK stdio and embedded progress review/verify share schemas, baselines and static stage results (mock native I/O)', async () => {
    const pair = await createPair();
    try {
      const listed = await pair.client.listTools();
      for (const name of [LOCODE_PROGRESS_REVIEW_TOOL_NAME, LOCODE_PROGRESS_VERIFY_TOOL_NAME]) {
        const wire = listed.tools.find((tool) => tool.name === resolveLocodeToolWireName(name));
        assert.ok(wire);
        assert.deepEqual(wire.inputSchema, json(pair.tool(name).inputSchema));
      }
      assert.equal(pair.container.appState.get().batchProgress, undefined);
      const readInput = { planDocId: pair.fixture.plan.identity.planDocId };
      const nativeRead = await pair.stdio(LOCODE_PROGRESS_READ_TOOL_NAME, readInput);
      assert.deepEqual(
        nativeRead,
        json(await pair.embedded(LOCODE_PROGRESS_READ_TOOL_NAME, readInput)),
      );
      const baseline = await pair.fixture.baseline();
      const selected = { ...baseline, targetPaths: [pair.fixture.paths.output] };
      const browserReview = await pair.embedded(LOCODE_PROGRESS_REVIEW_TOOL_NAME, selected);
      const stdioReview = await pair.stdio(LOCODE_PROGRESS_REVIEW_TOOL_NAME, selected);
      assert.deepEqual(stdioReview, json(browserReview));
      const review = stdioReview as {
        reviewedTargets: unknown[];
        closurePaths: string[];
        persisted: boolean;
      };
      assert.deepEqual(review.closurePaths, Object.values(pair.fixture.paths));
      assert.equal(review.persisted, false);
      assert.equal(pair.fixture.staged.length, 0);
      const verifyInput = { ...selected, reviewedTargets: review.reviewedTargets };
      const browserResult = await pair.embedded(LOCODE_PROGRESS_VERIFY_TOOL_NAME, verifyInput);
      const stdioResult = await pair.stdio(LOCODE_PROGRESS_VERIFY_TOOL_NAME, verifyInput);
      assert.deepEqual(stdioResult, json(browserResult));
      assert.deepEqual(
        Object.fromEntries(
          [
            'stageId',
            'persisted',
            'freshAcceptanceVerified',
            'observation',
            'commitProtection',
          ].map((key) => [key, (stdioResult as Record<string, unknown>)[key]]),
        ),
        {
          stageId: 'protocol-stage-1',
          persisted: false,
          freshAcceptanceVerified: false,
          observation: 'saved-static-verification',
          commitProtection: 'plan-only-cas',
        },
      );
      // Verification stages a receipt; reading again still sees the same pending
      // native plan because this regression never invokes artifact_commit.
      assert.deepEqual(await pair.stdio(LOCODE_PROGRESS_READ_TOOL_NAME, readInput), nativeRead);
      assert.deepEqual(
        json(await pair.embedded(LOCODE_PROGRESS_READ_TOOL_NAME, readInput)),
        nativeRead,
      );
      assert.equal(pair.container.appState.get().batchProgress, undefined);
      await pair.close();
      const stdioEvents = pair.stdioEvents();
      assert.deepEqual(withoutStageBodies(stdioEvents), withoutStageBodies(pair.fixture.events));
      assert.equal(pair.fixture.staged.length, 1);
      const staged = stdioEvents.filter((event) => event.method === 'stage');
      assert.equal(staged.length, 1);
      const projected = parseBusinessPlan({
        ...pair.fixture.plan,
        source: staged[0]!.artifacts![0]!.source!,
      })!;
      const embeddedProjection = parseBusinessPlan({
        ...pair.fixture.plan,
        source: pair.fixture.staged[0]![0]!.source!,
      })!;
      // Wall-clock observations legitimately differ between processes. Compare
      // every other projection field, keeping all timestamps valid and explicit.
      for (const projection of [projected, embeddedProjection]) {
        assert.ok(projection.targets.every((target) => target.status === 'completed'));
        assert.ok(
          projection.targets.every(
            (target) =>
              target.layers.saved === 'passed' &&
              target.layers.structural === 'passed' &&
              target.layers.criteria === 'passed' &&
              target.layers.runtime === 'unverified' &&
              target.layers.published === 'unverified',
          ),
        );
        assert.deepEqual(projection.requirements!.knownIds, ['REQ-1']);
        assert.ok(
          projection.targets.every(
            (target) =>
              Number.isSafeInteger(target.verification!.checkedAt) &&
              target.verification!.checkedAt > 0,
          ),
        );
      }
      assert.deepEqual(withoutCheckedAt(projected), withoutCheckedAt(embeddedProjection));
      assertNoExecution(stdioEvents);
      assertNoExecution(pair.fixture.events);
    } finally {
      await pair.cleanup();
    }
  });

  test('real stdio rejects proof injection, foreign app, stale plan and incomplete/stale review before staging (mock native I/O)', async () => {
    const pair = await createPair();
    try {
      const selected = {
        ...(await pair.fixture.baseline()),
        targetPaths: [pair.fixture.paths.output],
      };
      const review = (await pair.stdio(LOCODE_PROGRESS_REVIEW_TOOL_NAME, selected)) as {
        reviewedTargets: Record<string, unknown>[];
      };
      assert.deepEqual(
        review,
        json(await pair.embedded(LOCODE_PROGRESS_REVIEW_TOOL_NAME, selected)),
      );
      const verify = { ...selected, reviewedTargets: review.reviewedTargets };
      const cases = [
        { ...verify, verification: { saved: true } },
        { ...verify, applicationId: 'another-app' },
        { ...verify, expectedContentRevision: '4' },
        { ...verify, reviewedTargets: review.reviewedTargets.slice(1) },
        {
          ...verify,
          reviewedTargets: review.reviewedTargets.map((target, index) =>
            index === 2 ? { ...target, digest: '0'.repeat(64) } : target,
          ),
        },
        {
          ...verify,
          reviewedTargets: review.reviewedTargets.map((target) => ({ ...target, source: 'proof' })),
        },
      ];
      for (const input of cases) {
        const wire = await pair.callStdio(LOCODE_PROGRESS_VERIFY_TOOL_NAME, input);
        assert.equal(wire.isError, true);
        const embedded = await pair.callEmbedded(LOCODE_PROGRESS_VERIFY_TOOL_NAME, input);
        assert.equal(embedded.isError, true);
      }
      await pair.close();
      for (const events of [pair.stdioEvents(), pair.fixture.events]) {
        assert.equal(events.filter((event) => event.method === 'stage').length, 0);
        assertNoExecution(events);
      }
      assert.equal(pair.fixture.staged.length, 0);
      assert.equal(pair.container.appState.get().batchProgress, undefined);
    } finally {
      await pair.cleanup();
    }
  });

  test('unknown staging result terminates the SDK call without automatic retry or commit (mock native I/O)', async () => {
    const pair = await createPair('unknown-stage');
    try {
      const selected = {
        ...(await pair.fixture.baseline()),
        targetPaths: [pair.fixture.paths.output],
      };
      const review = (await pair.stdio(LOCODE_PROGRESS_REVIEW_TOOL_NAME, selected)) as {
        reviewedTargets: unknown[];
      };
      const browserReview = (await pair.embedded(LOCODE_PROGRESS_REVIEW_TOOL_NAME, selected)) as {
        reviewedTargets: unknown[];
      };
      const stdio = await pair.callStdio(LOCODE_PROGRESS_VERIFY_TOOL_NAME, {
        ...selected,
        reviewedTargets: review.reviewedTargets,
      });
      assert.equal(stdio.isError, true);
      assert.match(JSON.stringify(stdio.content), /stage receipt unknown/);
      const embedded = await pair.callEmbedded(LOCODE_PROGRESS_VERIFY_TOOL_NAME, {
        ...selected,
        reviewedTargets: browserReview.reviewedTargets,
      });
      assert.equal(embedded.isError, true);
      assert.match(embedded.content, /stage receipt unknown/);
      await pair.stdio(LOCODE_PROGRESS_READ_TOOL_NAME, { planDocId: selected.planDocId });
      await pair.embedded(LOCODE_PROGRESS_READ_TOOL_NAME, { planDocId: selected.planDocId });
      await pair.close();
      for (const events of [pair.stdioEvents(), pair.fixture.events]) {
        assert.equal(events.filter((event) => event.method === 'progress_verify').length, 1);
        assert.equal(events.filter((event) => event.method === 'stage').length, 1);
        assertNoExecution(events);
      }
      assert.ok(
        parseBusinessPlan(pair.fixture.plan)!.targets.every(
          (target) => target.status === 'pending',
        ),
      );
      assert.equal(pair.container.appState.get().batchProgress, undefined);
    } finally {
      await pair.cleanup();
    }
  });
}

async function createPair(mode: MockProgressFixtureMode = 'normal') {
  const fixture = await createMockNativeProgressFixture(mode);
  const workspace = await createTempWorkspace({});
  const container = createTestContainer({ cwd: workspace.cwd });
  const registry = createLocodeRuntimeToolRegistry({
    locodeArtifactService: fixture.service,
    prepareArtifactStage: async () => undefined,
  });
  const tools = registry.createTools({ planMode: { enabled: false } } as never);
  const fixtureFile = fileURLToPath(import.meta.url);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx', fixtureFile, childFlag, mode],
    cwd: resolve(dirname(fixtureFile), '..'),
    env: {
      PATH: process.env.PATH ?? '',
      ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
      ...(process.env.TEMP ? { TEMP: process.env.TEMP } : {}),
      ...(process.env.TMP ? { TMP: process.env.TMP } : {}),
    },
    stderr: 'pipe',
  });
  const diagnostics: string[] = [];
  assert.ok(transport.stderr);
  transport.stderr.on('data', (chunk: Buffer | string) => diagnostics.push(chunk.toString()));
  const client = new Client({ name: 'mock-progress-protocol-regression', version: '1.0.0' });
  const tool = (name: string) => {
    const found = tools.find((entry) => entry.name === name);
    assert.ok(found, `Missing embedded tool ${name}.`);
    return found;
  };
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await client.close();
  };
  const cleanup = async () => {
    await close();
    await workspace.cleanup();
  };
  try {
    await client.connect(transport);
  } catch (error) {
    await cleanup();
    throw error;
  }
  const callStdio = (name: string, input: Record<string, unknown>) =>
    client.callTool({ name: resolveLocodeToolWireName(name), arguments: input });
  const callEmbedded = async (name: string, input: unknown) =>
    (await runTool(tool(name), input, container)).result;
  return {
    fixture,
    container,
    client,
    tool,
    callStdio,
    callEmbedded,
    close,
    cleanup,
    stdioEvents: () =>
      diagnostics
        .join('')
        .split(/\r?\n/)
        .filter((line) => line.startsWith(eventPrefix))
        .map((line) => JSON.parse(line.slice(eventPrefix.length)) as MockProgressFixtureEvent),
    stdio: async (name: string, input: Record<string, unknown>) => {
      const response = await callStdio(name, input);
      assert.notEqual(response.isError, true, JSON.stringify(response.content));
      return (response.structuredContent as { result: unknown }).result;
    },
    embedded: async (name: string, input: unknown) => {
      const result = await callEmbedded(name, input);
      assert.notEqual(result.isError, true, result.content);
      return result.data;
    },
  };
}

function assertNoExecution(events: MockProgressFixtureEvent[]) {
  assert.equal(
    events.some((event) => ['commit', 'gateway_run', 'saved_tests_run'].includes(event.method)),
    false,
  );
}

function withoutStageBodies(events: MockProgressFixtureEvent[]) {
  return events.map(({ artifacts: _artifacts, ...event }) => event);
}

function withoutCheckedAt(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutCheckedAt);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'checkedAt')
      .map(([key, entry]) => [key, withoutCheckedAt(entry)]),
  );
}
