import { describe, expect, it } from 'vitest';
import type { FSNodeMetadata, WorkspaceOutboxRecord } from '@shenbi/editor-core';
import {
  equivalentGatewayDocuments,
  equivalentJson,
  planEquivalentCopies,
  type EquivalentCopyInput,
} from './workspace-sync-equivalence';

const dir = (id: string, name: string): FSNodeMetadata => ({
  id,
  type: 'directory',
  name,
  parentId: null,
  path: '/' + name,
  createdAt: 1,
  updatedAt: 1,
});
const file = (id: string, parentId: string): FSNodeMetadata => ({
  id,
  type: 'file',
  docType: 'requirement',
  name: id,
  remoteId: id,
  parentId,
  path: '/' + parentId + '/' + id + '.md',
  createdAt: 1,
  updatedAt: 1,
});
function fixture(): EquivalentCopyInput {
  return {
    local: [dir('local-dir', 'folder (本地冲突) (本地冲突)'), file('document', 'local-dir')],
    remote: [dir('remote-dir', 'folder'), file('document', 'remote-dir')],
    states: [{ fileId: 'document', status: 'conflict', localRevision: 2, updatedAt: 1 }],
    records: [],
    conflicts: [
      {
        id: 'metadata-path:old',
        projectId: 'p',
        fileId: 'local-dir',
        remoteFileId: 'remote-dir',
        operationId: 'snapshot:2',
        reason: 'collision',
        createdAt: 1,
      },
    ],
    equalContents: new Map([['document', { local: 'same', remote: 'same' }]]),
  };
}
describe('equivalent-copy reconciliation plan', () => {
  it('coalesces directory identities with matching descendants and retains their bodies', () => {
    const plan = planEquivalentCopies(fixture());
    expect([...plan.eligible].sort()).toEqual(['document', 'local-dir']);
    expect(plan.aliases.get('local-dir')).toBe('remote-dir');
  });
  it('recognizes legacy renamed parents only from consistent child identities', () => {
    const input = fixture();
    input.conflicts = [];
    expect(planEquivalentCopies(input).aliases.get('local-dir')).toBe('remote-dir');
    input.local.push(file('local-only-child', 'local-dir'));
    expect(planEquivalentCopies(input).eligible.size).toBe(0);
  });
  it('preserves the entire directory when a child differs or has no verified readback', () => {
    const input = fixture();
    input.equalContents.clear();
    expect(planEquivalentCopies(input).eligible.size).toBe(0);
  });
  it('does not discard another member of a multi-file queued operation', () => {
    const input = fixture();
    input.records.push({
      id: 'batch',
      aggregateIds: ['document', 'other'],
      state: 'pending',
      attempts: 0,
      payload: {
        operations: [
          { kind: 'upsert', nodeId: 'document' },
          { kind: 'upsert', nodeId: 'other' },
        ],
      },
    } as WorkspaceOutboxRecord);
    expect(planEquivalentCopies(input).eligible.size).toBe(0);
  });
  it('preserves publication/deletion intent and uncertain requests', () => {
    for (const variant of [{ kind: 'delete' }, { kind: 'upsert', publish: true }]) {
      const input = fixture();
      input.records.push({
        aggregateIds: ['document'],
        state: 'pending',
        attempts: 0,
        payload: { operations: [variant] },
      } as WorkspaceOutboxRecord);
      expect(planEquivalentCopies(input).eligible.size).toBe(0);
    }
  });
  it('does not treat array order or absent fields as equivalent content', () => {
    expect(equivalentJson({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(equivalentJson({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(equivalentJson({ a: false }, {})).toBe(false);
  });
  it('normalizes only legacy duplicates of canonical API identity and transaction policy', () => {
    const local = {
      type: 'api-gateway',
      name: 'API',
      meta: { transactionErrorPolicy: 'rollbackOnError' },
      extProps: { custom: true },
      nodes: [],
    };
    const remote = {
      ...local,
      extProps: {
        ...local.extProps,
        type: local.type,
        name: local.name,
        transactionErrorPolicy: 'rollbackOnError',
      },
    };
    expect(equivalentGatewayDocuments(local, remote)).toBe(true);
    expect(
      equivalentGatewayDocuments(local, {
        ...remote,
        extProps: { ...remote.extProps, custom: false },
      }),
    ).toBe(false);
    expect(
      equivalentGatewayDocuments(local, {
        ...remote,
        extProps: { ...remote.extProps, transactionErrorPolicy: 'commitPartial' },
      }),
    ).toBe(false);
    expect(equivalentGatewayDocuments(local, { ...remote, nodes: [{ id: 'new-node' }] })).toBe(
      false,
    );
  });
  it('preserves a local metadata change even when the file body matches', () => {
    const input = fixture();
    input.local[0]!.sortOrder = 10;
    expect(planEquivalentCopies(input).eligible.size).toBe(0);
  });
  it('accepts a server sort value when the local upsert omits sorting, but preserves explicit reorders', () => {
    const input = fixture();
    input.remote[1]!.sortOrder = 500;
    expect(planEquivalentCopies(input).eligible.has('document')).toBe(true);
    input.local[1]!.sortOrder = 0;
    expect(planEquivalentCopies(input).eligible.size).toBe(0);
  });
});
