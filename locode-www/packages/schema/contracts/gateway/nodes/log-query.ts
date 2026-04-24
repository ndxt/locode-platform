import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, expressionStringProp, typedValueProp } from '../props';

export const logQueryProps: ContractProps = [
  propEntry(
    'queryParams',
    typedValueProp('日志查询过滤条件', {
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
        {
          key: 'key',
          label: 'key',
          prop: textProp('属性名 支持 _lk ，_in 等后缀，默认 _eq', { default: '' }),
        },
        {
          key: 'template',
          label: 'template',
          prop: expressionStringProp('字符串模版，或者表达式（=开头），优先级高于下面的value', ''),
        },
        { key: 'value', label: 'value', prop: textProp('数值常量', { default: '' }) },
      ],
    }),
  ),
];

export const logQueryContract: GatewayNodeContract = {
  componentType: 'Gateway.LogQuery',
  nodeType: 'log-query',
  displayNameKey: '日志查询',
  category: 'gateway-system',
  icon: 'FileSearch',
  color: '#22c55e',
  description: '查询日志',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: logQueryProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'logs', label: '日志列表', dataType: 'array' }],
  },
};
