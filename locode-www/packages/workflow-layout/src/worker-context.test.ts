import { expect, it } from 'vitest';

it('loads ELK inside an existing Worker without replacing its message handler', async () => {
  const onmessage = () => undefined;
  const workerScope = { onmessage, postMessage: () => undefined };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'self', { configurable: true, value: workerScope });
  try {
    const { layoutWorkflow } = await import('./index');
    const input = {
      nodes: [
        { id: 'start', type: 'start', x: 0, y: 0 },
        { id: 'end', type: 'end', x: 0, y: 0 },
      ],
      edges: [{ id: 'edge', startNodeId: 'start', endNodeId: 'end' }],
    };
    const result = await layoutWorkflow(input, { operation: 'rearrange' });
    expect(result.quality.nodeOverlaps + result.quality.edgeNodeHits).toBe(0);
    expect(workerScope.onmessage).toBe(onmessage);
    expect(Object.getOwnPropertyDescriptor(globalThis, 'document')).toBeUndefined();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'self', previous);
    else Reflect.deleteProperty(globalThis, 'self');
  }
});
