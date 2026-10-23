import assert from 'node:assert/strict';
import test from 'node:test';
import type { VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { MemoryStageRepository } from '@local/claude-code-agent-locode-mcp/browser';
import { createLocodeBrowserArtifactService } from '../src/locodeBrowserArtifactService.js';

function fixture(groupFragment = false) {
  const model = {
    $schema: 'locode.business-ontology/v1',
    ontologyId: 'model',
    displayName: 'Model',
    scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'mod' },
    version: { number: 1, baseVersion: 0, state: 'draft' },
    objects: [{ id: 'record', displayName: 'Record' }],
    actions: [
      {
        id: 'recordAction',
        displayName: 'Record',
        kind: 'command',
        target: 'record',
        implementation: { kind: 'dde-api', optApiId: 'native-api', nodeId: 'recordNode' },
      },
    ],
  };
  const reads: string[] = [];
  let active = true;
  let onRead: (() => void) | undefined;
  const nodes = [
    {
      id: 'ontology-node',
      remoteId: 'native-model',
      remoteModuleId: 'mod',
      type: 'file',
      fileType: 'ontology',
      name: 'model.ontology.json',
      syncStatus: 'clean',
      localRevision: 1,
      remoteContentRevision: '1',
    },
    {
      id: 'api-node',
      remoteId: 'native-api',
      remoteModuleId: 'mod',
      type: 'file',
      fileType: 'api',
      name: 'api.api.json',
      syncStatus: 'clean',
      localRevision: 1,
      remoteContentRevision: '1',
    },
  ];
  if (groupFragment) {
    Object.assign(model, { groups: [{ id: 'group', label: 'Group' }] });
    nodes.push({
      ...nodes[0]!,
      id: 'group-node',
      remoteId: 'native-group',
      name: 'group.ontology.json',
    });
  }
  const vfs = {
    initialize: async (projectId: string) => assert.equal(projectId, 'project'),
    captureReadyProjectGeneration: async () => '7',
    getSnapshot: async () => ({
      projectId: 'project',
      version: 1,
      nodes: structuredClone(nodes),
      createdAt: 1,
    }),
    readFileVersioned: async (_projectId: string, nodeId: string) => {
      reads.push(nodeId);
      onRead?.();
      return {
        node: nodes.find((n) => n.id === nodeId),
        localRevision: 1,
        content:
          nodeId === 'ontology-node'
            ? structuredClone(model)
            : nodeId === 'group-node'
              ? { 'x-ontology-group': 'group', version: { number: 1 }, objects: [] }
              : { nodes: [{ id: 'recordNode' }] },
      };
    },
  } as unknown as VirtualFileSystemAdapter;
  let network = 0;
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: { origin: 'https://example.test', hostname: 'example.test' },
      fetch: async () => {
        network++;
        throw new Error('Cached ontology checks must not fetch');
      },
    },
  });
  const service = createLocodeBrowserArtifactService(
    { applicationId: 'app', moduleId: 'mod' },
    new MemoryStageRepository(),
    undefined,
    {
      signal: new AbortController().signal,
      assertActive() {
        if (!active) throw new Error('Retired workspace');
      },
    },
    { projectId: 'project', vfs },
  );
  return {
    service,
    reads,
    model,
    get network() {
      return network;
    },
    set onRead(value: () => void) {
      onRead = value;
    },
    retire() {
      active = false;
    },
    restore() {
      if (previous) Object.defineProperty(globalThis, 'window', previous);
      else Reflect.deleteProperty(globalThis, 'window');
    },
  };
}

test('Browser validation uses authorized VFS node identities and cached bodies without native requests', async () => {
  const f = fixture();
  try {
    const report = (await f.service.validateOntologyDraft('app', 'mod')) as {
      artifactCheck: string;
      diagnostics: unknown[];
    };
    assert.deepEqual(report.diagnostics, []);
    assert.equal(report.artifactCheck, 'not-requested');
    assert.deepEqual(f.reads, ['ontology-node']);
    const associated = (await f.service.detectOntologyDrift('app', 'mod')) as {
      diagnostics: unknown[];
    };
    assert.deepEqual(associated.diagnostics, []);
    assert.deepEqual(f.reads, ['ontology-node', 'ontology-node', 'api-node']);
    assert.equal(f.network, 0);
  } finally {
    f.restore();
  }
});

test('a retired Browser scope cannot finish an awaited VFS body read', async () => {
  const f = fixture();
  try {
    f.onRead = () => f.retire();
    await assert.rejects(f.service.validateOntologyDraft('app', 'mod'), /Retired workspace/);
    assert.equal(f.network, 0);
  } finally {
    f.restore();
  }
});

test('scope-less group fragments use existing native workspace module metadata', async () => {
  const f = fixture(true);
  try {
    const report = (await f.service.validateOntologyDraft('app', 'mod')) as {
      diagnostics: unknown[];
      draftRevisions: unknown;
      sources: unknown[];
    };
    assert.deepEqual(report.diagnostics, []);
    assert.deepEqual(report.draftRevisions, { '': 1, group: 1 });
    assert.equal(report.sources.length, 2);
    assert.equal(f.network, 0);
  } finally {
    f.restore();
  }
});

test('declared module identity cannot override the authoritative workspace module', async () => {
  const f = fixture();
  try {
    f.model.scope.moduleId = 'other';
    await assert.rejects(f.service.validateOntologyDraft('app', 'mod'), /native workspace module/);
  } finally {
    f.restore();
  }
});
