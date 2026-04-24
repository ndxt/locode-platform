import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  booleanProp,
  enumProp,
  enumOption,
  expressionStringProp,
  typedValueProp,
  objectListProp,
} from '../props';

export const taskListProps: ContractProps = [
  propEntry(
    'taskType',
    enumProp(
      'static | grantor | dynamic | staticGrantor | all | nodeOperators | unit',
      [
        enumOption('static', 'static'),
        enumOption('grantor', 'grantor'),
        enumOption('dynamic', 'dynamic'),
        enumOption('staticGrantor', 'staticGrantor'),
        enumOption('all', 'all'),
        enumOption('nodeOperators', 'nodeOperators'),
        enumOption('unit', 'unit'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'queryParams',
    typedValueProp('查询过滤条件', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('userCode', { default: '' }) },
        {
          key: 'template',
          label: 'template',
          prop: expressionStringProp('#{session.userCode}', ''),
        },
        { key: 'value', label: 'value', prop: textProp('常量值', { default: '' }) },
      ],
    }),
  ),
  propEntry(
    'paramList',
    objectListProp(
      'paramList 列表',
      [
        { key: 'fieldName', label: 'fieldName', prop: textProp('flowInstId', { default: '' }) },
        {
          key: 'fieldValue',
          label: 'fieldValue',
          prop: expressionStringProp('#{flowInstId}', ''),
        },
      ],
      { fieldName: '', fieldValue: '' },
    ),
  ),
  propEntry('sortField', textProp('createTime', { default: '' })),
  propEntry(
    'sortOrder',
    enumProp('desc', [enumOption('asc', 'asc'), enumOption('desc', 'desc')], {
      default: 'desc',
      setter: 'enum',
    }),
  ),
  propEntry('isReturnPageInfo', booleanProp('true|false', { default: false })),
];

export const taskListContract: GatewayNodeContract = {
  componentType: 'Gateway.TaskList',
  nodeType: 'task-list',
  displayNameKey: '任务列表',
  category: 'gateway-workflow',
  icon: 'List',
  color: '#3b82f6',
  description: '获取任务列表',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: taskListProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'tasks', label: '任务列表', dataType: 'array' }],
  },
};
