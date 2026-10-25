import { describe, expect, it } from 'vitest';
import { validateGateway, validateGatewayConnection } from './gateway';
import { getGatewayContractByKind } from '../contracts/gateway';
import { normalizeGatewayApiId } from '../types/gateway-api-identity';

function node(
  id: string,
  kind = 'script',
  config: Record<string, unknown> = { scriptText: 'run' },
) {
  return { id, kind, label: id, position: { x: 0, y: 0 }, config };
}

function edge(
  id: string,
  source: string,
  target: string,
  sourceHandle = 'output',
  targetHandle = 'input',
) {
  return { id, source, target, sourceHandle, targetHandle };
}

function document() {
  return {
    id: 'api',
    name: 'API',
    type: 'api-gateway',
    meta: { taskType: 'G', routeUrl: '/test', requestBodyType: 'obj' },
    nodes: [node('start', 'start', {}), node('script'), node('end', 'end', {})],
    edges: [
      edge('a', 'start', 'script', 'request'),
      edge('b', 'script', 'end', 'output', 'result'),
    ],
  };
}

describe('validateGateway', () => {
  it('allows mutually exclusive branches to share a downstream input', () => {
    const input = {
      ...document(),
      nodes: [
        node('start', 'start', {}),
        node('choice', 'branch', {
          conditions: [{ id: 'selected', expression: '=true' }],
        }),
        node('selected'),
        node('otherwise'),
        node('end', 'end', { resultType: 'state' }),
      ],
      edges: [
        edge('enter', 'start', 'choice', 'request', 'condition'),
        edge('yes', 'choice', 'selected', 'selected', 'input'),
        edge('no', 'choice', 'otherwise', 'else', 'input'),
        edge('yes-end', 'selected', 'end', 'output', 'result'),
        edge('no-end', 'otherwise', 'end', 'output', 'result'),
      ],
    };
    expect(validateGateway(input)).toEqual([]);
  });

  it('reports a repeated connection rather than rejecting distinct incoming paths', () => {
    const input = document();
    input.edges.push({ ...input.edges[0]!, id: 'duplicate-connection' });
    expect(validateGateway(input)).toContainEqual(
      expect.objectContaining({
        code: 'gateway.edgeDuplicate',
        target: expect.objectContaining({ edgeId: 'duplicate-connection' }),
      }),
    );
  });

  it('reports actual and available port names for repairing a connection', () => {
    const nodes = [node('start', 'start', {}), node('end', 'end', {})];
    const issues = validateGatewayConnection(
      nodes,
      [],
      edge('wrong', 'start', 'end', 'out', 'in'),
      '/edges/0',
    );
    expect(issues).toMatchObject([
      {
        code: 'gateway.edgePortMissing',
        params: { field: 'sourceHandle', actualPort: 'out', availablePorts: 'request' },
        target: { path: '/edges/0/sourceHandle', nodeId: 'start' },
      },
      {
        code: 'gateway.edgePortMissing',
        params: { field: 'targetHandle', actualPort: 'in', availablePorts: 'result' },
        target: { path: '/edges/0/targetHandle', nodeId: 'end' },
      },
    ]);
  });

  it('uses the current branch conditions when reporting available ports', () => {
    const nodes = [
      node('branch', 'branch', { conditions: [{ id: 'approved', name: 'Approved' }] }),
      node('end', 'end', {}),
    ];
    expect(
      validateGatewayConnection(
        nodes,
        [],
        edge('wrong', 'branch', 'end', 'out', 'result'),
        '/edges/0',
      ),
    ).toMatchObject([
      {
        code: 'gateway.edgePortMissing',
        params: { actualPort: 'out', availablePorts: 'approved, else' },
      },
    ]);
    expect(
      validateGatewayConnection(
        [
          { ...nodes[0], config: { conditions: [{ id: 'approved' }], elseBranch: false } },
          nodes[1],
        ],
        [],
        edge('wrong', 'branch', 'end', 'out', 'result'),
        '/edges/0',
      ),
    ).toMatchObject([{ code: 'gateway.edgePortMissing', params: { availablePorts: 'approved' } }]);
  });

  it('accepts the actual submit array at the declared submodule execution input', () => {
    const inputPort = getGatewayContractByKind('call-module')?.ports.inputs?.[0]?.id;
    expect(inputPort).toBeTruthy();
    expect(
      validateGatewayConnection(
        [
          node('submit', 'submit-flow', {}),
          node('sync', 'call-module', { optApiId: 'shared-sync' }),
        ],
        [],
        edge('submit-sync', 'submit', 'sync', 'nextNodeInstIds', inputPort),
      ),
    ).toEqual([]);
  });

  it.each(['create-flow', 'submit-flow'])(
    'calls one shared submodule after %s using configured parameters',
    (kind) => {
      const requestParams = {
        flowInstId: { __type__: 'variable', value: '__request_body.flowInstId' },
        mode: 'full',
      };
      const input = {
        ...document(),
        nodes: [
          node('start', 'start', {}),
          node(
            'operation',
            kind,
            kind === 'create-flow'
              ? { flowCode: 'flow', flowOptId: '=__request_body.id', userCode: 'actor' }
              : { nodeInstId: '=__request_body.nodeInstId', userCode: 'actor' },
          ),
          node('sync', 'call-module', { optApiId: 'shared-sync', requestParams }),
          node('end', 'end', { resultType: 'state' }),
        ],
        edges: [
          edge('start-operation', 'start', 'operation', 'request', 'input'),
          edge(
            'operation-sync',
            'operation',
            'sync',
            kind === 'create-flow' ? 'instance' : 'nextNodeInstIds',
            'input',
          ),
          edge('sync-end', 'sync', 'end', 'result', 'result'),
        ],
      };
      expect(validateGateway(input)).toEqual([]);
      expect(input.nodes[2]?.config.requestParams).toEqual(requestParams);
    },
  );

  it.each(['create-submit', 'start-submit', 'create-view'])(
    'accepts the minimal %s execution chain with explicit configured identities',
    (kind) => {
      const input = {
        ...document(),
        nodes: [
          node('start', 'start', {}),
          ...(kind === 'start-submit'
            ? []
            : [
                node('create', 'create-flow', {
                  flowCode: 'flow',
                  flowOptId: '=__request_body.id',
                  userCode: 'actor',
                }),
              ]),
          kind === 'create-view'
            ? node('operation', 'view-flow', {
                flowInstId: '=create.flowInstId',
                viewType: 'nodeList',
              })
            : node('operation', 'submit-flow', {
                nodeInstId: '=__request_body.nodeInstId',
                userCode: 'actor',
                approvalResult: 'agree',
              }),
          node('end', 'end', { resultType: 'state' }),
        ],
        edges: [
          ...(kind === 'start-submit'
            ? [edge('start-operation', 'start', 'operation', 'request', 'input')]
            : [
                edge('start-create', 'start', 'create', 'request', 'input'),
                edge('create-operation', 'create', 'operation', 'instance', 'input'),
              ]),
          edge(
            'operation-end',
            'operation',
            'end',
            kind === 'create-view' ? 'view' : 'nextNodeInstIds',
            'result',
          ),
        ],
      };
      expect(validateGateway(input)).toEqual([]);
    },
  );

  it.each([
    ['create-flow', 'params', 'input'],
    ['create-flow', 'flowId', 'output'],
    ['submit-flow', 'flowId', 'input'],
    ['submit-flow', 'result', 'output'],
    ['view-flow', 'flowId', 'input'],
    ['flow-query', 'params', 'input'],
    ['call-module', 'params', 'input'],
  ])('does not retain the obsolete %s %s %s port', (kind, handle, direction) => {
    const nodes = [node('start', 'start', {}), node('operation', kind, {}), node('end', 'end', {})];
    const connection =
      direction === 'input'
        ? edge('old-port', 'start', 'operation', 'request', handle)
        : edge('old-port', 'operation', 'end', handle, 'result');
    expect(validateGatewayConnection(nodes, [], connection)).toContainEqual(
      expect.objectContaining({ code: 'gateway.edgePortMissing' }),
    );
  });

  it('reports an API storage identity longer than the native 32-character limit', () => {
    const input = { ...document(), id: 'R05_mini_g4_1025_full_paged_merge' };
    expect(input.id).toHaveLength(33);
    expect(validateGateway(input)).toContainEqual(
      expect.objectContaining({
        code: 'gateway.apiIdInvalid',
        level: 'error',
        target: { path: '/id', fieldKey: 'id' },
      }),
    );
    expect(
      validateGateway({ ...input, id: 'a'.repeat(32) }).some(
        (item) => item.code === 'gateway.apiIdInvalid',
      ),
    ).toBe(false);
  });

  it.each([
    'short',
    'a'.repeat(22),
    'a'.repeat(32),
    `  ${'a'.repeat(32)}  `,
    '  padded  ',
    '',
    '   ',
  ])('normalizes supplied API identity %j without imposing a generation format', (id) => {
    expect(normalizeGatewayApiId(id)).toBe(id.trim());
    const source = { ...document(), id };
    expect(validateGateway(source).some((issue) => issue.target?.path === '/id')).toBe(false);
    expect(source.id).toBe(id);
  });

  it.each(['a'.repeat(33), 12, null])(
    'rejects only unsupported API identity type or capacity: %j',
    (id) => {
      expect(() => normalizeGatewayApiId(id)).toThrow();
      expect(validateGateway({ ...document(), id })).toContainEqual(
        expect.objectContaining({ code: 'gateway.apiIdInvalid' }),
      );
    },
  );

  it('keeps a valid document unchanged and emits no issues', () => {
    const input = document();
    const original = JSON.stringify(input);
    expect(validateGateway(input)).toEqual([]);
    expect(JSON.stringify(input)).toBe(original);
  });

  it('connects initialization to the start execution path without inventing a data dependency', () => {
    const input = {
      ...document(),
      nodes: [
        node('start', 'start', {}),
        node('data1', 'define-data', { jsonValue: [{ id: 1, name: 'Alice' }] }),
        node('end', 'end', {
          resultType: 'raw',
          returnData: { __type__: 'variable', value: 'data1' },
        }),
      ],
      edges: [
        edge('start-data', 'start', 'data1', 'request', 'input'),
        edge('data-end', 'data1', 'end', 'output', 'result'),
      ],
    };
    expect(validateGateway(input)).toEqual([]);
    expect(validateGateway({ ...input, edges: input.edges.slice(1) })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'gateway.nodeUnreachable',
          target: expect.objectContaining({ nodeId: 'data1' }),
        }),
      ]),
    );
  });

  it('reports raw malformed values without normalizing them away', () => {
    const issues = validateGateway({
      type: 'api-gateway',
      nodes: [null, { kind: 'unknown' }],
      edges: [],
    });
    expect(issues.map((item) => item.target.path)).toEqual(
      expect.arrayContaining(['/id', '/name', '/nodes/0', '/nodes/1/id', '/nodes/1/kind']),
    );
    expect(issues.some((item) => item.code === 'gateway.nodeUnreachable')).toBe(false);
  });

  it('uses contract required once and supplies the exact config path', () => {
    const input = document();
    input.nodes[1]!.config = {};
    const issues = validateGateway(input).filter(
      (item) => item.code === 'gateway.nodeConfigRequired',
    );
    expect(issues).toEqual([
      expect.objectContaining({
        target: { path: '/nodes/1/config/scriptText', nodeId: 'script', fieldKey: 'scriptText' },
      }),
    ]);
  });

  it('checks typed-value contents while treating false and zero as values', () => {
    const input = document();
    for (const value of [false, 0]) {
      input.nodes[1]!.config = { scriptText: value };
      expect(
        validateGateway(input).some((item) => item.code === 'gateway.nodeConfigRequired'),
      ).toBe(false);
    }
    input.nodes[1]!.config = { scriptText: { __type__: 'variable', value: '  ' } };
    expect(validateGateway(input).some((item) => item.code === 'gateway.nodeConfigRequired')).toBe(
      true,
    );
  });

  it('reports isolated nodes and an isolated cycle without treating a reachable cycle as invalid', () => {
    const input = document();
    input.nodes.push(node('x'), node('y'));
    input.edges.push(edge('xy', 'x', 'y'), edge('yx', 'y', 'x'));
    expect(
      validateGateway(input)
        .filter((item) => item.code === 'gateway.nodeUnreachable')
        .map((item) => [item.target.nodeId, item.level]),
    ).toEqual([
      ['x', 'warning'],
      ['y', 'warning'],
    ]);
    const reachable = document();
    reachable.nodes.push(node('join', 'join', {}), node('filter', 'filter', { data: 'join' }));
    reachable.edges = [
      edge('a', 'start', 'script', 'request'),
      edge('entry', 'script', 'join', 'output', 'left'),
      edge('forward', 'join', 'filter'),
      edge('back', 'filter', 'join', 'output', 'right'),
      edge('exit', 'filter', 'end', 'output', 'result'),
    ];
    const reachableIssues = validateGateway(reachable);
    expect(reachableIssues.filter((item) => item.code.startsWith('gateway.edge'))).toEqual([]);
    expect(reachableIssues.filter((item) => item.code === 'gateway.nodeUnreachable')).toEqual([]);
  });

  it.each([0, 2])('skips unreachable inference when there are %i start nodes', (count) => {
    const input = document();
    input.nodes = input.nodes.filter((item) => item.kind !== 'start');
    input.edges = input.edges.filter((item) => item.source !== 'start');
    for (let index = 0; index < count; index++)
      input.nodes.push(node(`start-${index}`, 'start', {}));
    const issues = validateGateway(input);
    expect(issues.some((item) => item.code === 'gateway.startCountInvalid')).toBe(true);
    expect(issues.some((item) => item.code === 'gateway.nodeUnreachable')).toBe(false);
  });

  it('does not treat a variable reference as an execution edge', () => {
    const input = document();
    input.nodes.push(node('orphan'));
    input.nodes[1]!.config.scriptText = '{{ orphan }}';
    expect(validateGateway(input).find((item) => item.target.nodeId === 'orphan')?.code).toBe(
      'gateway.nodeUnreachable',
    );
  });

  it('does not traverse beyond the terminating end node', () => {
    const input = document();
    input.nodes.push(node('after-end'));
    input.edges.push(edge('after', 'end', 'after-end'));
    expect(validateGateway(input).some((item) => item.code === 'gateway.edgePortMissing')).toBe(
      true,
    );
  });

  it('keeps duplicate identities and broken endpoints distinguishable by their raw paths', () => {
    const input = document();
    input.nodes.push(node('script'));
    input.edges.push(edge('a', 'missing', 'script'));
    const issues = validateGateway(input);
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'gateway.nodeIdDuplicate',
          target: expect.objectContaining({ path: '/nodes/3/id' }),
        }),
        expect.objectContaining({
          code: 'gateway.edgeIdDuplicate',
          target: expect.objectContaining({ path: '/edges/2/id' }),
        }),
        expect.objectContaining({
          code: 'gateway.edgeNodeMissing',
          target: expect.objectContaining({ path: '/edges/2/source' }),
        }),
      ]),
    );
    expect(issues.some((item) => item.code === 'gateway.nodeUnreachable')).toBe(false);
  });
});

describe('validateGatewayConnection', () => {
  it('uses dynamic branch handles without evaluating conditions', () => {
    const nodes = [
      node('branch', 'branch', { conditions: [{ id: 'route', expression: 'false' }] }),
      node('end', 'end', {}),
    ];
    expect(
      validateGatewayConnection(
        nodes,
        [],
        edge('e', 'branch', 'end', 'route', 'result'),
        '/edges/0',
      ),
    ).toEqual([]);
    expect(
      validateGatewayConnection(
        nodes,
        [],
        edge('e', 'branch', 'end', 'missing', 'result'),
        '/edges/0',
      ).some((item) => item.code === 'gateway.edgePortMissing'),
    ).toBe(true);
  });
});
