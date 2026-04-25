import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {propEntry, textProp, typedValueProp, rightValueProp, mapTableProp} from '../props';

export const desensitizeProps: ContractProps = [
  propEntry('targetData',{
    ...rightValueProp('变量表达式.通常指向一个数据集'),
    required: true
  }),
  propEntry(
    'desensitizeFields',
    mapTableProp('脱敏字段：key 为字段名，value 脱密规则',
      '字段名', '脱敏规则')),
];

export const desensitizeContract: GatewayNodeContract = {
  componentType: 'Gateway.Desensitize',
  nodeType: 'desensitize',
  displayNameKey: '数据脱敏',
  category: 'gateway-data-proc',
  icon: 'EyeOff',
  color: '#a855f7',
  description: '对数据中的敏感数据进行脱敏操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: desensitizeProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
