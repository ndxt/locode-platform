import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const logQueryProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'queryParams',
    description: '日志查询过滤条件',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '属性名 支持 _lk ，_in 等后缀，默认 _eq',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '数值常量',
      },
    ],
  },
]);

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
