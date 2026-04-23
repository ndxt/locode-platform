import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const sessionDataProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'optType',
    description:
      '操作类型：login(登录) | logout(登出) | kickOthers(踢掉其他会话) | sessionData(修改会话数据)',
  },
  {
    key: 'userId',
    description:
      '用户ID（登录名 loginName 、用户代码 userCode、 电话号码 phoneNumber、 emailId），用于login操作',
  },
  {
    key: 'sessionData',
    description: '会话数据JSON，用于sessionData操作',
  },
]);

export const sessionDataContract: GatewayNodeContract = {
  componentType: 'Gateway.SessionData',
  nodeType: 'session-data',
  displayNameKey: '会话数据',
  category: 'gateway-system',
  icon: 'Database',
  color: '#64748b',
  description: '会话数据操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sessionDataProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
