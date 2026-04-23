import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const desensitizeProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'targetData',
    description: '变量表达式.通常指向一个数据集',
    kind: 'rightValue',
  },
  {
    key: 'desensitizeFields',
    description: '脱敏操作',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: 'fieldName',
      },
      {
        key: 'value',
        label: 'value',
        description: 'rule; 脱密规则',
      },
    ],
  },
]);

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
