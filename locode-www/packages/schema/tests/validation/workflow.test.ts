import { describe, expect, it } from 'vitest';
import { validateWorkflow } from '../../validation/workflow';

const node = (
  id: string,
  type = 'auto',
  properties: Record<string, unknown> = { optType: 'N' },
) => ({ id, type, properties });
const edge = (
  id: string,
  startNodeId: string,
  endNodeId: string,
  properties: Record<string, unknown> = {},
) => ({ id, startNodeId, endNodeId, properties });
const flow = (
  nodes = [node('start', 'start'), node('end', 'end')],
  edges = [edge('next', 'start', 'end')],
  groups: unknown[] = [],
) => ({ type: 'workflow-flow', attrs: { moduleId: 'test-module' }, nodes, edges, groups });

describe('workflow definition reminders', () => {
  it('reports an omitted workflow owner at its actual field', () => {
    expect(
      validateWorkflow({ ...flow(), attrs: {} }).find(
        (issue) => issue.target.path === '/attrs/moduleId',
      ),
    ).toMatchObject({
      code: 'FLOW_REQUIRED_PROPERTY',
      level: 'error',
      messageKey: 'validation.workflow.required',
      target: { path: '/attrs/moduleId', fieldKey: 'moduleId' },
      params: { field: 'moduleId' },
    });
  });

  it('distinguishes native assignment categories from a fabricated role type', () => {
    const document = flow([
      node('start', 'start'),
      node('work', 'commonly', {
        optCode: 'page',
        optType: 'S',
        roleType: 'R',
        roleCode: 'unresolved-role',
      }),
      node('end', 'end'),
    ]);
    expect(
      validateWorkflow(document).filter((issue) => issue.code === 'FLOW_ROLE_TYPE'),
    ).toMatchObject([
      {
        level: 'error',
        target: { path: '/nodes/1/properties/roleType', nodeId: 'work', fieldKey: 'roleType' },
        params: { roleType: 'R' },
      },
    ]);
    for (const roleType of ['GW', 'XZ', 'BJ', 'RO', 'EN', 'SF', 'NO']) {
      document.nodes[1]!.properties = {
        optCode: 'page',
        optType: 'S',
        roleType,
        roleCode: 'resolved-category-code',
        powerExp: 'flowUser',
      };
      expect(validateWorkflow(document).some((issue) => issue.code === 'FLOW_ROLE_TYPE')).toBe(
        false,
      );
    }
  });

  it('returns a structure issue for a malformed document', () => {
    expect(validateWorkflow({})).toMatchObject([
      { code: 'FLOW_DOCUMENT_STRUCTURE', target: { path: '' } },
    ]);
  });

  it('preserves the connection reminder codes, messages and levels', () => {
    const issues = validateWorkflow(
      flow(
        [node('start', 'start'), node('work'), node('end', 'end')],
        [
          edge('enter', 'start', 'work'),
          edge('back', 'work', 'start'),
          edge('finish', 'work', 'end'),
          edge('after-end', 'end', 'work'),
        ],
      ),
    ).filter((issue) => ['FLOW_OUTGOING_LIMIT', 'FLOW_START_INCOMING'].includes(issue.code));
    expect(issues).toMatchObject([
      {
        code: 'FLOW_START_INCOMING',
        level: 'error',
        messageKey: 'validation.workflow.startIncoming',
        target: { path: '/nodes/0', nodeId: 'start' },
      },
      {
        code: 'FLOW_OUTGOING_LIMIT',
        level: 'error',
        messageKey: 'validation.workflow.outgoingLimit',
        target: { path: '/nodes/1', nodeId: 'work' },
      },
      {
        code: 'FLOW_OUTGOING_LIMIT',
        level: 'error',
        messageKey: 'validation.workflow.endOutgoing',
        target: { path: '/nodes/2', nodeId: 'end' },
      },
    ]);
  });

  it('keeps same-field errors on different edges independently addressable', () => {
    const issues = validateWorkflow(
      flow(undefined, [
        edge('one', 'start', 'end', { limitType: 'F' }),
        edge('two', 'start', 'end', { limitType: 'F' }),
      ]),
    ).filter((issue) => issue.target.fieldKey === 'timeLimit');
    expect(issues.map((issue) => issue.target)).toEqual([
      { path: '/edges/0/properties/timeLimit', edgeId: 'one', fieldKey: 'timeLimit' },
      { path: '/edges/1/properties/timeLimit', edgeId: 'two', fieldKey: 'timeLimit' },
    ]);
  });

  it('uses conditions for node, role, multi-instance and deadline requirements', () => {
    const document = flow([
      node('start', 'start'),
      node('end', 'end'),
      node('work', 'commonly', { optCode: 'page', optType: 'S', roleType: 'EN', limitType: 'F' }),
      node('multi', 'instance', { multiInstType: 'U', roleType: 'NO' }),
    ]);
    const fields = validateWorkflow(document)
      .filter((issue) => issue.code === 'FLOW_REQUIRED_PROPERTY')
      .map((issue) => issue.target.path);
    expect(fields).toEqual([
      '/nodes/2/properties/powerExp',
      '/nodes/2/properties/timeLimit',
      '/nodes/3/properties/unitExp',
    ]);
    expect(
      validateWorkflow(
        flow([
          node('start', 'start'),
          node('end', 'end'),
          node('work', 'commonly', { optCode: 'page', optType: 'S', roleType: 'NO' }),
        ]),
      ).filter((issue) => issue.code === 'FLOW_REQUIRED_PROPERTY'),
    ).toEqual([]);
  });

  it('reports isolated nodes and isolated cycles but preserves reachable loops and free branches', () => {
    const document = flow(
      [
        node('start', 'start'),
        node('route', 'youli'),
        node('loop', 'branch'),
        node('end', 'end'),
        node('isolated'),
        node('a'),
        node('b'),
      ],
      [
        edge('enter', 'start', 'route'),
        edge('loop', 'route', 'loop'),
        edge('back', 'loop', 'route', { transCondition: 'dynamic' }),
        edge('done', 'loop', 'end', { transCondition: 'else' }),
        edge('ab', 'a', 'b'),
        edge('ba', 'b', 'a'),
      ],
    );
    expect(
      validateWorkflow(document)
        .filter((issue) => issue.code === 'FLOW_NODE_UNREACHABLE')
        .map((issue) => issue.target.nodeId),
    ).toEqual(['isolated', 'a', 'b']);
    expect(validateWorkflow(document).some((issue) => issue.code === 'FLOW_OUTGOING_LIMIT')).toBe(
      false,
    );
  });

  it('does not infer unreachable nodes without a unique valid graph entry', () => {
    const document = flow(
      [node('first', 'start'), node('second', 'start'), node('end', 'end')],
      [],
    );
    expect(
      validateWorkflow(document).filter((issue) => issue.code === 'FLOW_START_COUNT'),
    ).toHaveLength(1);
    expect(validateWorkflow(document).some((issue) => issue.code === 'FLOW_NODE_UNREACHABLE')).toBe(
      false,
    );
    expect(
      validateWorkflow(flow(undefined, [edge('broken', 'missing', 'end')])).some(
        (issue) => issue.code === 'FLOW_NODE_UNREACHABLE',
      ),
    ).toBe(false);
  });

  it('expands valid group boundaries before reachability and flags bad mappings directly', () => {
    const document = flow(
      [node('start', 'start'), node('inside'), node('end', 'end')],
      [edge('into', 'start', 'group'), edge('out', 'group', 'end')],
      [{ id: 'group', entryNodeId: 'inside', exits: [{ id: 'exit', nodeId: 'inside' }] }],
    );
    expect(validateWorkflow(document)).toEqual([]);
    document.groups = [{ id: 'group', entryNodeId: '', exits: [] }];
    expect(validateWorkflow(document).some((issue) => issue.code === 'FLOW_GROUP_ENTRY')).toBe(
      true,
    );
    expect(validateWorkflow(document).some((issue) => issue.code === 'FLOW_NODE_UNREACHABLE')).toBe(
      false,
    );
  });

  it('preserves approval branch result checks in the sole shared implementation', () => {
    const document = flow(
      [
        node('start', 'start'),
        node('approval', 'commonly', {
          optCode: 'page',
          optType: 'S',
          roleType: 'NO',
          nodeCode: 'SIGN',
          optParam: JSON.stringify({ approve: { reject: 'route' } }),
        }),
        node('branch', 'branch'),
        node('end', 'end'),
      ],
      [
        edge('begin', 'start', 'approval'),
        edge('route', 'approval', 'branch'),
        edge('yes', 'branch', 'end', { transCondition: "_approveResult_OLD == 'agree'" }),
        edge('no', 'branch', 'end', { transCondition: 'else' }),
      ],
    );
    expect(
      validateWorkflow(document).find((issue) => issue.code === 'FLOW_APPROVAL_CODE'),
    ).toMatchObject({
      target: { path: '/edges/2/properties/transCondition', edgeId: 'yes' },
      params: { nodeCode: 'SIGN', actual: 'OLD' },
    });
  });
});
