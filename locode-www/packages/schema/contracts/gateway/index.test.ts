import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as gatewayContractsModule from '.';
import {
  gatewayContractByKind,
  gatewayContractMap,
  gatewayContracts,
  getGatewayContractByKind,
} from '.';
import { contractPropsToRecord, getContractPropEntries } from '../../types/contract';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

function readBackendCallParamKeys(fileName: string): string[] {
  const templatePath = path.resolve(
    currentDir,
    '../../../../../locode-ai-support/src/main/resources/template/nodeCallParams',
    fileName,
  );
  const payload = JSON.parse(readFileSync(templatePath, 'utf-8')) as {
    callParams?: Record<string, unknown>;
  };
  return Object.keys(payload.callParams ?? {});
}

describe('gateway contracts align with backend templates', () => {
  it('uses nodeType as the single gateway kind source', () => {
    const nodeTypes = gatewayContracts.map((contract) => contract.nodeType);
    const componentTypes = gatewayContracts.map((contract) => contract.componentType);

    expect(new Set(nodeTypes).size).toBe(nodeTypes.length);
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

  it('results / cycle / jumpCycle / query / update / sqlRun / callModule / defineData / append / filter / check / script use backend field names', () => {
    const cases = [
      { kind: 'end', fileName: 'results.json' },
      { kind: 'loop-start', fileName: 'cycle.json' },
      { kind: 'loop-break', fileName: 'jumpCycle.json', omitKeys: ['endType'] },
      { kind: 'loop-continue', fileName: 'jumpCycle.json', omitKeys: ['endType'] },
      { kind: 'query', fileName: 'query.json' },
      { kind: 'sql-query', fileName: 'sqlQuery.json' },
      { kind: 'update', fileName: 'update.json' },
      { kind: 'sql-run', fileName: 'sqlRun.json' },
      { kind: 'call-module', fileName: 'callModule.json' },
      { kind: 'define-data', fileName: 'defineData.json' },
      { kind: 'append', fileName: 'append.json' },
      { kind: 'filter', fileName: 'filter.json' },
      { kind: 'check', fileName: 'check.json' },
      { kind: 'script', fileName: 'script.json' },
    ] as const satisfies ReadonlyArray<{
      kind: string;
      fileName: string;
      omitKeys?: readonly string[];
    }>;

    for (const testCase of cases) {
      const contract = getGatewayContractByKind(testCase.kind);
      expect(contract, `missing contract for ${testCase.kind}`).toBeTruthy();

      const expectedKeys = readBackendCallParamKeys(testCase.fileName).filter(
        (key) => !testCase.omitKeys?.includes(key),
      );
      const actualKeys = getContractPropEntries(contract).map((entry) => entry.key);
      for (const expectedKey of expectedKeys) {
        expect(actualKeys, `${testCase.kind} is missing backend field ${expectedKey}`).toContain(
          expectedKey,
        );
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
