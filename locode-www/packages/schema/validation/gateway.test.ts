import { describe, expect, it } from 'vitest';
import { validateGateway, validateGatewayConnection } from './gateway';
import { getGatewayContractByKind } from '../contracts/gateway';
import { normalizeGatewayApiId } from '../types/gateway-api-identity';
import currentPhase from './fixtures/current-phase.api.json';
import bodyLookup from './fixtures/body-lookup.api.json';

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

describe('Gateway query parameter diagnostics', () => {
  function queryDocument(config: Record<string, unknown>, kind = 'query') {
    return {
      ...document(),
      nodes: [
        node('start', 'start', {}),
        node('lookup', kind, { tableId: 'table', queryType: 'list', ...config }),
        node('end', 'end', { resultType: 'data' }),
      ],
      edges: [
        edge('in', 'start', 'lookup', 'request', 'params'),
        edge('out', 'lookup', 'end', kind === 'query' ? 'result' : 'rows', 'result'),
      ],
    };
  }

  it('accepts the currentPhase filter and PUT body lookup reproductions without mutation', () => {
    for (const fixture of [currentPhase, bodyLookup]) {
      const original = structuredClone(fixture);
      expect(validateGateway(fixture)).toEqual([]);
      expect(fixture).toEqual(original);
    }
  });

  it.each([
    { __type__: 'variable', value: '__request_params.current' },
    {
      __type__: 'template',
      value: '=if(__request_params.current == null, 1, __request_params.current)',
    },
    { __type__: 'template', value: '${__request_params.current}' },
    { __type__: 'template', value: '{__request_params.current}' },
    { __type__: 'variable', value: '${__request_params.current}' },
    { __type__: 'variable', value: '__request_params . current' },
  ])('reports the complete current reference at its paging binding: %j', (pageNo) => {
    expect(validateGateway(queryDocument({ pageNo }))).toEqual([
      expect.objectContaining({
        code: 'gateway.paginationPageNoReference',
        level: 'warning',
        target: { path: '/nodes/1/config/pageNo/value', nodeId: 'lookup' },
      }),
    ]);
  });

  it.each([
    { __type__: 'variable', value: '__request_params.currentPhase' },
    { __type__: 'variable', value: '__request_params.currentStatus' },
    { __type__: 'variable', value: 'other.__request_params.current' },
    { __type__: 'variable', value: 'other__request_params.current' },
    { __type__: 'variable', value: 'module:__request_params.current' },
    { __type__: 'variable', value: '__request_params.current阶段' },
    { __type__: 'variable', value: '__request_params.current𠮷' },
    { __type__: 'variable', value: '__request_body.编号' },
    { __type__: 'variable', value: 'items.0.code' },
    { __type__: 'variable', value: '.recordCode' },
    { __type__: 'variable', value: '..recordCode' },
    { __type__: 'variable', value: '`literal __request_params.current`' },
    { __type__: 'variable', value: '__request_params.pageNo /* __request_params.current */' },
    { __type__: 'variable', value: '__request_params.pageNo // __request_params.current' },
    { __type__: 'template', value: '__request_params.current' },
    { __type__: 'template', value: '\\{__request_params.current}' },
    { __type__: 'template', value: '@${__request_params.current}' },
    { __type__: 'template', value: '#$.current' },
    {
      __type__: 'template',
      value: "=if('__request_params.current' == '', 1, __request_params.pageNo)",
    },
    {
      __type__: 'template',
      value: "=if('it\\'s __request_params.current' == '', 1, __request_params.pageNo)",
    },
    {
      __type__: 'template',
      value: '=if("quoted \\"__request_params.current\\"" == "", 1, __request_params.pageNo)',
    },
    { __type__: 'template', value: '${if("}" == "", 1, __request_params.pageNo)}' },
  ])('does not confuse business names or quoted literals with current: %j', (pageNo) => {
    expect(validateGateway(queryDocument({ pageNo }))).toEqual([]);
  });

  it('ignores current references in filters, descriptions and non-paged query config', () => {
    const input = queryDocument({
      pageNo: { __type__: 'variable', value: '__request_params.pageNo' },
      description: '__request_params.current',
      queryParams: { state: { __type__: 'template', value: '=__request_params.current' } },
    });
    expect(validateGateway(input)).toEqual([]);
    input.nodes[1]!.config.queryType = 'get';
    input.nodes[1]!.config.pageNo = { __type__: 'variable', value: '__request_params.current' };
    expect(validateGateway(input)).toEqual([]);
  });

  it('checks active map pageNo fallbacks and respects a static top-level override', () => {
    const queryParams = { pageNo: { __type__: 'template', value: '=__request_params.current' } };
    expect(validateGateway(queryDocument({ queryParams }))).toMatchObject([
      {
        code: 'gateway.paginationPageNoReference',
        target: { path: '/nodes/1/config/queryParams/pageNo/value' },
      },
    ]);
    expect(validateGateway(queryDocument({ queryParams, pageNo: 2 }))).toEqual([]);
    expect(
      validateGateway(
        queryDocument({
          queryParams: { __type__: 'template', value: { pageNo: '=__request_params.current' } },
        }),
      ),
    ).toMatchObject([
      {
        code: 'gateway.paginationPageNoReference',
        target: { path: '/nodes/1/config/queryParams/value/pageNo' },
      },
    ]);
  });

  it('checks only paged SQL queries, including map pageNo bindings', () => {
    const config = {
      databaseId: 'database',
      querySql: 'select 1',
      isPaging: true,
      queryParams: { pageNo: { __type__: 'template', value: '=__request_params.current' } },
    };
    expect(validateGateway(queryDocument(config, 'sql-query'))).toMatchObject([
      {
        code: 'gateway.paginationPageNoReference',
        target: { path: '/nodes/1/config/queryParams/pageNo/value' },
      },
    ]);
    expect(validateGateway(queryDocument({ ...config, isPaging: false }, 'sql-query'))).toEqual([]);
    expect(
      validateGateway(queryDocument({ ...config, firstRowAsObject: true }, 'sql-query')),
    ).toEqual([]);
    expect(validateGateway(queryDocument({ ...config, offlineFile: true }, 'sql-query'))).toEqual(
      [],
    );
  });

  it.each([
    '=__request_body.[',
    '=__request_body.',
    '=if(true, 1',
    "='unclosed",
    '${__request_body.recordCode',
    '{__request_body.recordCode',
    '${}',
  ])('locates obvious malformed native templates without evaluating them: %s', (value) => {
    expect(
      validateGateway(
        queryDocument({
          queryType: 'get',
          isAppendRequestParams: false,
          queryParams: { 'key/~': { __type__: 'template', value } },
        }),
      ),
    ).toEqual([
      expect.objectContaining({
        code: 'gateway.parameterExpressionMalformed',
        level: 'warning',
        target: { path: '/nodes/1/config/queryParams/key~1~0/value', nodeId: 'lookup' },
      }),
    ]);
  });

  it.each([
    { __type__: 'variable', value: 12 },
    { __type__: 'variable' },
    { __type__: 'template' },
  ])('reports malformed parameter wrappers at their exact value: %j', (value) => {
    expect(
      validateGateway(queryDocument({ queryType: 'get', queryParams: { key: value } })),
    ).toMatchObject([
      {
        code: 'gateway.parameterValueInvalid',
        target: { path: '/nodes/1/config/queryParams/key/value' },
      },
    ]);
  });

  it.each(['invalid-map', 1, false, [1]])(
    'reports a non-object parameter map: %j',
    (queryParams) => {
      expect(validateGateway(queryDocument({ queryType: 'get', queryParams }))).toMatchObject([
        {
          code: 'gateway.queryParamsObjectRequired',
          target: { path: '/nodes/1/config/queryParams' },
        },
      ]);
    },
  );

  it('keeps diagnostics for JSON-string templates on the stored string value', () => {
    expect(
      validateGateway(
        queryDocument({
          queryType: 'get',
          queryParams: {
            __type__: 'json-string-template',
            value: JSON.stringify({ recordCode: '=__request_body.[' }),
          },
        }),
      ),
    ).toMatchObject([
      {
        code: 'gateway.parameterExpressionMalformed',
        target: { path: '/nodes/1/config/queryParams/value' },
      },
    ]);
  });

  it('allows native request/previous-result map values and does not invent a primary key', () => {
    for (const queryParams of [
      { recordCode: { __type__: 'template', value: '=__request_body.recordCode' } },
      { recordCode: { __type__: 'variable', value: 'previous.recordCode' } },
      { __type__: 'variable', value: '__request_body.keys' },
      { __type__: 'template', value: { recordCode: '=previous.recordCode' } },
      {
        __type__: 'template',
        value: {
          recordCode: '=__request_body.recordCode',
          shape: { __type__: 'variable', value: 12 },
        },
      },
    ]) {
      const input = queryDocument({ queryType: 'get', isAppendRequestParams: false, queryParams });
      input.nodes.splice(
        1,
        0,
        node('previous', 'define-data', { jsonValue: { recordCode: 'example' } }),
      );
      input.edges[0] = edge('in', 'start', 'previous', 'request', 'input');
      input.edges.push(edge('previous-lookup', 'previous', 'lookup', 'output', 'params'));
      expect(validateGateway(input)).toEqual([]);
    }
    expect(
      validateGateway(queryDocument({ queryType: 'get', isAppendRequestParams: true })),
    ).toEqual([]);
    expect(
      validateGateway(
        queryDocument({
          queryType: 'get',
          isAppendRequestParams: false,
          queryParams: {},
        }),
      ),
    ).toEqual([
      expect.objectContaining({
        code: 'gateway.queryKeySourceUnverified',
        level: 'warning',
        target: { path: '/nodes/1/config/queryParams', nodeId: 'lookup', fieldKey: 'queryParams' },
      }),
    ]);
    expect(validateGateway(queryDocument({ queryParams: [] }))).toEqual([]);
    expect(validateGateway(queryDocument({ queryType: 'get', queryParams: [] }))).toMatchObject([
      { code: 'gateway.queryKeySourceUnverified', level: 'warning' },
    ]);
  });
});

describe('validateGatewayConnection', () => {
  it('checks data types only for parameter dependencies between the member lookup steps', () => {
    const input = {
      ...document(),
      nodes: [
        node('start', 'start', {}),
        node('units', 'unit-filter', {}),
        node('users', 'user-filter', {}),
        node('memberships', 'user-unit-q', {}),
        node('end', 'end', {}),
      ],
      edges: [
        { ...edge('enter', 'start', 'units', 'request', 'params'), edgeType: 'P' },
        edge('line_2', 'units', 'users', 'units', 'params'),
        { ...edge('line_3', 'users', 'memberships', 'users', 'params'), edgeType: 'T' },
        { ...edge('finish', 'memberships', 'end', 'units', 'result'), edgeType: 'P' },
      ],
    };
    expect(validateGateway(input)).toEqual([]);

    input.edges[2] = { ...input.edges[2]!, edgeType: 'P' };
    expect(validateGateway(input)).toMatchObject([
      {
        code: 'gateway.edgePortTypeMismatch',
        target: { path: '/edges/2', edgeId: 'line_3' },
        params: {
          sourcePort: 'users',
          sourceType: 'array',
          targetPort: 'params',
          targetType: 'object',
        },
      },
    ]);
  });

  it.each(['p', 'other', null])('rejects the invalid dependency type %s', (edgeType) => {
    const nodes = [node('start', 'start', {}), node('end', 'end', {})];
    const connection = { ...edge('e', 'start', 'end', 'request', 'result'), edgeType };
    expect(validateGatewayConnection(nodes, [], connection, '/edges/0')).toMatchObject([
      { code: 'gateway.edgeTypeInvalid', target: { path: '/edges/0/edgeType', edgeId: 'e' } },
    ]);
  });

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
