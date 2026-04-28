import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {mapTableProp, propEntry} from '../props';

export const logQueryProps: ContractProps = [
  propEntry('queryParams', mapTableProp(
    '日志查询过滤条件', '属性名(支持_lk,_in等后缀)', '过滤值')),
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
