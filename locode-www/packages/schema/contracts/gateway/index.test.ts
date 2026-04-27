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
import { contractPropsToRecord, getContractPropEntries } from '../../types/contract';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

function resolveBackendTemplatePath(fileName: string): string {
  return path.resolve(
    currentDir,
    '../../../../../locode-ai-support/src/main/resources/template/nodeCallParams',
    fileName,
  );
}

function resolveGatewayNodeSourcePath(fileName: string): string {
  return path.resolve(currentDir, 'nodes', fileName);
}

function readBackendCallParamKeys(fileName: string): string[] {
  const templatePath = resolveBackendTemplatePath(fileName);
  const payload = JSON.parse(readFileSync(templatePath, 'utf-8')) as {
    callParams?: Record<string, unknown>;
  };
  return Object.keys(payload.callParams ?? {});
}

const backendTemplateFileExceptions: Record<string, string | null> = {
  end: 'results.json',
  'loop-start': 'cycle.json',
  'loop-break': 'jumpCycle.json',
  'loop-continue': 'jumpCycle.json',
  'loop-end': 'finishCycle.json',
  'data-definition': 'defineData.json',
  metadata: null,
};

const backendFieldOmitKeys: Record<string, readonly string[]> = {
  'loop-break': ['endType'],
  'loop-continue': ['endType'],
};

function kebabToCamel(value: string): string {
  return value.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase());
}

function getBackendTemplateFileName(kind: string): string | null {
  if (Object.prototype.hasOwnProperty.call(backendTemplateFileExceptions, kind)) {
    return backendTemplateFileExceptions[kind] ?? null;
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

    expect(queryPropKeys.slice(0, 9)).toEqual([
      'tableId',
      'queryType',
      'withChildrenDeep',
      'queryParams',
      'isAppendRequestParams',
      'pageNo',
      'pageSize',
      'isReturnPageInfo',
      'desensitize',
    ]);
    expect(queryPropKeys.slice(9)).toContain('name');
    expect(queryPropKeys.slice(9)).toContain('description');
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
      const fileName = getBackendTemplateFileName(contract.kind);
      if (!fileName || !existsSync(resolveBackendTemplatePath(fileName))) {
        nodesWithoutTemplates.push(contract.kind);
        continue;
      }

      const omitKeys = backendFieldOmitKeys[contract.kind] ?? [];
      const expectedKeys = readBackendCallParamKeys(fileName).filter(
        (key) => !omitKeys.includes(key),
      );
      const actualKeys = getContractPropEntries(contract).map((entry) => entry.key);
      for (const expectedKey of expectedKeys) {
        expect(
          actualKeys,
          `${contract.kind} is missing backend field ${expectedKey}`,
        ).toContain(expectedKey);
      }
    }

    expect(nodesWithoutTemplates).toEqual(['metadata']);
  });

  it('focused gateway props are mapped for all backend-configurable nodes', () => {
    for (const contract of gatewayContracts) {
      const focusedKeys = getFocusedProps(contract.componentType).map((entry) => entry.key);

      if (contract.kind === 'metadata') {
        expect(focusedKeys).toEqual([]);
        continue;
      }

      const fileName = getBackendTemplateFileName(contract.kind);
      expect(fileName, `${contract.kind} should resolve backend template`).toBeTruthy();
      if (!fileName) {
        continue;
      }

      const omitKeys = backendFieldOmitKeys[contract.kind] ?? [];
      const expectedKeys = readBackendCallParamKeys(fileName).filter(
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
        valueKinds: ['constant', 'template', 'variable'],
        allowCustomVariable: false,
      }),
    );
    expect(
      contractPropsToRecord(getGatewayContractByKind('branch')?.props).conditions?.setter,
    ).toEqual(expect.objectContaining({ type: 'objectList' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('append')?.props).fieldMap?.setter,
    ).toEqual(expect.objectContaining({ type: 'mapTable' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('check')?.props).ruleRefTableMate?.setter,
    ).toEqual(expect.objectContaining({ type: 'stringList' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('query')?.props).queryParams?.setter,
    ).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: [
          'constant',
          'template',
          'variable',
          'json-string',
          'json-string-template',
          'list-as-map',
        ],
      }),
    );
    expect(contractPropsToRecord(getGatewayContractByKind('query')?.props).queryParams?.default).toEqual({
      __type__: 'variable',
      value: '',
    });
  });

  it('compare / http / report / task-list keep explicit structured prop metadata', () => {
    const compareProps = contractPropsToRecord(getGatewayContractByKind('compare')?.props);
    expect(compareProps.data?.setter).toEqual(expect.objectContaining({ type: 'variable' }));
    expect(compareProps.data2?.setter).toEqual(expect.objectContaining({ type: 'variable' }));

    const httpProps = contractPropsToRecord(getGatewayContractByKind('http')?.props);
    expect(httpProps.method?.setter).toBe('enum');
    expect(httpProps.bodyType?.dependsOn).toEqual({
      field: 'method',
      op: 'in',
      values: ['post', 'put'],
    });
    expect(httpProps.parameters?.setter).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: [
          'constant',
          'template',
          'variable',
          'json-string',
          'json-string-template',
          'list-as-map',
        ],
      }),
    );
    expect(httpProps.file?.setter).toBe('json');
    expect(httpProps.fileFieldName?.dependsOn).toEqual({
      field: 'bodyType',
      op: 'in',
      values: ['file', 'multipart'],
    });

    const reportProps = contractPropsToRecord(getGatewayContractByKind('report')?.props);
    expect(reportProps.data?.setter).toEqual(expect.objectContaining({ type: 'variable' }));
    expect(reportProps.pictures?.setter).toEqual(expect.objectContaining({ type: 'mapTable' }));

    const taskListProps = contractPropsToRecord(getGatewayContractByKind('task-list')?.props);
    expect(taskListProps.queryParams?.setter).toEqual(
      expect.objectContaining({
        type: 'typedValue',
        valueKinds: [
          'constant',
          'template',
          'variable',
          'json-string',
          'json-string-template',
          'list-as-map',
        ],
      }),
    );
    expect(taskListProps.paramList?.setter).toEqual(
      expect.objectContaining({ type: 'objectList' }),
    );
    expect(taskListProps.sortOrder?.enum).toEqual(
      expect.arrayContaining([expect.objectContaining({ value: 'asc' })]),
    );
  });

  it('focused gateway enum props expose label/value entries for localized selects', () => {
    expect(
      contractPropsToRecord(getGatewayContractByKind('end')?.props).resultType?.enum?.[0],
    ).toEqual(expect.objectContaining({ value: 'model', label: 'Model' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('loop-start')?.props).cycleType?.enum?.[0],
    ).toEqual(expect.objectContaining({ value: 'forEach', label: 'For Each' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('query')?.props).queryType?.enum?.[0],
    ).toEqual(expect.objectContaining({ value: 'get', label: 'Get' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('update')?.props).updateType?.enum?.[0],
    ).toEqual(expect.objectContaining({ value: 'new', label: 'Create' }));
    expect(
      contractPropsToRecord(getGatewayContractByKind('script')?.props).scriptType?.enum?.[0],
    ).toEqual(expect.objectContaining({ value: 'python', label: 'Python' }));
  });

  it('gateway conditional dependency metadata is declared for query, sql-query, and loop-start', () => {
    const queryProps = contractPropsToRecord(getGatewayContractByKind('query')?.props);
    expect(queryProps.withChildrenDeep?.dependsOn).toEqual({ field: 'queryType', value: 'get' });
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
    expect(queryProps.isReturnPageInfo?.resetOnHidden).toBe('default');
    expect(queryProps.mapTableHorizontalExample?.setter).toEqual(
      expect.objectContaining({
        type: 'mapTable',
        keyLabel: '参数名',
        valueLabel: '参数值',
        valueKinds: ['constant', 'variable', 'template'],
        mapTableLayout: 'horizontal',
      }),
    );
    expect(queryProps.mapTableHorizontalExample?.default).toEqual({});
    expect(queryProps.mapTableTableExample?.setter).toEqual(
      expect.objectContaining({
        type: 'mapTable',
        keyLabel: '参数名',
        valueLabel: '参数值',
        valueKinds: ['constant', 'variable', 'template'],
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
    expect(sqlQueryProps.isReturnPageInfo?.resetOnHidden).toBe('default');

    const loopProps = contractPropsToRecord(getGatewayContractByKind('loop-start')?.props);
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

  it('data-definition shares the backend-aligned jsonValue field', () => {
    const contract = getGatewayContractByKind('data-definition');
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
    for (const kind of ['start', 'query', 'branch', 'script', 'metadata'] as const) {
      const contract = getGatewayContractByKind(kind);
      const props = contractPropsToRecord(contract?.props);
      expect(props, `${kind} should include name`).toHaveProperty('name');
      expect(props, `${kind} should include description`).toHaveProperty('description');
      expect(props, `${kind} should include exceptionAsError`).toHaveProperty('exceptionAsError');
      expect(props, `${kind} should include logLevel`).toHaveProperty('logLevel');
    }
  });
});
