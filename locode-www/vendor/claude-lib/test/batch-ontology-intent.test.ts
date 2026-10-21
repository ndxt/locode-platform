import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { createWriteTool } from '../packages/core/src/tools/file/createWriteTool.js';
import { createReadTool } from '../packages/core/src/tools/file/createReadTool.js';
import { createEditTool } from '../packages/core/src/tools/file/createEditTool.js';
import {
  batchCheckpointKey,
  batchFileIntent,
  verifyBatchItems,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { batchSummary, listBatchCheckpoints } from '../packages/core/src/runtime/batchContext.js';
import type { ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';
import { createLocodeArtifactRuntimeTools } from '../packages/locode-mcp/src/runtimeTools.js';
import { LOCODE_ARTIFACT_VALIDATE_TOOL_NAME } from '../packages/locode-mcp/src/toolDefinitions.js';
import { ontologyIntentNormalizer } from '../packages/locode-mcp/src/ontologyVerification.js';
import {
  autoPermission,
  collect,
  createTempWorkspace,
  createTestContainer,
  runTool,
  ScriptedModel,
  streamEvents,
} from './helpers.js';

const target = 'model.ontology.json';
const sessionId = 'ontology-intent-session';
const valuePointer = '/definition/objects/0/properties/0/constraints/0/value';

// Isolated offline data; no saved acceptance model, credentials or live backend is used.
function definition() {
  return {
    $schema: 'locode.business-ontology/v1',
    ontologyId: 'intent-fixture',
    displayName: 'Intent fixture',
    scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'mod' },
    version: { number: 2, baseVersion: 1, state: 'draft', contentHash: 'retain-business-hash' },
    objects: [
      {
        id: 'obj.fixture',
        displayName: 'Fixture',
        properties: [
          {
            id: 'amount',
            type: 'integer',
            required: true,
            constraints: [{ rule: 'gt', value: 0 }],
          },
        ],
      },
    ],
    'x-design-review': { status: 'approved', reviewId: 'isolated-test-review' },
    'x-business-note': 'retain-all-business-fields',
    'x-ontology-group': '',
  };
}

const call = (name: string, input: unknown): ModelStreamEvent[] => [
  { type: 'message_start', messageId: 'call' },
  {
    type: 'tool_use_delta',
    index: 0,
    toolUseId: 'call-id',
    name,
    inputDelta: JSON.stringify(input),
  },
  { type: 'message_stop', stopReason: 'tool_calls' },
];

const done = (): ModelStreamEvent[] => [
  { type: 'message_start', messageId: 'answer' },
  { type: 'text_delta', text: 'Fixture complete' },
  { type: 'message_stop', stopReason: 'end_turn' },
];

const register = () =>
  call('TodoWrite', {
    batch: { id: 'fixture-batch', objective: 'Verify isolated ontology', targets: [target] },
  });

const verify = (value: number) =>
  call('TodoWrite', {
    updates: [
      { path: target, status: 'verify', checks: [{ pointer: valuePointer, equals: value }] },
    ],
  });

async function fixture(initial?: ReturnType<typeof definition>) {
  const workspace = await createTempWorkspace(
    initial ? { [target]: JSON.stringify(initial, null, 2) } : {},
  );
  const adapter = createNodeWorkspaceAdapter(workspace.cwd);
  const storage = createMemoryStorageAdapter();
  const requests: string[] = [];
  const saved = async () => {
    const current = JSON.parse(await readFile(path.join(workspace.cwd, target), 'utf8'));
    // Emulate only the server-managed revision/review rewrite, preserving every business field.
    current.version.number = 20;
    current.version.baseVersion = 19;
    current.version.state = 'draft';
    delete current['x-design-review'];
    return current;
  };
  const service = new LocodeArtifactService({
    applicationId: 'app',
    projectGeneration: '7',
    baseUrl: 'https://example.test',
    apiPrefix: '/apis',
    fetchImpl: async (url) => {
      const route = new URL(String(url)).pathname.replace(/^\/apis/, '');
      requests.push(route);
      let data: unknown;
      if (route === '/app/workspace/app/snapshot')
        data = {
          mode: 'v2',
          generation: '7',
          revision: '1',
          fileTree: { version: 1, applicationId: 'app', nodes: [] },
        };
      else if (route === '/app/workspace/app/contents:batch')
        data = {
          items: [
            {
              status: 'ok',
              draft: {
                docId: 'native-fixture-doc',
                applicationId: 'app',
                moduleId: 'mod',
                docType: 'ontology',
                docContent: JSON.stringify(await saved()),
              },
            },
          ],
        };
      else if (route === '/app/ontology/draft/revisions/app/mod') data = { '': 20 };
      else if (route === '/app/ontology/draft/app/mod') data = await saved();
      else if (route === '/app/ontology/draft/validate/app/mod')
        data = {
          rulesVersion: '2026-10-21',
          inputHash: 'fixture-hash',
          generation: '7',
          draftRevisions: { '': 20 },
          definition: await saved(),
          sources: [],
          diagnostics: [],
        };
      else throw new Error('Unexpected fixture route: ' + route);
      return Response.json({ code: 0, data });
    },
  });
  service.readFile = async () =>
    ({
      ref: { fileId: 'native-fixture-doc', fileType: 'ontology', moduleId: 'mod', raw: {} },
      content: await saved(),
    }) as never;
  const verifier = createLocodeArtifactRuntimeTools(service, {
    resolveArtifactReference: async () => ({ fileId: 'native-fixture-doc' }),
  }).find((tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME)!;
  const services = {
    workspace: adapter,
    currentDirectory: workspace.cwd,
    abortSignal: new AbortController().signal,
  };
  async function run(script: ModelStreamEvent[][]) {
    let index = 0;
    const model = new ScriptedModel(async () => streamEvents(script[index++] ?? done()));
    const runtime = new ClaudeCodeRuntime({
      adapters: { model, storage, workspace: adapter, permissions: autoPermission() },
      toolRegistry: {
        createTools: () => [
          createTodoWriteTool(),
          createReadTool(),
          createWriteTool(),
          createEditTool(),
          verifier,
        ],
      },
      maxTurns: 8,
    });
    const session = await runtime.createSession({ cwd: workspace.cwd, sessionId, resume: true });
    try {
      const events = await collect(session.send('Run isolated intent regression'));
      const batch = (await storage.readAgentMetadata(batchCheckpointKey(sessionId)))!
        .batch as BatchProgress;
      return { events, model, batch };
    } finally {
      await runtime.dispose();
    }
  }
  return { workspace, storage, verifier, services, requests, run };
}

function oldBatch(expected: unknown, pointer = valuePointer, equals: unknown = 0): BatchProgress {
  return {
    id: 'old-fixture-batch',
    objective: 'Verify retained intent',
    scopes: [{ id: 'old-fixture-batch', objective: 'Verify retained intent', targets: [target] }],
    items: [
      {
        path: target,
        status: 'in_progress',
        reviewed: true,
        expected,
        checks: [{ pointer, equals }],
        verification: {
          saved: false,
          valid: true,
          checksPassed: false,
          readback: 'mismatch',
          fingerprint: 'prior-readback-fingerprint',
          checkedAt: 1,
          details: ['Historical flat/wrapper mismatch'],
        },
      },
    ],
  };
}

describe('host-owned ontology write intent', () => {
  it.each(['Write', 'Edit'] as const)(
    'freezes %s through the real ontology verifier and verifies the wrapped saved definition',
    async (operation) => {
      const original = definition();
      const f = await fixture(operation === 'Edit' ? original : undefined);
      try {
        const script =
          operation === 'Write'
            ? [register(), call('Write', { file_path: target, content: JSON.stringify(original) })]
            : [
                register(),
                call('Read', { file_path: target }),
                call('Edit', {
                  file_path: target,
                  old_string: '"value": 0',
                  new_string: '"value": 1',
                }),
              ];
        const { events, batch } = await f.run([
          ...script,
          verify(operation === 'Edit' ? 1 : 0),
          done(),
        ]);
        const item = batch.items[0]!;
        expect(
          events.some((event) =>
            operation === 'Write'
              ? event.type === 'file_write_applied'
              : event.type === 'file_edit_applied',
          ),
        ).toBe(true);
        expect(item.status, JSON.stringify(item.verification)).toBe('completed');
        expect(item.verification).toMatchObject({
          saved: true,
          readback: 'matched',
          checksPassed: true,
        });
        expect(item.verification?.identity).toEqual({
          applicationId: 'app',
          generation: '7',
          fileId: 'native-fixture-doc',
          fileType: 'ontology',
          moduleId: 'mod',
        });
        expect(item.expected).toMatchObject({
          definition: {
            ontologyId: 'intent-fixture',
            version: { contentHash: 'retain-business-hash' },
            'x-business-note': 'retain-all-business-fields',
            objects: [
              {
                properties: [
                  { constraints: [{ rule: 'gt', value: operation === 'Edit' ? 1 : 0 }] },
                ],
              },
            ],
          },
        });
        expect(Object.keys(item.expected as object)).toEqual(['definition']);
        expect((item.expected as any).definition.version).toEqual({
          contentHash: 'retain-business-hash',
        });
        expect((item.expected as any).definition).not.toHaveProperty('x-design-review');
        expect(f.requests).toContain('/app/ontology/draft/validate/app/mod');
      } finally {
        await f.workspace.cleanup();
      }
    },
  );

  it('uses a deferred verifier for pre-write intent without ToolSearch activation', async () => {
    const f = await fixture();
    f.verifier.deferLoading = true;
    try {
      const { events, model, batch } = await f.run([
        register(),
        call('Write', { file_path: target, content: JSON.stringify(definition()) }),
        verify(0),
        done(),
      ]);
      expect(model.requests[0]!.tools?.some((tool) => tool.name === f.verifier.name)).toBe(false);
      expect(
        events.some((event) => event.type === 'tool_use_start' && event.toolName === 'ToolSearch'),
      ).toBe(false);
      expect(batch.items[0]!.expected).toHaveProperty('definition.ontologyId', 'intent-fixture');
      expect(batch.items[0]!.status).toBe('completed');
      // Correct pre-write capture needs no later migration audit to repair a flat checkpoint.
      expect(batch.items[0]!.intentNormalizations).toBeUndefined();
    } finally {
      await f.workspace.cleanup();
    }
  });

  it('preserves ordinary JSON and JSON-looking Markdown under the multi-artifact verifier', async () => {
    const f = await fixture();
    try {
      expect(batchFileIntent([f.verifier], 'ordinary.api.json', '{"required":false}')).toEqual({
        required: false,
      });
      expect(batchFileIntent([f.verifier], 'notes.md', '{"required":false}')).toBe(
        '{"required":false}',
      );
      expect(batchFileIntent([f.verifier], 'notes.md', 'full text\n')).toBe('full text\n');
      expect(f.requests).toEqual([]);
    } finally {
      await f.workspace.cleanup();
    }
  });

  it('is pure and idempotent while retaining all non-managed fields', () => {
    const original = definition();
    const prior = structuredClone(original);
    const normalized = ontologyIntentNormalizer.normalize(original);
    expect(original).toEqual(prior);
    expect(ontologyIntentNormalizer.normalize(normalized)).toEqual(normalized);
    const expected = structuredClone(original) as Record<string, any>;
    delete expected.version.number;
    delete expected.version.baseVersion;
    delete expected.version.state;
    delete expected['x-design-review'];
    expect(normalized).toEqual({ definition: expected });
  });

  it.each([false, true])(
    'normalizes retained flat intent with an audit, preserving old business differences (changed: %s)',
    async (changed) => {
      const original = definition();
      const current = structuredClone(original);
      if (changed) current.objects[0]!.properties[0]!.constraints[0]!.value = 1;
      const f = await fixture(current);
      const batch = oldBatch(original, valuePointer, changed ? 1 : 0);
      try {
        await verifyBatchItems(batch, [f.verifier], f.services);
        const item = batch.items[0]!;
        expect(item.intentNormalizations).toEqual([
          {
            at: expect.any(Number),
            normalizerId:
              'locode-ontology-write-intent-v1+locode-workflow-flow-intent-v1+saved-test-execution-observation-v1',
            previous: original,
            normalized: item.expected,
            priorFingerprint: 'prior-readback-fingerprint',
          },
        ]);
        expect(
          (item.expected as any).definition.objects[0].properties[0].constraints[0].value,
        ).toBe(0);
        expect(item.verification?.checksPassed).toBe(true);
        expect(item.status).toBe(changed ? 'in_progress' : 'completed');
        expect(item.verification?.readback).toBe(changed ? 'mismatch' : 'matched');
        if (changed)
          expect(item.verification?.details).toContain('Saved content differs at ' + valuePointer);
        await verifyBatchItems(batch, [f.verifier], f.services);
        expect(item.intentNormalizations).toHaveLength(1);
        const summary = batchSummary(batch, [target]);
        const listed = JSON.stringify(listBatchCheckpoints(batch, { kind: 'targets' }));
        for (const projection of [summary, listed]) {
          expect(projection).not.toContain('"intentNormalizations"');
          expect(projection).not.toContain('"previous"');
          expect(projection).not.toContain('"normalized"');
          expect(projection).not.toContain('retain-all-business-fields');
          expect(projection).not.toContain('isolated-test-review');
        }
        expect(JSON.parse(summary).requestedVerification[0]).not.toHaveProperty('expected');
        const container = createTestContainer({ cwd: f.workspace.cwd });
        container.appState.set({ ...container.appState.get(), batchProgress: batch });
        const inspected = await runTool(createTodoWriteTool(), { inspect: target }, container);
        expect(
          JSON.parse(inspected.result.content as string).intentNormalizations[0],
        ).toMatchObject({
          previous: original,
          normalized: item.expected,
        });
      } finally {
        await f.workspace.cleanup();
      }
    },
  );

  it('does not rewrite a wrong ontology check or treat shape migration as semantic acceptance', async () => {
    const original = definition();
    const f = await fixture(original);
    const batch = oldBatch(original, '/ontologyId', 'intent-fixture');
    try {
      await verifyBatchItems(batch, [f.verifier], f.services);
      expect(batch.items[0]!.checks).toEqual([
        { pointer: '/ontologyId', equals: 'intent-fixture' },
      ]);
      expect(batch.items[0]!.verification).toMatchObject({
        saved: true,
        readback: 'matched',
        checksPassed: false,
      });
      expect(batch.items[0]!.verification?.details).toContain(
        'Acceptance check failed at /ontologyId',
      );
      expect(batch.items[0]!.status).toBe('in_progress');
    } finally {
      await f.workspace.cleanup();
    }
  });

  it.each(['Write', 'Edit'] as const)(
    'does not perform %s when the host normalizer throws',
    async (operation) => {
      const original = definition();
      const f = await fixture(original);
      const normalize = vi.fn(() => {
        throw new Error('Fixture projection rejected');
      });
      f.verifier.taskVerification!.intentNormalizer = { id: 'reject-fixture', normalize };
      try {
        const edit =
          operation === 'Write'
            ? {
                file_path: target,
                content: JSON.stringify({ ...original, displayName: 'Changed' }),
              }
            : { file_path: target, old_string: '"value": 0', new_string: '"value": 1' };
        const { events, batch } = await f.run([
          register(),
          call('Read', { file_path: target }),
          call(operation, edit),
          [{ type: 'error', error: new Error('End isolated fixture') }],
        ]);
        expect(normalize).toHaveBeenCalled();
        expect(
          events.some(
            (event) => event.type === 'file_write_applied' || event.type === 'file_edit_applied',
          ),
        ).toBe(false);
        expect(JSON.parse(await readFile(path.join(f.workspace.cwd, target), 'utf8'))).toEqual(
          original,
        );
        expect(batch.items[0]!.expected).toBeUndefined();
        expect(batch.items[0]!.intentNormalizations).toBeUndefined();
      } finally {
        await f.workspace.cleanup();
      }
    },
  );

  it('fails closed on malformed legacy frozen intent without reading actual or changing intent', async () => {
    const original = definition();
    const f = await fixture(original);
    const invalid = { definition: original, diagnostics: [] };
    const batch = oldBatch(invalid);
    try {
      await verifyBatchItems(batch, [f.verifier], f.services);
      expect(batch.items[0]!.expected).toEqual(invalid);
      expect(batch.items[0]!.intentNormalizations).toBeUndefined();
      expect(batch.items[0]!.verification).toMatchObject({
        saved: false,
        valid: false,
        readback: 'unknown',
      });
      expect(batch.items[0]!.verification?.details.join(' ')).toContain(
        'only its intended definition',
      );
      expect(batch.items[0]!.status).toBe('in_progress');
      expect(f.requests).toEqual([]);
    } finally {
      await f.workspace.cleanup();
    }
  });
});
