import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createLocodeMcpServer } from '../src/server.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import {
  getLocodeCapabilityMetadata,
  LOCODE_CAPABILITY_METADATA,
  locodeToolEffects,
  supportsWorkspaceApiReference,
  supportsWorkspaceArtifactPaths,
} from '../src/locodeCapabilityMetadata.js';
import {
  LOCODE_APPLICATION_LIST_TOOL_NAME,
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
  LOCODE_DB_REVERT_TABLE_TOOL_NAME,
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  LOCODE_FLOW_LAYOUT_TOOL_NAME,
  LOCODE_GATEWAY_RUN_TOOL_NAME,
  LOCODE_PERMISSION_COMMIT_TOOL_NAME,
  LOCODE_SKILL_LIST_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME,
  LOCODE_TOOL_NAME_REGISTRY,
} from '../src/toolDefinitions.js';

test('DB mock insertion, revert, and metadata sync describe possible writes conservatively', () => {
  for (const name of [
    LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
    LOCODE_DB_REVERT_TABLE_TOOL_NAME,
    LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  ]) {
    const effects = locodeToolEffects(name);
    assert.equal(effects.external, 'write');
    assert.equal(effects.observationOnly?.({ confirmWrite: false }) ?? false, false);
    assert.deepEqual(getLocodeCapabilityMetadata(name)?.effects, {
      workspace: 'none',
      external: 'write',
      observationMode: 'never',
    });
  }
});

test('capability metadata covers the existing registry and resolves both current tool surfaces', () => {
  assert.equal(LOCODE_CAPABILITY_METADATA.length, LOCODE_TOOL_NAME_REGISTRY.length);
  assert.equal(
    new Set(LOCODE_CAPABILITY_METADATA.map((metadata) => metadata.logicalId)).size,
    LOCODE_TOOL_NAME_REGISTRY.length,
  );
  for (const entry of LOCODE_TOOL_NAME_REGISTRY) {
    const embedded = getLocodeCapabilityMetadata(entry.legacyName)!;
    const stdio = getLocodeCapabilityMetadata(entry.wireName)!;
    assert.equal(embedded.logicalId, entry.logicalId);
    assert.equal(stdio, embedded);
    assert.deepEqual(JSON.parse(JSON.stringify(embedded)), embedded);
  }
  assert.equal(getLocodeCapabilityMetadata('invented_backend_action'), undefined);
  assert.throws(() => locodeToolEffects('invented_backend_action'), /Unknown Locode capability/);
});

test('scope metadata distinguishes application selection from application-independent discovery', () => {
  assert.equal(getLocodeCapabilityMetadata(LOCODE_CONTEXT_GET_TOOL_NAME)!.scope, 'application');
  assert.equal(
    getLocodeCapabilityMetadata(LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME)!.scope,
    'application',
  );
  assert.equal(
    getLocodeCapabilityMetadata(LOCODE_PERMISSION_COMMIT_TOOL_NAME)!.scope,
    'application',
  );
  assert.equal(
    getLocodeCapabilityMetadata(LOCODE_APPLICATION_LIST_TOOL_NAME)!.scope,
    'application-independent',
  );
  assert.equal(
    getLocodeCapabilityMetadata(LOCODE_FLOW_LAYOUT_TOOL_NAME)!.scope,
    'application-independent',
  );
});

test('publication preview includes workflow and never classifies malformed confirmation as observation', () => {
  const metadata = getLocodeCapabilityMetadata(LOCODE_ARTIFACT_PUBLISH_TOOL_NAME)!;
  assert.equal(metadata.effects.external, 'write');
  assert.equal(metadata.effects.observationMode, 'input-dependent');
  const effects = locodeToolEffects(LOCODE_ARTIFACT_PUBLISH_TOOL_NAME);
  for (const fileType of ['api', 'page', 'mobile', 'flow']) {
    const input = { fileId: 'saved-id', fileType };
    assert.equal(effects.observationOnly!(input), true);
    assert.equal(effects.observationOnly!({ ...input, confirmPublish: false }), true);
    assert.equal(effects.observationOnly!({ ...input, confirmPublish: true }), false);
    assert.equal(effects.observationOnly!({ ...input, confirmPublish: 'false' }), false);
  }
  for (const input of [
    null,
    [],
    {},
    { fileId: ' ', fileType: 'flow' },
    { fileId: 'x', fileType: 'react-page' },
  ])
    assert.equal(effects.observationOnly!(input), false);
});

test('uncertain receipt observation remains separate from confirmation and commits/execution', () => {
  const resolve = locodeToolEffects(LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME);
  assert.equal(resolve.observationOnly!({ stageId: 'original' }), true);
  assert.equal(resolve.observationOnly!({ stageId: 'original', confirmResolve: false }), true);
  for (const input of [
    {},
    { stageId: '' },
    { stageId: 'original', confirmResolve: true },
    { stageId: 'original', confirmResolve: 'false' },
  ])
    assert.equal(resolve.observationOnly!(input), false);
  for (const name of [
    LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
    LOCODE_GATEWAY_RUN_TOOL_NAME,
    LOCODE_PERMISSION_COMMIT_TOOL_NAME,
  ]) {
    assert.equal(getLocodeCapabilityMetadata(name)!.effects.external, 'write');
    assert.equal(getLocodeCapabilityMetadata(name)!.effects.observationMode, 'never');
    assert.equal(locodeToolEffects(name).observationOnly, undefined);
  }
});

test('path-aware artifact and API tools retain conservative workspace effects without treating staging as read-only', () => {
  assert.equal(supportsWorkspaceArtifactPaths(LOCODE_ARTIFACT_DIFF_TOOL_NAME), true);
  assert.equal(supportsWorkspaceApiReference(LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME), true);
  assert.equal(supportsWorkspaceArtifactPaths(LOCODE_CONTEXT_GET_TOOL_NAME), false);
  assert.deepEqual(locodeToolEffects(LOCODE_ARTIFACT_DIFF_TOOL_NAME), {
    workspace: 'read',
    external: 'read',
  });
  assert.deepEqual(locodeToolEffects(LOCODE_ARTIFACT_STAGE_TOOL_NAME), {
    workspace: 'read',
    external: 'write',
  });
  assert.deepEqual(locodeToolEffects(LOCODE_FLOW_LAYOUT_TOOL_NAME), {
    workspace: 'none',
    external: 'none',
  });
});

test('published metadata is immutable and contains no execution callbacks or duplicate schemas', () => {
  const metadata = getLocodeCapabilityMetadata(LOCODE_ARTIFACT_PUBLISH_TOOL_NAME)!;
  assert.ok(Object.isFrozen(LOCODE_CAPABILITY_METADATA));
  assert.ok(Object.isFrozen(metadata));
  assert.ok(Object.isFrozen(metadata.effects));
  assert.equal(Object.hasOwn(metadata, 'inputSchema'), false);
  assert.equal(Object.hasOwn(metadata.effects, 'observationOnly'), false);
  assert.throws(() => Object.assign(metadata.effects, { external: 'read' }), TypeError);
  assert.equal(metadata.effects.external, 'write');
});

test('actual MCP discovery and embedded tool pool share identities/effects while retaining transport-specific paths', async () => {
  const service = {
    recordMcpHeartbeat: async () => undefined,
    recordMcpActivity: async (event: unknown) => event,
  } as never;
  const server = createLocodeMcpServer(service);
  const client = new Client({ name: 'capability-parity', version: '1.0.0' }, { capabilities: {} });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  try {
    const { tools } = await client.listTools();
    const embedded = createLocodeArtifactRuntimeTools(service);
    for (const entry of LOCODE_TOOL_NAME_REGISTRY) {
      const externalTool = tools.find((tool) => tool.name === entry.wireName)!;
      const embeddedTool = embedded.find((tool) => tool.name === entry.legacyName)!;
      assert.ok(externalTool);
      if ([LOCODE_SKILL_LIST_TOOL_NAME, LOCODE_SKILL_READ_TOOL_NAME].includes(entry.legacyName)) {
        assert.equal(embeddedTool, undefined); // The embedded host supplies its own Skill tools.
        continue;
      }
      assert.ok(embeddedTool, entry.legacyName);
      const metadata = getLocodeCapabilityMetadata(entry.wireName)!;
      assert.deepEqual(externalTool._meta?.['locode/capability'], metadata);
      assert.equal(embeddedTool.effects?.external, metadata.effects.external);
      assert.equal(embeddedTool.effects?.workspace, metadata.effects.workspace);
    }
    const externalStage = tools.find(
      (t) =>
        t.name ===
        LOCODE_TOOL_NAME_REGISTRY.find((e) => e.legacyName === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!
          .wireName,
    )!;
    const embeddedStage = embedded.find((t) => t.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!;
    assert.ok(externalStage.inputSchema.properties?.artifacts);
    assert.ok(embeddedStage.inputSchema.properties?.paths);
    const publication = embedded.find((t) => t.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME)!;
    assert.equal(
      publication.effects?.observationOnly?.({ fileId: 'flow1', fileType: 'flow' }),
      true,
    );
    assert.equal(
      publication.effects?.observationOnly?.({
        fileId: 'flow1',
        fileType: 'flow',
        confirmPublish: true,
      }),
      false,
    );
  } finally {
    await client.close();
    await server.close();
  }
});
