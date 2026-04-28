import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {enumOption, enumProp, propEntry, textProp, typedValueSetter} from '../props';

export const userUnitQProps: ContractProps = [
  propEntry(
    'queryType',
    enumProp(
      '查询方向',
      [ enumOption('userUnit', '查询用户的机构'),
        enumOption('unitUser', '查询机构的用户')],
      { default: 'userUnit', setter: 'enum' },
    ),
  ),
  propEntry('userCode', textProp('用户代码，queryType = userUnit', {
    setter: typedValueSetter({valueKinds: ['template', 'constant'],}),
    dependsOn: { field: 'queryType', value: 'userUnit' },
  })),
  propEntry('unitCode', textProp('机构代码，queryType = unitUser', {
    setter: typedValueSetter({valueKinds: ['template', 'constant'],}),
    dependsOn: { field: 'queryType', value: 'unitUser' },
  })),
];

export const userUnitQContract: GatewayNodeContract = {
  componentType: 'Gateway.UserUnitQ',
  nodeType: 'user-unit-q',
  displayNameKey: '用户单位查询',
  category: 'gateway-system',
  icon: 'UserSearch',
  color: '#22c55e',
  description: '查询用户单位',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: userUnitQProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'units', label: '单位列表', dataType: 'array' }],
  },
};
