import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as gatewayContractsModule from '.';
import {
  gatewayContractByKind,
  gatewayContractMap,
  gatewayContracts,
  getFocusedProps,
  getGatewayContractByKind,
} from '.';
import {
  contractPropsToRecord,
  getContractPropEntries,
  type ContractPropSetterType,
} from '../../types/contract';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

function resolveGatewayTemplateFixturePath(fileName: string): string {
  return path.resolve(currentDir, 'fixtures', 'nodeCallParams', fileName);
}

function resolveGatewayNodeSourcePath(fileName: string): string {
  return path.resolve(currentDir, 'nodes', fileName);
}

function readGatewayFixtureCallParamKeys(fileName: string): string[] {
  const templatePath = resolveGatewayTemplateFixturePath(fileName);
  const payload = JSON.parse(readFileSync(templatePath, 'utf-8')) as {
    callParams?: Record<string, unknown>;
  };
  return Object.keys(payload.callParams ?? {});
}

const fixtureTemplateFileExceptions: Record<string, string | null> = {
  end: 'results.json',
  'loop-start': 'cycle.json',
  'loop-break': 'jumpCycle.json',
  'loop-continue': 'jumpCycle.json',
  'loop-end': 'finishCycle.json',
  'define-data': 'defineData.json',
};

const fixtureFieldOmitKeys: Record<string, readonly string[]> = {
  'loop-break': ['endType'],
  'loop-continue': ['endType'],
  'excel-out': ['__note'],
  'sql-write': ['databaseId'],
};

function kebabToCamel(value: string): string {
  return value.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase());
}

function getGatewayTemplateFileName(kind: string): string | null {
  if (Object.prototype.hasOwnProperty.call(fixtureTemplateFileExceptions, kind)) {
    return fixtureTemplateFileExceptions[kind] ?? null;
  }
  return `${kebabToCamel(kind)}.json`;
}

describe('gateway contracts align with backend templates', () => {
  it('uses kind as the unique frontend identifier and nodeType as the backend type', () => {
    const kinds = gatewayContracts.map((contract) => contract.kind);
    const componentTypes = gatewayContracts.map((contract) => contract.componentType);

    expect(new Set(kinds).size).toBe(kinds.length);
    expect(new Set(componentTypes).size).toBe(componentTypes.length);
    expect(gatewayContractByKind.query?.componentType).toBe('Gateway.Query');
    expect(gatewayContractByKind.query?.nodeType).toBe('query');
    expect(gatewayContractMap['Gateway.Query']?.nodeType).toBe('query');
    expect(contractPropsToRecord(gatewayContractByKind.query?.props)).not.toHaveProperty(
      'nodeType',
    );
    expect(gatewayContractsModule).not.toHaveProperty('GATEWAY_KIND_TO_COMPONENT_TYPE');
    expect(gatewayContractsModule).not.toHaveProperty('GATEWAY_COMPONENT_TYPE_TO_KIND');
  });

  it('keeps Gateway.Query props in contract order before common props', () => {
    const queryPropKeys = getContractPropEntries(getGatewayContractByKind('query')).map(
      (entry) => entry.key,
    );

    expect(queryPropKeys.slice(0, 12)).toEqual([
      'tableId',
      'queryType',
      'withChildrenDeep',
      'relations',
      'queryParams',
      'isAppendRequestParams',
      'sort',
      'order',
      'pageNo',
      'pageSize',
      'isReturnPageInfo',
      'desensitize',
    ]);
    expect(queryPropKeys.slice(11)).toContain('name');
    expect(queryPropKeys.slice(11)).toContain('description');
  });

  it('authors gateway node props explicitly without helper descriptor DSL', () => {
    const nodeSourceFiles = readdirSync(path.resolve(currentDir, 'nodes')).filter(
      (fileName) => fileName.endsWith('.ts') && fileName !== 'index.ts',
    );

    for (const fileName of nodeSourceFiles) {
      expect(readFileSync(resolveGatewayNodeSourcePath(fileName), 'utf-8')).not.toContain(
        'gatewayCallParamsProps(',
      );
    }

    const propsSource = readFileSync(path.resolve(currentDir, 'props.ts'), 'utf-8');
    expect(propsSource).not.toContain('gatewayCallParamsProps');
    expect(propsSource).not.toContain('gatewayCallParamProp');
  });

  it('every gateway node with a backend template exposes backend field names', () => {
    const nodesWithoutTemplates: string[] = [];

    for (const contract of gatewayContracts) {
      const fileName = getGatewayTemplateFileName(contract.kind);
      if (!fileName || !existsSync(resolveGatewayTemplateFixturePath(fileName))) {
        nodesWithoutTemplates.push(contract.kind);
        continue;
      }

      const omitKeys = fixtureFieldOmitKeys[contract.kind] ?? [];
      const expectedKeys = readGatewayFixtureCallParamKeys(fileName).filter(
        (key) => !omitKeys.includes(key),
      );
      const actualKeys = getContractPropEntries(contract).map((entry) => entry.key);
      for (const expectedKey of expectedKeys) {
        expect(actualKeys, `${contract.kind} is missing backend field ${expectedKey}`).toContain(
          expectedKey,
        );
      }
    }

    expect(nodesWithoutTemplates).toEqual([]);
  });

  it('focused gateway props are mapped for all backend-configurable nodes', () => {
    for (const contract of gatewayContracts) {
      const focusedKeys = getFocusedProps(contract.componentType).map((entry) => entry.key);

      if (contract.kind === 'metadata') {
        expect(focusedKeys).toEqual([]);
        continue;
      }

      const fileName = getGatewayTemplateFileName(contract.kind);
      expect(fileName, `${contract.kind} should resolve backend template`).toBeTruthy();
      if (!fileName) {
        continue;
      }

      const omitKeys = fixtureFieldOmitKeys[contract.kind] ?? [];
      const expectedKeys = readGatewayFixtureCallParamKeys(fileName).filter(
        (key) => !omitKeys.includes(key),
      );

      for (const expectedKey of expectedKeys) {
        expect(
          focusedKeys,
          `${contract.kind} focused props are missing backend field ${expectedKey}`,
        ).toContain(expectedKey);
      }
    }
  });

  it('start node mirrors HTTP metadata as read-only props', () => {
    const props = contractPropsToRecord(getGatewayContractByKind('start')?.props);
    expect(props.httpMethod?.setter).toEqual(
      expect.objectContaining({
        type: 'text',
        readOnly: true,
      }),
    );
    expect(props.path?.setter).toEqual(
      expect.objectContaining({
        type: 'text',
        readOnly: true,
      }),
    );
  });

  it('branch / append / check / query use structured setter metadata', () => {
    expect(
      contractPropsToRecord(getGatewayContractByKind('end')?.props).returnData?.setter,
    ).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: ['constant', 'template', 'variable', 'variable-template'],
        allowCustomVariable: false,
      }),
    );
    const branchConditionsSetter = contractPropsToRecord(getGatewayContractByKind('branch')?.props)
      .conditions?.setter;
    expect(branchConditionsSetter).toEqual(
      expect.objectContaining({
        type: 'objectList',
        rowTemplate: { id: '', name: '条件', expression: '' },
        columns: expect.arrayContaining([
          expect.objectContaining({ key: 'id' }),
          expect.objectContaining({ key: 'name' }),
          expect.objectContaining({ key: 'expression' }),
          expect.objectContaining({ key: 'order' }),
        ]),
      }),
    );
    expect(
      (branchConditionsSetter as { columns?: Array<{ key?: string }> } | undefined)?.columns?.map(
        (column) => column.key,
      ),
    ).not.toContain('stepOrder');
    expect(
      contractPropsToRecord(getGatewayContractByKind('append')?.props).fieldMap?.setter,
    ).toEqual(expect.objectContaining({ type: 'mapTable' }));
    const desensitizeProps = contractPropsToRecord(getGatewayContractByKind('desensitize')?.props);
    expect(desensitizeProps.desensitizeFields?.setter).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: ['list-as-map', 'variable', 'json-string'],
      }),
    );
    expect(desensitizeProps).not.toHaveProperty('policies');
    expect(
      contractPropsToRecord(getGatewayContractByKind('check')?.props).ruleRefTableMate?.setter,
    ).toEqual(
      expect.objectContaining({
        type: 'commandEnum',
        commandId: 'locode.database.listMetadataTableOptions',
        multiSelect: true,
      }),
    );
    expect(
      contractPropsToRecord(getGatewayContractByKind('check')?.props).checkRules?.setter,
    ).toEqual(
      expect.objectContaining({
        type: 'objectList',
        rowTemplate: {
          checkField: '',
          ruleId: '',
          ruleKey: '',
          ruleName: '',
          ruleFormula: '',
          faultMessage: '',
          params: {},
        },
        columns: expect.arrayContaining([
          expect.objectContaining({ key: 'checkField' }),
          expect.objectContaining({ key: 'ruleId' }),
          expect.objectContaining({ key: 'params' }),
        ]),
      }),
    );
    expect(
      contractPropsToRecord(getGatewayContractByKind('query')?.props).queryParams?.setter,
    ).toEqual(
      expect.objectContaining({
        type: 'mapTable',
        keyLabel: '字段名/过滤键',
        valueLabel: '参数表达式',
      }),
    );
    expect(
      contractPropsToRecord(getGatewayContractByKind('query')?.props).queryParams?.default,
    ).toEqual({});

    expect(
      contractPropsToRecord(getGatewayContractByKind('sql-run')?.props).runParams?.setter,
    ).toEqual(
      expect.objectContaining({
        type: 'mapTable',
        keyLabel: '参数名',
        valueLabel: '参数值',
        valueKinds: ['variable', 'template', 'constant'],
      }),
    );
    expect(
      contractPropsToRecord(getGatewayContractByKind('sql-run')?.props).runParams?.default,
    ).toEqual({});
  });

  it('compare / http / report / task-list keep explicit structured prop metadata', () => {
    const compareProps = contractPropsToRecord(getGatewayContractByKind('compare')?.props);
    expect(compareProps.data?.setter).toEqual(expect.objectContaining({ type: 'expression' }));
    expect(compareProps.data2?.setter).toEqual(expect.objectContaining({ type: 'expression' }));

    const httpProps = contractPropsToRecord(getGatewayContractByKind('http')?.props);
    expect(httpProps.method?.setter).toBe('enum');
    expect(httpProps.bodyType?.dependsOn).toEqual({
      field: 'method',
      op: 'in',
      values: ['post', 'put'],
    });
    expect(httpProps.respondType?.default).toBe('json');
    expect(
      httpProps.respondType?.enum?.find(
        (item) => item && typeof item === 'object' && 'value' in item && item.value === 'file',
      ),
    ).toEqual(
      expect.objectContaining({
        dependsOn: { field: 'method', value: 'get' },
      }),
    );
    expect(httpProps.parameters?.setter).toEqual(
      expect.objectContaining({
        type: 'mapTable',
        keyLabel: '参数名',
        valueLabel: '参数值',
      }),
    );
    expect(httpProps.body?.setter).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: [
          'constant',
          'template',
          'variable',
          'variable-template',
          'json-string',
          'json-string-template',
        ],
      }),
    );
    expect(httpProps.file?.setter).toEqual(
      expect.objectContaining({
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
      }),
    );
    expect(httpProps.fileFieldName?.dependsOn).toEqual({
      all: [
        { field: 'method', op: 'in', values: ['post', 'put'] },
        { field: 'bodyType', op: 'in', values: ['file', 'multipart'] },
      ],
    });

    const reportProps = contractPropsToRecord(getGatewayContractByKind('report')?.props);
    expect(reportProps.data?.setter).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: ['variable', 'template', 'variable-template'],
      }),
    );
    expect(reportProps.templateFile?.setter).toEqual(
      expect.objectContaining({
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
        accept: '.docx',
        defaultFolderPath: 'blank-cert/templates',
      }),
    );
    expect(reportProps.pictures?.setter).toEqual(expect.objectContaining({ type: 'mapTable' }));

    const excelOutProps = contractPropsToRecord(getGatewayContractByKind('excel-out')?.props);
    expect(excelOutProps.templateFile?.setter).toEqual(
      expect.objectContaining({
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
        accept: '.xlsx,.xls',
      }),
    );

    const fileCheckProps = contractPropsToRecord(getGatewayContractByKind('file-check')?.props);
    expect(fileCheckProps.templateFile?.setter).toEqual(
      expect.objectContaining({
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
        accept: '.txt',
      }),
    );

    const taskListProps = contractPropsToRecord(getGatewayContractByKind('task-list')?.props);
    expect(taskListProps.queryParams?.setter).toEqual(
      expect.objectContaining({
        type: 'mapTable',
        keyLabel: '参数名',
        valueLabel: '参数值',
      }),
    );
    expect(taskListProps.sortOrder?.enum).toEqual(
      expect.arrayContaining([expect.objectContaining({ value: 'asc' })]),
    );
  });

  it('analysis nodes expose task-specific visual setters', () => {
    const recordMatchProps = contractPropsToRecord(getGatewayContractByKind('record-match')?.props);
    const matchFieldsSetter = recordMatchProps.matchFields?.setter;
    const blockingFieldsSetter = recordMatchProps.blockingFields?.setter;

    expect(matchFieldsSetter).toEqual(
      expect.objectContaining({
        type: 'objectList',
        layout: 'compactList',
        rowTemplate: {
          leftField: '',
          rightField: '',
          algorithm: 'exact',
          weight: 1,
        },
      }),
    );
    expect(
      (matchFieldsSetter as { columns?: Array<{ key: string; placement?: string }> })?.columns,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'leftField' }),
        expect.objectContaining({ key: 'rightField' }),
        expect.objectContaining({ key: 'algorithm', placement: 'advanced' }),
        expect.objectContaining({ key: 'weight', placement: 'advanced' }),
      ]),
    );
    expect(blockingFieldsSetter).toEqual(
      expect.objectContaining({
        type: 'objectList',
        layout: 'compactList',
        rowTemplate: { leftField: '', rightField: '', algorithm: 'exact' },
      }),
    );

    const schemaInspectProps = contractPropsToRecord(
      getGatewayContractByKind('schema-inspect')?.props,
    );
    expect(schemaInspectProps.databaseId?.setter).toEqual(
      expect.objectContaining({
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      }),
    );
    expect(schemaInspectProps.objectTypes?.setter).toEqual(
      expect.objectContaining({ type: 'text', placeholder: 'TABLE,VIEW' }),
    );

    const sqlAnalyzeProps = contractPropsToRecord(getGatewayContractByKind('sql-analyze')?.props);
    expect(sqlAnalyzeProps.sql?.setter).toEqual(
      expect.objectContaining({ type: 'code', language: 'sql' }),
    );
    expect(sqlAnalyzeProps.sampleParams?.setter).toEqual(
      expect.objectContaining({
        type: 'mapTable',
        valueKinds: ['variable', 'template', 'constant'],
      }),
    );
  });

  it('object payload setters expose backend variable-template capable value kinds', () => {
    expect(
      contractPropsToRecord(getGatewayContractByKind('call-module')?.props).requestParams?.setter,
    ).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: [
          'constant',
          'template',
          'variable',
          'variable-template',
          'json-string',
          'json-string-template',
        ],
      }),
    );

    for (const [kind, fieldKey] of [
      ['update', 'data'],
      ['sql-write', 'data'],
      ['obj-write', 'data'],
      ['report', 'data'],
      ['excel-out', 'data'],
      ['csv-write', 'data'],
      ['es-write', 'data'],
      ['redis-write', 'data'],
      ['qr-code', 'data'],
      ['sqlite-out', 'data'],
    ] as const) {
      expect(
        contractPropsToRecord(getGatewayContractByKind(kind)?.props)[fieldKey]?.setter,
      ).toEqual(
        expect.objectContaining({
          type: 'typedValue',
          valueKinds: ['variable', 'template', 'variable-template'],
        }),
      );
    }
  });

  it('file value kinds use the dedicated file setter', () => {
    for (const contract of gatewayContracts) {
      for (const { key: propKey, prop } of getContractPropEntries(contract)) {
        const setter = typeof prop.setter === 'object' ? prop.setter : undefined;
        if (!setter?.valueKinds?.some((kind) => kind === 'fileId' || kind === 'filePath')) {
          continue;
        }
        expect(setter.type, `${contract.nodeType}.${propKey}`).toBe('file');
        expect(setter.valueKinds, `${contract.nodeType}.${propKey}`).toEqual([
          'filePath',
          'fileId',
          'variable',
        ]);
        expect(prop.default, `${contract.nodeType}.${propKey}`).toEqual({
          __type__: 'filePath',
          value: '',
        });
      }
    }
  });

  it('marks gateway code-like long text fields with Monaco language metadata', () => {
    const codeSetterType: ContractPropSetterType = 'code';
    expect(codeSetterType).toBe('code');

    expect(
      contractPropsToRecord(getGatewayContractByKind('sql-query')?.props).querySql?.setter,
    ).toEqual(expect.objectContaining({ type: 'code', language: 'sql' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('sql-run')?.props).runSql?.setter,
    ).toEqual(expect.objectContaining({ type: 'code', language: 'sql' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('sqlite-in')?.props).querySQL?.setter,
    ).toEqual(expect.objectContaining({ type: 'code', language: 'sql' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('flow-script')?.props).script?.setter,
    ).toEqual(expect.objectContaining({ type: 'code', language: 'javascript' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('define-data')?.props).jsonValue?.setter,
    ).toEqual(expect.objectContaining({ type: 'code', language: 'json' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('script')?.props).scriptText?.setter,
    ).toEqual(
      expect.objectContaining({
        type: 'code',
        languageFrom: {
          field: 'scriptType',
          map: {
            js: 'javascript',
            python: 'python',
          },
          fallback: 'javascript',
        },
      }),
    );
    expect(contractPropsToRecord(getGatewayContractByKind('http')?.props).body?.setter).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: [
          'constant',
          'template',
          'variable',
          'variable-template',
          'json-string',
          'json-string-template',
        ],
      }),
    );
    expect(
      contractPropsToRecord(getGatewayContractByKind('script')?.props).description?.setter,
    ).toBe('textarea');
  });

  it('focused gateway enum props expose label/value entries for localized selects', () => {
    expect(
      contractPropsToRecord(getGatewayContractByKind('end')?.props).resultType?.enum?.[0],
    ).toEqual(expect.objectContaining({ value: 'state', label: '返回状态' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('loop-start')?.props).cycleType?.enum?.[0],
    ).toEqual(expect.objectContaining({ value: 'forEach', label: 'For Each' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('query')?.props).queryType?.enum?.[0],
    ).toEqual(expect.objectContaining({ value: 'get', label: 'Get' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('update')?.props).updateType?.enum?.[0],
    ).toEqual(expect.objectContaining({ value: 'new', label: '新建' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('script')?.props).scriptType?.enum?.[0],
    ).toEqual(expect.objectContaining({ value: 'python', label: 'Python' }));
  });

  it('gateway conditional dependency metadata is declared for query, sql-query, and loop-start', () => {
    const queryProps = contractPropsToRecord(getGatewayContractByKind('query')?.props);
    expect(queryProps.withChildrenDeep?.dependsOn).toEqual({ field: 'queryType', value: 'get' });
    expect(queryProps.sort?.dependsOn).toEqual({ field: 'queryType', value: 'list' });
    expect(queryProps.sort?.type).toBe('string');
    expect(queryProps.sort?.default).toBe('');
    expect(queryProps.sort?.setter).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: ['constant', 'template', 'variable'],
      }),
    );
    expect(queryProps.order?.dependsOn).toEqual({ field: 'queryType', value: 'list' });
    expect(queryProps.order?.type).toBe('string');
    expect(queryProps.order?.default).toBe('');
    expect(queryProps.order?.setter).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: ['constant', 'template', 'variable'],
      }),
    );
    expect(queryProps.pageNo?.dependsOn).toEqual({ field: 'queryType', value: 'list' });
    expect(queryProps.pageNo?.type).toBe('number');
    expect(queryProps.pageNo?.default).toBe(1);
    expect(queryProps.pageNo?.setter).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: ['constant', 'template', 'variable'],
      }),
    );
    expect(queryProps.pageSize?.dependsOn).toEqual({ field: 'queryType', value: 'list' });
    expect(queryProps.pageSize?.type).toBe('number');
    expect(queryProps.pageSize?.default).toBe(20);
    expect(queryProps.pageSize?.setter).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: ['constant', 'template', 'variable'],
      }),
    );
    expect(queryProps.isReturnPageInfo?.dependsOn).toEqual({ field: 'queryType', value: 'list' });
    expect(queryProps.isReturnPageInfo?.default).toBe(true);
    expect(queryProps.mapTableHorizontalExample?.setter).toEqual(
      expect.objectContaining({
        type: 'mapTable',
        keyLabel: '参数名',
        valueLabel: '参数值',
        valueKinds: ['constant', 'template'],
        mapTableLayout: 'horizontal',
      }),
    );
    expect(queryProps.mapTableHorizontalExample?.default).toEqual({});
    expect(queryProps.mapTableTableExample?.setter).toEqual(
      expect.objectContaining({
        type: 'mapTable',
        keyLabel: '参数名',
        valueLabel: '参数值',
        valueKinds: ['constant', 'template'],
        mapTableLayout: 'table',
      }),
    );
    expect(queryProps.mapTableTableExample?.default).toEqual({});

    const sqlQueryProps = contractPropsToRecord(getGatewayContractByKind('sql-query')?.props);
    expect(sqlQueryProps.offlineFile?.dependsOn).toEqual({
      field: 'firstRowAsObject',
      op: 'falsy',
    });
    expect(sqlQueryProps.offlineFileFormat?.dependsOn).toEqual({
      field: 'offlineFile',
      value: true,
    });
    expect(sqlQueryProps.isReturnPageInfo?.dependsOn).toEqual({
      all: [
        { field: 'firstRowAsObject', op: 'falsy' },
        { field: 'offlineFile', op: 'falsy' },
        { field: 'isPaging', value: true },
      ],
    });

    const loopProps = contractPropsToRecord(getGatewayContractByKind('loop-start')?.props);
    expect(loopProps).not.toHaveProperty('source');
    expect(loopProps.loopObject?.dependsOn).toEqual({
      field: 'cycleType',
      op: 'in',
      values: ['forEach', 'traverseTree'],
    });
    expect(loopProps.rangeBegin?.dependsOn).toEqual({ field: 'cycleType', value: 'range' });
    expect(loopProps.childrenField?.dependsOn).toEqual({
      field: 'cycleType',
      value: 'traverseTree',
    });
  });

  it('define-data shares the gateway fixture-aligned jsonValue field', () => {
    const contract = getGatewayContractByKind('define-data');
    expect(contractPropsToRecord(contract?.props)).toEqual(
      expect.objectContaining({
        name: expect.any(Object),
        description: expect.any(Object),
        exceptionAsError: expect.any(Object),
        logLevel: expect.any(Object),
        jsonValue: expect.any(Object),
      }),
    );
  });

  it('every gateway node exposes common backend node fields in props', () => {
    for (const kind of ['start', 'query', 'branch', 'script', 'define-data'] as const) {
      const contract = getGatewayContractByKind(kind);
      const props = contractPropsToRecord(contract?.props);
      expect(props, `${kind} should include name`).toHaveProperty('name');
      expect(props, `${kind} should include description`).toHaveProperty('description');
      expect(props, `${kind} should include exceptionAsError`).toHaveProperty('exceptionAsError');
      expect(props, `${kind} should include logLevel`).toHaveProperty('logLevel');
    }
  });
});
