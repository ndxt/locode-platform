import { describe, expect, it } from 'vitest';
import { diagnosticTarget, diagnosticAttribution, diagnosticEditState } from './diagnostic-target';

describe('diagnostic targets', () => {
  const order = { id: 'order', properties: [{ id: 'quantity' }, { id: 'name' }] };
  const merged = { objects: [{ id: 'external' }, order], links: [{ id: 'items' }] };
  const local = {
    objects: [{ ...order, properties: [...order.properties].reverse() }],
    links: [{ id: 'items' }],
  };
  it('maps merged indexes through semantic IDs, including reordered local properties', () => {
    expect(diagnosticTarget('$.objects[1].properties[0].source.tableId', merged, local)).toBe(
      'objects:0:properties:1',
    );
    expect(diagnosticTarget('$.links[0].source.relationId', merged, local)).toBe('links:0');
    expect(diagnosticTarget('objects[1].properties[0].scale', merged, local)).toBe(
      'objects:0:properties:1',
    );
    expect(diagnosticTarget('objects.order.properties.quantity.scale', merged, local)).toBe(
      'objects:0:properties:1',
    );
    expect(diagnosticTarget('links.items.to', merged, local)).toBe('links:0');
  });
  it('does not navigate to another group or unsupported rule', () => {
    expect(diagnosticTarget('objects[0].name', merged, local)).toBeUndefined();
    expect(diagnosticTarget('actions[0].rule', merged, local)).toBeUndefined();
  });
  it('reveals lifecycle diagnostics through the owning object', () => {
    const orderObject = { id: 'order' };
    const lifecycle = { id: 'transferLifecycle', object: 'order' };
    const lifecycleMerged = {
      objects: [{ id: 'external' }, orderObject],
      lifecycles: [lifecycle],
    };
    const lifecycleLocal = { objects: [orderObject], lifecycles: [lifecycle] };
    // ONT-REF-202 semantic path and ONT-SEM-107 index path both land on the owner.
    expect(
      diagnosticTarget(
        'lifecycles.transferLifecycle.transitions.transferCancel.action',
        lifecycleMerged,
        lifecycleLocal,
      ),
    ).toBe('objects:0');
    expect(
      diagnosticTarget(
        'lifecycles.transferLifecycle.transitions[1].action',
        lifecycleMerged,
        lifecycleLocal,
      ),
    ).toBe('objects:0');
    expect(diagnosticTarget('lifecycles[0].object', lifecycleMerged, lifecycleLocal)).toBe(
      'objects:0',
    );
    // Dangling owner or cross-file lifecycle falls back to the JSON view target.
    expect(
      diagnosticTarget('lifecycles.transferLifecycle.object', lifecycleMerged, {
        objects: [],
        lifecycles: [lifecycle],
      }),
    ).toBe('lifecycles:0');
    expect(
      diagnosticTarget('lifecycles.transferLifecycle.object', lifecycleMerged, {
        objects: [orderObject],
        lifecycles: [],
      }),
    ).toBeUndefined();
  });
  it('resolves provenance paths (ONT-SCH-101 / ONT-SEM-103) to the element itself', () => {
    expect(diagnosticTarget('$.provenance.objects.order.status', merged, local)).toBe('objects:0');
    // A non-compound property key carries no object qualifier and cannot be
    // located (real provenance keys are always `object.property`).
    expect(diagnosticTarget('provenance.properties.quantity', merged, local)).toBeUndefined();
    // Compound `object.property` provenance keys, bare (SEM-103) and
    // root-qualified (SCH-101) forms.
    expect(diagnosticTarget('properties.order.quantity', merged, local)).toBe(
      'objects:0:properties:1',
    );
    expect(diagnosticTarget('$.provenance.properties.order.quantity.status', merged, local)).toBe(
      'objects:0:properties:1',
    );
    expect(diagnosticAttribution('properties.order.quantity', merged, local)).toContain('当前文件');
    expect(diagnosticTarget('properties.order.missing', merged, local)).toBeUndefined();
    expect(diagnosticTarget('$.provenance.links.items.status', merged, local)).toBe('links:0');
    // Elements that live only in the merged draft stay unresolvable locally.
    expect(diagnosticTarget('$.provenance.objects.external.status', merged, local)).toBeUndefined();
    // Lifecycle provenance reuses the owner-object reveal.
    const orderObject = { id: 'order' };
    const lifecycle = { id: 'transferLifecycle', object: 'order' };
    expect(
      diagnosticTarget(
        '$.provenance.lifecycles.transferLifecycle.status',
        { objects: [orderObject], lifecycles: [lifecycle] },
        { objects: [orderObject], lifecycles: [lifecycle] },
      ),
    ).toBe('objects:0');
    // The attribution line follows the same resolution.
    expect(diagnosticAttribution('$.provenance.objects.order.status', merged, local)).toContain(
      '当前文件',
    );
    expect(diagnosticAttribution('$.provenance.objects.external.status', merged, local)).toContain(
      '非当前文件',
    );
  });
  it('rejects ambiguous dotted IDs, duplicate IDs and malformed arrays', () => {
    expect(
      diagnosticTarget(
        'objects.order.line.name',
        { objects: [order, { id: 'order.line' }] },
        local,
      ),
    ).toBeUndefined();
    expect(
      diagnosticTarget('objects[1].name', merged, { objects: [order, order] }),
    ).toBeUndefined();
    expect(diagnosticTarget('objects[1].name', { objects: [null, order] }, local)).toBeUndefined();
    expect(
      diagnosticTarget('objects[1].properties[0]', merged, {
        objects: [{ ...order, properties: [] }],
      }),
    ).toBeUndefined();
  });
});

it('labels a cross-file diagnostic with the declared group and resolves existing rules', () => {
  const merged = {
    groups: [{ id: 'sales', displayName: '销售' }],
    objects: [{ id: 'order', group: 'sales' }],
    actions: [{ id: 'submit', group: 'sales' }],
  };
  expect(diagnosticAttribution('objects[0].id', merged, { objects: [] })).toContain(
    '分组：销售 (sales)',
  );
  expect(diagnosticTarget('actions[0].preconditions[0]', merged, merged)).toBe('actions:0');
});

describe('diagnosticEditState', () => {
  const merged = { objects: [{ id: 'order' }, { id: 'asset' }], actions: [{ id: 'submit' }] };
  it('annotates element edits, removals and untouched entries', () => {
    const baseline = { objects: [{ id: 'order' }, { id: 'asset' }] };
    expect(diagnosticEditState('objects.order', merged, baseline, baseline)).toBe('same');
    expect(
      diagnosticEditState('objects.order', merged, baseline, {
        objects: [{ id: 'order', displayName: '订单' }, { id: 'asset' }],
      }),
    ).toBe('changed');
    expect(
      diagnosticEditState('objects.asset', merged, baseline, { objects: [{ id: 'order' }] }),
    ).toBe('removed');
    // Id resolution follows the element, not the array index.
    expect(
      diagnosticEditState('objects.order', merged, baseline, {
        objects: [{ id: 'asset' }, { id: 'order' }],
      }),
    ).toBe('same');
  });
  it('compares provenance entries, not the element bodies they annotate', () => {
    const baseline = {
      objects: [{ id: 'order' }],
      provenance: { objects: { order: { status: 'inferred' } } },
    };
    expect(
      diagnosticEditState('$.provenance.objects.order.status', merged, baseline, {
        ...baseline,
        provenance: { objects: { order: { status: 'verified' } } },
      }),
    ).toBe('changed');
    expect(
      diagnosticEditState('provenance.objects.order', merged, baseline, {
        objects: [{ id: 'order', displayName: '订单' }],
        provenance: { objects: { order: { status: 'inferred' } } },
      }),
    ).toBe('same');
    expect(
      diagnosticEditState('provenance.objects.order.status', merged, baseline, {
        objects: [{ id: 'order' }],
      }),
    ).toBe('removed');
  });
  it('leaves cross-file and unresolvable entries unannotated', () => {
    const baseline = { objects: [{ id: 'order' }] };
    // The diagnostic lives in the merged draft but not in this file at check time.
    expect(diagnosticEditState('objects.asset', merged, baseline, baseline)).toBe('external');
    expect(diagnosticEditState('unknown.what', merged, baseline, baseline)).toBe('external');
  });
});
