import { describe, expect, it } from 'vitest';
import {
  brokenSourceContainerPath,
  clearBrokenSources,
  confirmInferredElements,
  hasLifecycleTransition,
  hasProvenanceEntry,
  inferredKeyFromPath,
  removeLifecycleTransitions,
  transitionSelectorFromPath,
} from './model-edit';

describe('clearBrokenSources', () => {
  const model = {
    objects: [
      {
        id: 'order',
        key: { id: 'id', source: { kind: 'table', tableId: 'ghost' } },
        properties: [{ id: 'name', source: { kind: 'table', tableId: 'ghost' } }, { id: 'amount' }],
      },
    ],
    links: [{ id: 'l1', source: { kind: 'relation', relationId: 'gone' } }],
  };
  it('maps ONT-SEC-502 paths to their element container', () => {
    expect(brokenSourceContainerPath('$.objects[0].properties[0].source.tableId')).toBe(
      '$.objects[0].properties[0]',
    );
    expect(brokenSourceContainerPath('$.links[0].source.relationId')).toBe('$.links[0]');
    expect(brokenSourceContainerPath('$.objects[0].key.source.tableId')).toBe('$.objects[0].key');
    expect(brokenSourceContainerPath('$.actions[0].implementation.optApiId')).toBeUndefined();
    expect(brokenSourceContainerPath('$.objects[0].id')).toBeUndefined();
  });
  it('removes the whole source object without mutating the input', () => {
    const { model: next, removed } = clearBrokenSources(model as never, [
      '$.objects[0].key',
      '$.objects[0].properties[0]',
      '$.links[0]',
    ]);
    expect(removed).toBe(3);
    expect((next.objects as Record<string, unknown>[])[0]).toMatchObject({
      key: { id: 'id' },
      properties: [{ id: 'name' }, { id: 'amount' }],
    });
    expect((next.links as Record<string, unknown>[])[0]).toEqual({ id: 'l1' });
    expect(model.objects[0].key).toMatchObject({ source: { tableId: 'ghost' } });
    expect(model.objects[0].properties?.[0]).toMatchObject({ source: { tableId: 'ghost' } });
  });
  it('skips containers that carry no source object', () => {
    const { removed } = clearBrokenSources(model as never, [
      '$.objects[0].properties[1]',
      '$.objects[9]',
    ]);
    expect(removed).toBe(0);
  });
});

describe('lifecycle transition batch removal', () => {
  const lifecycleModel = {
    lifecycles: [
      {
        id: 'transferLifecycle',
        object: 'order',
        initial: 'draft',
        states: ['draft', 'done'],
        transitions: [
          { id: 'transferStart', from: 'draft', to: 'done', action: 'ghostAction' },
          { id: 'transferCancel', from: 'done', to: 'draft', action: 'otherObjectAction' },
          { id: 'transferClose', from: 'done', to: 'draft', action: 'closeAction' },
        ],
      },
    ],
  };
  it('maps both diagnostic path shapes to transition selectors', () => {
    expect(
      transitionSelectorFromPath('lifecycles.transferLifecycle.transitions.transferCancel.action'),
    ).toEqual({
      lifecycleId: 'transferLifecycle',
      transitionId: 'transferCancel',
    });
    expect(
      transitionSelectorFromPath('lifecycles.transferLifecycle.transitions[1].action'),
    ).toEqual({
      lifecycleId: 'transferLifecycle',
      transitionIndex: 1,
    });
    expect(transitionSelectorFromPath('lifecycles.transferLifecycle.object')).toBeUndefined();
    expect(
      transitionSelectorFromPath('lifecycles.transferLifecycle.transitions[1].to'),
    ).toBeUndefined();
  });
  it('splices transitions by id and by index without mutating the input', () => {
    const { model: next, removed } = removeLifecycleTransitions(lifecycleModel as never, [
      { lifecycleId: 'transferLifecycle', transitionId: 'transferCancel' },
      { lifecycleId: 'transferLifecycle', transitionIndex: 0 },
    ]);
    expect(removed).toBe(2);
    const transitions = (next.lifecycles as Record<string, unknown>[])[0]!.transitions as Record<
      string,
      unknown
    >[];
    expect(transitions.map((entry) => entry.id)).toEqual(['transferClose']);
    expect((lifecycleModel.lifecycles[0]!.transitions as Record<string, unknown>[]).length).toBe(3);
  });
  it('never guesses ambiguous or missing lifecycles and keeps arrays dense', () => {
    const ambiguous = {
      lifecycles: [lifecycleModel.lifecycles[0], lifecycleModel.lifecycles[0]],
    };
    expect(
      removeLifecycleTransitions(ambiguous as never, [
        { lifecycleId: 'transferLifecycle', transitionId: 'transferCancel' },
      ]).removed,
    ).toBe(0);
    expect(
      removeLifecycleTransitions(lifecycleModel as never, [
        { lifecycleId: 'unknown', transitionId: 'transferCancel' },
        { lifecycleId: 'transferLifecycle', transitionId: 'missing' },
        { lifecycleId: 'transferLifecycle', transitionIndex: 9 },
      ]).removed,
    ).toBe(0);
    expect(
      hasLifecycleTransition(lifecycleModel as never, {
        lifecycleId: 'transferLifecycle',
        transitionId: 'transferCancel',
      }),
    ).toBe(true);
    expect(
      hasLifecycleTransition(lifecycleModel as never, {
        lifecycleId: 'transferLifecycle',
        transitionId: 'missing',
      }),
    ).toBe(false);
  });
});

describe('inferred element confirmation', () => {
  const provenanceModel = {
    provenance: {
      objects: { order: { status: 'inferred' }, archived: { status: 'user-confirmed' } },
      properties: {
        amount: { status: 'inferred' },
        'outboundLine.lineId': { status: 'inferred' },
      },
    },
  };
  it('maps ONT-SEM-103 and ONT-SCH-101 path shapes and probes provenance ownership', () => {
    expect(inferredKeyFromPath('objects.order')).toEqual({ category: 'objects', id: 'order' });
    expect(inferredKeyFromPath('properties.amount')).toEqual({
      category: 'properties',
      id: 'amount',
    });
    // Property provenance keys are compound `objectId.propertyId` — the
    // resulting diagnostic path is three segments.
    expect(inferredKeyFromPath('properties.outboundLine.lineId')).toEqual({
      category: 'properties',
      id: 'outboundLine.lineId',
    });
    // ONT-SCH-101 invalid-status errors use root-qualified provenance paths.
    expect(inferredKeyFromPath('$.provenance.objects.outboundLine.status')).toEqual({
      category: 'objects',
      id: 'outboundLine',
    });
    expect(inferredKeyFromPath('$.provenance.properties.outboundRequest.requestNo.status')).toEqual(
      { category: 'properties', id: 'outboundRequest.requestNo' },
    );
    expect(inferredKeyFromPath('$.provenance.lifecycles.orderLifecycle')).toEqual({
      category: 'lifecycles',
      id: 'orderLifecycle',
    });
    expect(inferredKeyFromPath('$.provenance.policies.order')).toBeUndefined();
    expect(inferredKeyFromPath('policies.order')).toBeUndefined();
    expect(hasProvenanceEntry(provenanceModel as never, { category: 'objects', id: 'order' })).toBe(
      true,
    );
    expect(
      hasProvenanceEntry(provenanceModel as never, {
        category: 'properties',
        id: 'outboundLine.lineId',
      }),
    ).toBe(true);
    expect(hasProvenanceEntry(provenanceModel as never, { category: 'links', id: 'order' })).toBe(
      false,
    );
  });
  it('marks entries verified with a timestamp and no invented verifier', () => {
    const { model: next, confirmed } = confirmInferredElements(provenanceModel as never, [
      { category: 'objects', id: 'order' },
      { category: 'properties', id: 'amount' },
      { category: 'objects', id: 'missing' },
    ]);
    expect(confirmed).toBe(2);
    const provenance = (next as unknown as { provenance: Record<string, Record<string, unknown>> })
      .provenance;
    expect(provenance.objects.order).toMatchObject({ status: 'verified' });
    expect(provenance.objects.order).toHaveProperty('verifiedAt');
    expect(provenance.objects.order).not.toHaveProperty('verifiedBy');
    expect(provenance.properties.amount).toMatchObject({ status: 'verified' });
    expect(provenance.objects.order).not.toBe(provenanceModel.provenance.objects.order);
  });
  it('heals legacy user-confirmed values, which the schema enum rejects', () => {
    const { model: next, confirmed } = confirmInferredElements(provenanceModel as never, [
      { category: 'objects', id: 'archived' },
    ]);
    expect(confirmed).toBe(1);
    const provenance = (next as unknown as { provenance: Record<string, Record<string, unknown>> })
      .provenance;
    expect(provenance.objects.archived).toMatchObject({ status: 'verified' });
  });
  it('creates the provenance section only when something was confirmed', () => {
    const { model: next, confirmed } = confirmInferredElements({} as never, [
      { category: 'objects', id: 'order' },
    ]);
    expect(confirmed).toBe(0);
    expect(next).not.toHaveProperty('provenance');
  });
});
