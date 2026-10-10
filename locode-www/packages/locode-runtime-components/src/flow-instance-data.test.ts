import { describe, expect, it } from 'vitest';
import { readFlowInstanceSnapshot } from './flow-instance-data';

describe('instance snapshot transport', () => {
  const snapshot = {
    flowInstId: 'instance-1',
    flowCode: '001834',
    flow: {
      nodeList: [{ id: 'start', x: 80, y: 20 }],
      transList: [{ id: 'edge', points: '1,2;3,4' }],
    },
    viewFlowInst: {
      nodes: [{ id: 'start', instcount: 3 }],
      steps: [{ id: 'edge', inststate: '1' }],
    },
    nodeRecords: [{ nodeInstId: 'run-1', nodeId: 'start', nodeState: 'C' }],
  };

  it('preserves bound-version geometry and runtime evidence without rewriting either', () => {
    const result = readFlowInstanceSnapshot(snapshot).data!;
    expect(result).toEqual(snapshot);
    expect(result.flow).toBe(snapshot.flow);
    expect(result.viewFlowInst).toBe(snapshot.viewFlowInst);
    expect(result.nodeRecords).toBe(snapshot.nodeRecords);
  });

  it('accepts gateway envelopes and serialized definitions', () => {
    expect(readFlowInstanceSnapshot(JSON.stringify({ data: { data: snapshot } })).data).toEqual(
      snapshot,
    );
    expect(
      readFlowInstanceSnapshot({ ...snapshot, flow: JSON.stringify(snapshot.flow) }).data,
    ).toEqual(snapshot);
    expect(
      readFlowInstanceSnapshot({ flowJsonDesc: JSON.stringify(snapshot.flow) }).data?.flow,
    ).toEqual(snapshot.flow);
  });

  it('distinguishes empty input from malformed snapshots and host errors', () => {
    expect(readFlowInstanceSnapshot(undefined)).toEqual({});
    expect(readFlowInstanceSnapshot('{broken').error).toBeTruthy();
    expect(readFlowInstanceSnapshot({ flow: [] }).error).toBeTruthy();
    expect(readFlowInstanceSnapshot({ error: 'Request denied' })).toEqual({
      error: 'Request denied',
    });
  });
});
