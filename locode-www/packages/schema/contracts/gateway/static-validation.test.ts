import { describe, expect, it } from 'vitest';
import {
  validateGatewayApiPersistedShape,
  validateGatewayApiStaticDocument,
} from './static-validation';

describe('native function parameters', () => {
  it.each([
    [{ __type__: 'function', value: 'currentDatetime()' }, true],
    [{ __type__: 'variable', value: 'currentDatetime()' }, false],
    [{ __type__: 'template', value: '=currentDatetime()' }, false],
  ])('checks nested SQL parameters: %j', (now, invalid) => {
    const result = validateGatewayApiStaticDocument(
      {
        type: 'api-gateway',
        nodes: [{ id: 'write', kind: 'sql-run', config: { runParams: { now } } }],
        edges: [],
      },
      { checks: ['expressions'] },
    );
    expect(
      result.issues.some((issue) => issue.ruleId === 'expression-unsupported-function-wrapper'),
    ).toBe(invalid);
    expect(result.ok).toBe(!invalid);
    if (invalid) expect(result.issues[0]?.target).toBe('write.config.runParams.now');
  });
});

const validDocument = {
  id: 'api1',
  name: '测试接口',
  type: 'api-gateway',
  meta: { taskType: 'G', routeUrl: '/api/test', requestBodyType: 'obj' },
  nodes: [
    {
      id: 'node_start',
      kind: 'start',
      label: '开始',
      position: { x: 0, y: 0 },
      config: { httpMethod: 'GET', path: '/api/test' },
    },
    {
      id: 'node_query',
      kind: 'query',
      label: '查询',
      position: { x: 240, y: 0 },
      config: { tableId: 'table1', queryType: 'list' },
    },
    {
      id: 'node_end',
      kind: 'end',
      label: '结束',
      position: { x: 480, y: 0 },
      config: { resultType: 'data', returnData: { __type__: 'variable', value: 'node_query' } },
    },
  ],
  edges: [
    {
      id: 'edge_start_query',
      source: 'node_start',
      sourceHandle: 'request',
      target: 'node_query',
      targetHandle: 'input',
    },
    {
      id: 'edge_query_end',
      source: 'node_query',
      sourceHandle: 'result',
      target: 'node_end',
      targetHandle: 'result',
    },
  ],
};

describe('validateGatewayApiStaticDocument', () => {
  it('requires the actual persisted editor node shape without interpreting backend or React Flow aliases', () => {
    expect(validateGatewayApiPersistedShape(validDocument)).toEqual([]);
    for (const alias of ['nodeType', 'componentType', 'type', 'data'] as const) {
      const nodes = validDocument.nodes.map(({ kind, config, ...rest }) => ({
        ...rest,
        ...(alias === 'data' ? { data: { kind, config } } : { [alias]: kind, config }),
      }));
      const document = { ...validDocument, nodes };
      expect(validateGatewayApiStaticDocument(document).ok).toBe(false);
      expect(validateGatewayApiPersistedShape(document)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ruleId: 'document-persisted-shape-invalid',
            target: 'nodes[0].kind',
          }),
        ]),
      );
      expect(document.nodes).toEqual(nodes);
    }
  });

  it('rejects missing layout/config or edge handles instead of synthesizing editor fields', () => {
    const document = {
      ...validDocument,
      nodes: [{ id: 'start', kind: 'start' }],
      edges: [{ id: 'edge', source: 'start', target: 'end' }],
    };
    expect(validateGatewayApiPersistedShape(document).map((issue) => issue.target)).toEqual([
      'nodes[0].label',
      'nodes[0].position',
      'nodes[0].config',
      'edges[0].sourceHandle',
      'edges[0].targetHandle',
    ]);
  });

  it.each([
    ["size(rows) == 1 && rows[0].nodeCode == 'review'", true],
    ["size(rows) == 1 && ${rows[0].nodeCode} == 'review'", false],
    ["label == 'rows[0].nodeCode'", false],
  ])('checks native branch array references: %s', (expression, invalid) => {
    const result = validateGatewayApiStaticDocument(
      {
        nodes: [
          { id: 'gate', kind: 'branch', config: { conditions: [{ id: 'match', expression }] } },
        ],
        edges: [],
      },
      { checks: ['expressions'] },
    );
    expect(result.issues.some((issue) => issue.ruleId === 'expression-bare-array-path')).toBe(
      invalid,
    );
  });

  it.each([
    ['variable', 'rows[0].id', true],
    ['variable', '${rows[0].id}', false],
    ['template', '=rows[0].id', true],
    ['template', 'Record ${rows[0].id}', false],
    ['raw', 'rows[0].id', false],
  ])('checks only expression-bearing typed values: %s %s', (__type__, value, invalid) => {
    const result = validateGatewayApiStaticDocument(
      {
        nodes: [
          {
            id: 'output',
            kind: 'end',
            config: {
              returnData: { __type__, value },
              description: 'rows[0].id',
              scriptText: 'rows[0].id',
            },
          },
        ],
        edges: [],
      },
      { checks: ['expressions'] },
    );
    expect(result.issues.some((issue) => issue.ruleId === 'expression-bare-array-path')).toBe(
      invalid,
    );
  });
  it.each([
    ['blank', []],
    [undefined, []],
    ['append', ['excelFile', 'sheetName']],
    ['template', ['templateFile', 'sheetName']],
    ['jxls', ['templateFile']],
  ])('checks only active Excel export requirements for %s mode', (optType, required) => {
    const result = validateGatewayApiStaticDocument(
      {
        type: 'api-gateway',
        nodes: [
          {
            id: 'export',
            kind: 'excel-out',
            config: {
              data: { __type__: 'variable', value: 'rows' },
              fileName: 'report.xlsx',
              ...(optType === undefined ? {} : { optType }),
            },
          },
        ],
      },
      { checks: ['node-config'] },
    );
    expect(result.issues.map((issue) => issue.target).sort()).toEqual(
      required.map((key) => `export.config.${key}`).sort(),
    );
  });

  it('still requires unconditional Excel export inputs', () => {
    const result = validateGatewayApiStaticDocument(
      {
        type: 'api-gateway',
        nodes: [{ id: 'export', kind: 'excel-out', config: { optType: 'blank' } }],
      },
      { checks: ['node-config'] },
    );
    expect(result.issues.map((issue) => issue.target).sort()).toEqual([
      'export.config.data',
      'export.config.fileName',
    ]);
  });

  it('checks the persisted API description limit without truncating the document', () => {
    const document = {
      ...validDocument,
      meta: { ...validDocument.meta, optDesc: '说明'.repeat(128) },
    };
    expect(validateGatewayApiStaticDocument(document).ok).toBe(true);
    document.meta.optDesc += '长';
    expect(validateGatewayApiStaticDocument(document).issues).toEqual([
      expect.objectContaining({
        ruleId: 'document-description-too-long',
        target: 'meta.optDesc',
        expected: 256,
        actual: 257,
      }),
    ]);
    expect(document.meta.optDesc).toHaveLength(257);
    document.meta.optDesc = '😀'.repeat(128);
    expect(validateGatewayApiStaticDocument(document).ok).toBe(true);
    document.meta.optDesc += '😀';
    expect(validateGatewayApiStaticDocument(document).issues).toEqual([
      expect.objectContaining({ ruleId: 'document-description-too-long', actual: 258 }),
    ]);
    expect(validateGatewayApiStaticDocument(document, { checks: ['ports'] }).ok).toBe(true);
  });

  it('rejects a constant wrapper that the runtime would return as literal data', () => {
    const validateReturnData = (returnData: unknown) =>
      validateGatewayApiStaticDocument({
        ...validDocument,
        nodes: [
          ...validDocument.nodes.slice(0, 2),
          {
            ...validDocument.nodes[2],
            config: { resultType: 'data', returnData },
          },
        ],
      });
    const result = validateReturnData({
      __type__: 'constant',
      value: { message: '普通接口已就绪' },
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ruleId: 'expression-unsupported-constant-wrapper',
          nodeId: 'node_end',
        }),
      ]),
    );
    expect(validateReturnData({ message: '普通接口已就绪' }).ok).toBe(true);
  });

  it('passes a connected API document with valid ports', () => {
    const result = validateGatewayApiStaticDocument(validDocument);

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('allows separate success and error end nodes for branch outcomes', () => {
    const result = validateGatewayApiStaticDocument({
      ...validDocument,
      nodes: [
        ...validDocument.nodes,
        {
          id: 'node_branch',
          kind: 'branch',
          label: '检查权限',
          position: { x: 120, y: 80 },
          config: {
            conditions: [
              { id: 'allowed', name: '允许访问', expression: '${input.allowed == true}', order: 1 },
            ],
            elseBranch: true,
          },
        },
        {
          id: 'node_error_end',
          kind: 'end',
          label: '权限错误',
          position: { x: 480, y: 160 },
          config: { resultType: 'error', returnData: { code: 403, message: '无权访问' } },
        },
      ],
      edges: [
        {
          id: 'edge_start_branch',
          source: 'node_start',
          sourceHandle: 'request',
          target: 'node_branch',
          targetHandle: 'condition',
        },
        {
          id: 'edge_branch_query',
          source: 'node_branch',
          sourceHandle: 'allowed',
          target: 'node_query',
          targetHandle: 'input',
        },
        validDocument.edges[1],
        {
          id: 'edge_branch_error',
          source: 'node_branch',
          sourceHandle: 'else',
          target: 'node_error_end',
          targetHandle: 'result',
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('reports missing edge targets and invalid handles', () => {
    const result = validateGatewayApiStaticDocument({
      ...validDocument,
      edges: [
        {
          id: 'edge_bad_source',
          source: 'node_start',
          sourceHandle: 'missing',
          target: 'node_query',
          targetHandle: 'input',
        },
        {
          id: 'edge_missing_target',
          source: 'node_query',
          sourceHandle: 'result',
          target: 'node_missing',
          targetHandle: 'result',
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining(['edge-source-handle-invalid', 'edge-target-missing']),
    );
  });

  it('reports unreachable nodes and unpaired loop nodes', () => {
    const result = validateGatewayApiStaticDocument({
      ...validDocument,
      nodes: [
        ...validDocument.nodes,
        {
          id: 'node_loop',
          kind: 'loop-start',
          label: '开始循环',
          position: { x: 0, y: 160 },
          config: {},
        },
        {
          id: 'node_orphan',
          kind: 'query',
          label: '孤立查询',
          position: { x: 240, y: 160 },
          config: { tableId: 'table1', queryType: 'list' },
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining(['node-unreachable-from-start', 'loop-start-end-unpaired']),
    );
  });
});
