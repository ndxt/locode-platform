import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  enumOption,
  enumProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const sessionDataProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      '操作类型：login(登录) | logout(登出) | kickOthers(踢掉其他会话) | sessionData(修改会话数据)',
      [
        enumOption('login', '登录'),
        enumOption('logout', '登出'),
        enumOption('kickOthers', '踢掉其他会话'),
        enumOption('sessionData', '修改会话数据'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'userId',
    textProp(
      '用户ID（登录名 loginName 、用户代码 userCode、 电话号码 phoneNumber、 emailId），用于login操作',
      {
        default: '',
        setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      },
    ),
  ),
  propEntry(
    'sessionData',
    variableProp('会话数据JSON，用于sessionData操作', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template'] }),
    }),
  ),
  propEntry(
    'targetUserCode',
    textProp(
      '可选，仅 kickOthers 有效；不填=踢当前操作者其他设备会话（默认，向后兼容），填写=管理员强制踢该用户全部会话',
      {
        default: '',
        setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
        dependsOn: { field: 'optType', value: 'kickOthers' },
      },
    ),
  ),
];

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
