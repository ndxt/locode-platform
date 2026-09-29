import { describe, expect, it } from 'vitest';
import { diagnosticTarget, diagnosticAttribution } from './diagnostic-target';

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
